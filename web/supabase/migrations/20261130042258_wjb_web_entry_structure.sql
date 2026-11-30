-- Apply board structure changes under the same revision, ownership and quota checks as desktop sync.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table wjb_sync.applied add column entry_structure_hash text;

create function wjb_sync.entry_structure(request jsonb) returns jsonb
language plpgsql
set search_path = pg_catalog
as $structure$
declare
    params jsonb := request->'params';
    command jsonb := params->'entryStructure';
    target jsonb := command->'target';
    ws uuid := (params->>'workspaceId')::uuid;
    actor uuid := (request->>'userId')::uuid;
    device uuid := (request->>'deviceId')::uuid;
    operation uuid := (params->>'opId')::uuid;
    action text := command->>'action';
    key text := command->>'key';
    digest text;
    space wjb_sync.space;
    receipt wjb_sync.applied;
    item wjb_sync.record;
    source_day text;
    source_category text;
    target_day text;
    target_category text;
    target_monday date;
    same_cell boolean := true;
    unique_positions boolean;
    source_keys text[];
    source_depths integer[];
    target_keys text[];
    target_depths integer[];
    moved_keys text[];
    remainder text[];
    selected integer;
    range_end integer;
    slot integer;
    gap integer;
    final_depth integer;
    written_at text := to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    patches jsonb;
    batch record;
    outcome jsonb;
