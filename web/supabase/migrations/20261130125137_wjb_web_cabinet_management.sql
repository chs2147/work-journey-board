-- Write web links and work bindings in the desktop sync format.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table wjb_sync.applied add column cabinet_manage_hash text;

create function wjb_sync.cabinet_manage(request jsonb) returns jsonb
language plpgsql set search_path = pg_catalog
as $manage$
declare
    params jsonb := request->'params';
    command jsonb := params->'cabinetManage';
    ws uuid := (params->>'workspaceId')::uuid;
    actor uuid := (request->>'userId')::uuid;
    device uuid := (request->>'deviceId')::uuid;
    operation uuid := (params->>'opId')::uuid;
    action text := command->>'action';
    key text := command->>'key';
    anchor text := command->>'before';
    url text := command->>'url';
    title text := trim(regexp_replace(command->>'title','[[:space:]]+',' ','g'));
    expected text[];
    category_ids text[];
    link wjb_sync.record;
    material_id text;
    digest text;
    receipt wjb_sync.applied;
    space wjb_sync.space;
    written_at text;
    patches jsonb := '[]';
    batch record;
    outcome jsonb;
begin
    expected := case action
        when 'create' then array['action','head','title','url','categories']
        when 'bindings' then array['action','head','key','categories']
        when 'move' then array['action','head','key','before'] end;
    if expected is null or not wjb_migration.keys_exact(params,array['workspaceId','opId','cabinetManage'])
       or not wjb_migration.keys_exact(command,expected) or operation is null
       or jsonb_typeof(command->'head') is distinct from 'string'
       or coalesce(command->>'head','') !~ '^(0|[1-9][0-9]{0,17})$'
       or (action<>'create' and (jsonb_typeof(command->'key') is distinct from 'string' or key !~ '^[a-f0-9]{64}$'))
       or (action='move' and command->'before'<>'null'::jsonb and
           (jsonb_typeof(command->'before') is distinct from 'string' or anchor !~ '^[a-f0-9]{64}$' or anchor=key))
       or (action='create' and (
           jsonb_typeof(command->'title') is distinct from 'string' or length(title) not between 1 and 200
           or command->>'title' ~ '[[:cntrl:]]'
           or jsonb_typeof(command->'url') is distinct from 'string' or length(url)>2048
           or url !~* '^https?://[^/@?#[:space:][:cntrl:]]+([/?#]|$)' or url ~ '[[:space:][:cntrl:]]'
           or strpos(url,chr(92))>0))
    then raise exception 'SYNC_INVALID_CHANGE'; end if;
    if action<>'move' then
        if jsonb_typeof(command->'categories') is distinct from 'array'
        then raise exception 'SYNC_INVALID_CHANGE'; end if;
        if jsonb_array_length(command->'categories')>500 or exists(
            select 1 from jsonb_array_elements(command->'categories') c
            where jsonb_typeof(c) is distinct from 'string' or c#>>'{}' !~ '^[a-f0-9]{64}$'
        ) then raise exception 'SYNC_INVALID_CHANGE'; end if;
    end if;

    perform wjb_sync.ensure_space(ws,actor);
    perform 1 from wjb_gateway.workspace x where x.id=ws and x.owner_id=actor for update;
    select * into space from wjb_sync.space x where x.workspace_id=ws and x.owner_id=actor for update;
    if not found then raise exception 'SYNC_NOT_FOUND'; end if;
    if not exists(select 1 from wjb_migration.workspace_header x
        where x.job_id=space.job_id and x.value->>'sourceSchema'='20')
    then raise exception 'SYNC_INVALID_CHANGE'; end if;

    digest := encode(sha256(convert_to(params::text,'UTF8')),'hex');
    select * into receipt from wjb_sync.applied x where x.workspace_id=ws and x.op_id=operation;
    if found then
        if receipt.cabinet_manage_hash is distinct from digest or receipt.device_id<>device
        then raise exception 'SYNC_IDEMPOTENCY_MISMATCH'; end if;
        return receipt.result || jsonb_build_object('replayed',true);
    end if;
    if space.seq<>(command->>'head')::bigint then return jsonb_build_object('applied',false); end if;

    if action<>'move' then
        select coalesce(array_agg(distinct x.value->>'id'),array[]::text[]) into category_ids
        from wjb_sync.record x where x.workspace_id=ws and x.table_name='category'
            and x.value is not null and command->'categories' ? x.record_key;
        if cardinality(category_ids)<>jsonb_array_length(command->'categories')
        then return jsonb_build_object('applied',false); end if;
    end if;

    written_at := to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    select * into link from wjb_sync.record x where x.workspace_id=ws and x.table_name='cabinet_item'
        and x.value->>'kind'='link'
        and (case when action='create' then x.value->>'target'=url else x.record_key=key end)
        order by (x.value->>'sort_order')::bigint,x.value->>'created_at',x.record_key limit 1;
    if found then
        key := link.record_key;
        material_id := link.value->>'id';
    elsif action='create' then
        material_id := operation::text;
        key := wjb_sync.transfer_key('cabinet_item',array[material_id]);
        patches := jsonb_build_array(jsonb_build_object('table','cabinet_item','key',key,'baseRev',null,
            'value',jsonb_build_object('id',material_id,'kind','link','title',title,'target',url,
                'created_at',written_at,'updated_at',written_at,
                'sort_order',(select coalesce(max((x.value->>'sort_order')::bigint),0)+1
                    from wjb_sync.record x where x.workspace_id=ws and x.table_name='cabinet_item'))));
    else
        return jsonb_build_object('applied',false);
    end if;

    if action='move' then
        if anchor is not null and not exists(select 1 from wjb_sync.record x where x.workspace_id=ws
            and x.table_name='cabinet_item' and x.record_key=anchor and x.value->>'kind'='link')
        then return jsonb_build_object('applied',false); end if;
        -- Reuse positions occupied by links so the folder positions are preserved.
        with ordered as materialized (
            select x.record_key,x.rev,x.value,(x.value->>'sort_order')::bigint as slot,
                row_number() over(order by (x.value->>'sort_order')::bigint,x.value->>'created_at',x.record_key) as pos
            from wjb_sync.record x where x.workspace_id=ws and x.table_name='cabinet_item' and x.value is not null
        ), links as (
            select o.*,row_number() over(order by pos) as original,
                row_number() over(order by
                    case when record_key=key then coalesce((select pos from ordered where record_key=anchor),9223372036854775807)
                         else pos end,record_key<>key) as desired
            from ordered o where o.value->>'kind'='link'
        ), replacement as (
            select dst.pos,src.record_key,src.rev,src.value
            from links src join links dst on dst.original=src.desired
        ), revised as (
            select coalesce(r.record_key,o.record_key) as record_key,coalesce(r.rev,o.rev) as rev,
                coalesce(r.value,o.value) as value,
                case when (select count(*)<>count(distinct slot) from ordered) then o.pos else o.slot end as slot
            from ordered o left join replacement r using(pos)
            where exists(select 1 from links where original<>desired)
        )
        select coalesce(jsonb_agg(jsonb_build_object('table','cabinet_item','key',r.record_key,'baseRev',r.rev,
            'value',r.value || jsonb_build_object('sort_order',r.slot,'updated_at',written_at))
            order by r.record_key),'[]') into patches
        from revised r where (r.value->>'sort_order')::bigint is distinct from r.slot;
    else
        patches := patches || (
            with current_links as materialized (
                select x.record_key,x.rev,x.value->>'category_id' as category_id
                from wjb_sync.record x where x.workspace_id=ws and x.table_name='cabinet_link'
                    and x.value->>'item_id'=material_id and x.value->>'category_id' is not null
                    and x.value->>'entry_id' is null
            ), additions as (
                select c.category_id,gen_random_uuid() as id from unnest(category_ids) c(category_id)
                where not exists(select 1 from current_links l where l.category_id=c.category_id)
            ), changes as (
                select wjb_sync.transfer_key('cabinet_link',array[a.id::text]) as record_key,null::bigint as rev,
                    jsonb_build_object('id',a.id,'item_id',material_id,'category_id',a.category_id,
                        'entry_id',null,'created_at',written_at) as value
                from additions a
                union all
                select l.record_key,l.rev,null::jsonb from current_links l
                where action='bindings' and not (l.category_id=any(category_ids))
            )
            select coalesce(jsonb_agg(jsonb_build_object('table','cabinet_link','key',c.record_key,
                'baseRev',c.rev,'value',c.value) order by c.record_key),'[]') from changes c
        );
    end if;

    for batch in
        with sized as (
            select p.value,p.pos,octet_length(p.value::text)+16 as bytes
            from jsonb_array_elements(patches) with ordinality p(value,pos)
        ), running as (
            select *,sum(bytes) over (order by pos)-bytes as start_byte from sized
        )
        select jsonb_agg(value order by pos) as changes,min(pos) as first_position
        from running group by (pos-1)/500,start_byte/750000 order by first_position
    loop
        outcome := public.wjb_v2_workspace_sync(jsonb_set(request,'{params}',jsonb_build_object(
            'workspaceId',ws,'opId',case when batch.first_position=1 then operation else gen_random_uuid() end,'changes',batch.changes
        )));
        if outcome->>'applied' is distinct from 'true' then raise exception 'SYNC_CABINET_MANAGE_CONFLICT'; end if;
    end loop;
    outcome := jsonb_build_object('applied',true,'head',coalesce(outcome->>'head',space.seq::text),'key',key);
    if jsonb_array_length(patches)=0 then
        insert into wjb_sync.applied(workspace_id,op_id,device_id,request_hash,result,cabinet_manage_hash)
        values(ws,operation,device,digest,outcome,digest);
    else
        update wjb_sync.applied x set cabinet_manage_hash=digest,result=outcome where x.workspace_id=ws and x.op_id=operation;
    end if;
    return outcome;
end
$manage$;

revoke all on function wjb_sync.cabinet_manage(jsonb) from public,anon,authenticated,service_role;

do $install$
declare
    baseline text := pg_get_functiondef('public.wjb_v2_workspace_sync(jsonb)'::regprocedure);
    anchor text := $sql$ IF NOT wjb_migration.keys_exact(p,ARRAY['workspaceId','opId','changes'])$sql$;
begin
    if strpos(baseline,anchor)=0 or strpos(baseline,'wjb_sync.kanban_manage(p_request)')=0
       or strpos(baseline,'wjb_sync.cabinet_manage(p_request)')>0
    then raise exception 'SYNC_CABINET_MANAGE_BASELINE_MISMATCH'; end if;
    execute replace(baseline,anchor,
        ' IF p ? ''cabinetManage'' THEN RETURN wjb_sync.cabinet_manage(p_request); END IF;' || chr(10) || anchor);
end
$install$;

commit;