begin
    if not wjb_migration.keys_exact(params, array['workspaceId','opId','entryStructure'])
       or not wjb_migration.keys_exact(command, case when action = 'place'
             then array['key','baseRev','head','action','target'] else array['key','baseRev','head','action'] end)
       or operation is null
       or coalesce(key,'') !~ '^[a-f0-9]{64}$'
       or jsonb_typeof(command->'head') is distinct from 'string'
       or coalesce(command->>'head','') !~ '^(0|[1-9][0-9]{0,17})$'
       or jsonb_typeof(command->'baseRev') is distinct from 'number'
       or coalesce(command->>'baseRev','') !~ '^(0|[1-9][0-9]{0,17})$'
       or coalesce(action,'') not in ('indent','outdent','up','down','place','delete')
       or (action = 'place' and (
          not wjb_migration.keys_exact(target,array['date','category','anchor','after'])
          or jsonb_typeof(target->'date') is distinct from 'string'
          or coalesce(target->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          or coalesce(target->>'category','') !~ '^[a-f0-9]{64}$'
          or (jsonb_typeof(target->'anchor') <> 'null' and (jsonb_typeof(target->'anchor') is distinct from 'string'
             or coalesce(target->>'anchor','') !~ '^[a-f0-9]{64}$'))
          or jsonb_typeof(target->'after') is distinct from 'boolean'
       )) then raise exception 'SYNC_INVALID_CHANGE'; end if;

    perform wjb_sync.ensure_space(ws,actor);
    perform 1 from wjb_gateway.workspace x where x.id=ws and x.owner_id=actor for update;
    select * into space from wjb_sync.space x where x.workspace_id=ws and x.owner_id=actor for update;
    if not found then raise exception 'SYNC_NOT_FOUND'; end if;
    if not exists (select 1 from wjb_migration.workspace_header x
        where x.job_id=space.job_id and x.value->>'sourceSchema'='20')
    then raise exception 'SYNC_INVALID_CHANGE'; end if;

    digest := encode(sha256(convert_to(params::text,'UTF8')),'hex');
    select * into receipt from wjb_sync.applied x where x.workspace_id=ws and x.op_id=operation;
    if found then
        if receipt.entry_structure_hash is distinct from digest or receipt.device_id<>device
        then raise exception 'SYNC_IDEMPOTENCY_MISMATCH'; end if;
        return receipt.result || jsonb_build_object('replayed',true);
    end if;
    if space.seq<>(command->>'head')::bigint then return jsonb_build_object('applied',false); end if;
    select * into item from wjb_sync.record x where x.workspace_id=ws and x.table_name='entry_item'
        and x.record_key=key and x.value->>'depth' in ('0','1');
    if not found or item.rev<>(command->>'baseRev')::bigint then return jsonb_build_object('applied',false); end if;
    source_day := item.value->>'date';
    source_category := item.value->>'category_id';
    target_day := source_day;
    target_category := source_category;

    select array_agg(x.record_key order by (x.value->>'seq')::bigint,x.record_key),
           array_agg((x.value->>'depth')::integer order by (x.value->>'seq')::bigint,x.record_key),
           count(*)=count(distinct (x.value->>'seq')::bigint)
    into source_keys,source_depths,unique_positions
    from wjb_sync.record x where x.workspace_id=ws and x.table_name='entry_item'
        and x.value->>'date'=source_day and x.value->>'category_id'=source_category;
    if not unique_positions then return jsonb_build_object('applied',false,'reason','position'); end if;
    selected := array_position(source_keys,key);
    range_end := selected;
    final_depth := source_depths[selected];

    if final_depth=0 then
        while source_depths[range_end+1]=1 loop range_end:=range_end+1; end loop;
    end if;
    moved_keys := source_keys[selected:range_end];
    remainder := source_keys[:selected-1] || source_keys[range_end+1:];

    if action in ('indent','outdent') then
        if (action='indent' and (selected=1 or final_depth=1)) or (action='outdent' and final_depth=0)
        then return jsonb_build_object('applied',false,'reason','position'); end if;
        final_depth := case when action='indent' then 1 else 0 end;
        target_keys := source_keys;
    elsif action='delete' then
        target_keys := remainder;
    else
        target_keys := source_keys;
        target_depths := source_depths;
        if action='place' then
            target_day := target->>'date';
            select x.value->>'id' into target_category from wjb_sync.record x
            where x.workspace_id=ws and x.table_name='category' and x.record_key=target->>'category';
            if target_category is null then return jsonb_build_object('applied',false,'reason','category'); end if;
            same_cell := target_day=source_day and target_category=source_category;
            if not same_cell then
                target_monday := target_day::date - (extract(isodow from target_day::date)::integer-1);
                if exists (select 1 from wjb_sync.record x where x.workspace_id=ws and x.table_name='category_period'
                    and x.value->>'category_id'=target_category)
                   and not exists (select 1 from wjb_sync.record x where x.workspace_id=ws and x.table_name='category_period'
                    and x.value->>'category_id'=target_category and x.value->>'start_date'<=(target_monday+6)::text
                    and (x.value->>'end_date'>=target_monday::text or x.value->>'end_date' is null))
                then return jsonb_build_object('applied',false,'reason','category'); end if;
                select coalesce(array_agg(x.record_key order by (x.value->>'seq')::bigint,x.record_key),array[]::text[]),
                       coalesce(array_agg((x.value->>'depth')::integer order by (x.value->>'seq')::bigint,x.record_key),array[]::integer[]),
                       count(*)=count(distinct (x.value->>'seq')::bigint)
                into target_keys,target_depths,unique_positions
                from wjb_sync.record x where x.workspace_id=ws and x.table_name='entry_item'
                    and x.value->>'date'=target_day and x.value->>'category_id'=target_category;
                if not unique_positions then return jsonb_build_object('applied',false,'reason','position'); end if;
            end if;
            gap := case when target->>'anchor' is null then cardinality(target_keys)+1
                   else array_position(target_keys,target->>'anchor') + case when (target->>'after')::boolean then 1 else 0 end end;
            if gap is null then return jsonb_build_object('applied',false); end if;
            if final_depth=0 then
                while target_depths[gap]=1 loop gap:=gap+1; end loop;
            end if;
        elsif action='up' then
            gap:=selected-1;
            if final_depth=0 then
                while gap>1 and source_depths[gap]=1 loop gap:=gap-1; end loop;
            elsif gap=1 then gap:=0;
            end if;
        else
            gap:=range_end+2;
            if final_depth=0 then
                while target_depths[gap]=1 loop gap:=gap+1; end loop;
            end if;
        end if;
        if gap<1 or gap>cardinality(target_keys)+1 or (same_cell and gap between selected and range_end+1)
        then return jsonb_build_object('applied',false,'reason','position'); end if;
        if final_depth=1 and gap=1 then final_depth:=0; end if;
        if same_cell then
            slot:=gap-case when gap>range_end then cardinality(moved_keys) else 0 end;
            target_keys:=remainder[:slot-1] || moved_keys || remainder[slot:];
        else
            target_keys:=target_keys[:gap-1] || moved_keys || target_keys[gap:];
        end if;
    end if;

    with ordering as (
        select q.k,q.seq,target_day as day,target_category as category
        from unnest(target_keys) with ordinality q(k,seq)
        union all
        select q.k,q.seq,source_day,source_category
        from unnest(remainder) with ordinality q(k,seq) where not same_cell
    ), next_rows as (
        select x.record_key,x.rev,x.value,o.day,o.category,o.seq,
               case when o.seq=1 then 0 when x.record_key=key then final_depth else (x.value->>'depth')::integer end as depth
        from ordering o join wjb_sync.record x on x.workspace_id=ws and x.table_name='entry_item' and x.record_key=o.k
    ), changes as (
        select 'entry_item'::text as table_name,n.record_key,n.rev,n.value || jsonb_build_object(
            'date',n.day,'category_id',n.category,'seq',n.seq,'depth',n.depth,'updated_at',written_at) as value
        from next_rows n where (n.value->>'date',n.value->>'category_id',(n.value->>'seq')::bigint,(n.value->>'depth')::integer)
            is distinct from (n.day,n.category,n.seq,n.depth)
        union all
        select x.table_name,x.record_key,x.rev,null::jsonb from wjb_sync.record x
        where action='delete' and x.workspace_id=ws and x.value is not null and (
            (x.table_name='entry_item' and x.record_key=any(moved_keys)) or
            (x.table_name in ('cabinet_link','note_entry_link','cabi_entry_link') and exists (
                select 1 from wjb_sync.record e where e.workspace_id=ws and e.table_name='entry_item'
                   and e.record_key=any(moved_keys) and e.value->>'id'=x.value->>'entry_id'
            )))
    )
    select jsonb_agg(jsonb_build_object('table',c.table_name,'key',c.record_key,'baseRev',c.rev,'value',c.value)
        order by (c.value is null and c.table_name='entry_item'),c.table_name,c.record_key)
    into patches from changes c;
    if patches is null then return jsonb_build_object('applied',false,'reason','position'); end if;

    -- Bound each ordinary sync push by row count and byte size while keeping the transaction atomic.
    for batch in
      with patches_with_size as (
        select p.value,p.pos,octet_length(p.value::text)+16 as bytes
        from jsonb_array_elements(patches) with ordinality p(value,pos)
      ), running as (
        select *,sum(bytes) over (order by pos)-bytes as start_byte from patches_with_size
      )
      select jsonb_agg(value order by pos) as changes, min(pos) as first_position
      from running group by (pos-1)/500,start_byte/750000 order by first_position
    loop
        outcome := public.wjb_v2_workspace_sync(jsonb_set(request,'{params}',jsonb_build_object(
            'workspaceId',ws,'opId',case when batch.first_position=1 then operation else gen_random_uuid() end,'changes',batch.changes
        )));
        if outcome->>'applied' is distinct from 'true' then raise exception 'SYNC_ENTRY_STRUCTURE_CONFLICT'; end if;
    end loop;
    outcome := jsonb_build_object('applied',true,'head',outcome->>'head');
    update wjb_sync.applied x set entry_structure_hash=digest,result=outcome where x.workspace_id=ws and x.op_id=operation;
    return outcome;
exception when datetime_field_overflow or invalid_datetime_format then
    raise exception 'SYNC_INVALID_CHANGE';
end
$structure$;

revoke all on function wjb_sync.entry_structure(jsonb) from public,anon,authenticated,service_role;

create function wjb_sync.entry_reference_conflicts(ws uuid, changes jsonb) returns jsonb
language sql stable
set search_path = pg_catalog
as $references$
    with incoming as materialized (
        select value->>'table' as table_name,value->>'key' as record_key,value->'baseRev' as base_rev,value->'value' as value
        from jsonb_array_elements(changes)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'table',i.table_name,'key',i.record_key,'baseRev',i.base_rev,
        'rev',prior.rev,'exists',prior.record_key is not null,'value',prior.value
    )), '[]'::jsonb)
    from incoming i
    join wjb_sync.record item on item.workspace_id=ws and item.table_name='entry_item'
        and item.record_key=wjb_sync.transfer_key('entry_item',array[i.value->>'entry_id'])
    left join incoming next_item on next_item.table_name='entry_item' and next_item.record_key=item.record_key
    left join wjb_sync.record prior on prior.workspace_id=ws and prior.table_name=i.table_name and prior.record_key=i.record_key
    where i.table_name in ('cabinet_link','note_entry_link','cabi_entry_link') and i.value->>'entry_id' is not null
      and ((next_item.record_key is null and item.value is null) or next_item.value='null'::jsonb);
$references$;

revoke all on function wjb_sync.entry_reference_conflicts(uuid,jsonb) from public,anon,authenticated,service_role;

do $install$
declare
    baseline text := pg_get_functiondef('public.wjb_v2_workspace_sync(jsonb)'::regprocedure);
    anchor text := $sql$ IF NOT wjb_migration.keys_exact(p,ARRAY['workspaceId','opId','changes'])$sql$;
    references_anchor text := $sql$conflicts:=wjb_sync.category_reference_conflicts(ws,p->'changes');$sql$;
begin
    if strpos(baseline,anchor)=0 or strpos(baseline,references_anchor)=0
       or strpos(baseline,'wjb_sync.change_category_lifecycle(p_request)')=0
       or strpos(baseline,'wjb_sync.entry_structure(p_request)')>0
    then raise exception 'SYNC_ENTRY_STRUCTURE_BASELINE_MISMATCH'; end if;
    baseline := replace(baseline,anchor,
        ' IF p ? ''entryStructure'' THEN RETURN wjb_sync.entry_structure(p_request); END IF;' || chr(10) || anchor);
    execute replace(baseline,references_anchor,
        'conflicts:=wjb_sync.category_reference_conflicts(ws,p->''changes'') || wjb_sync.entry_reference_conflicts(ws,p->''changes'');');
end
$install$;

commit;
