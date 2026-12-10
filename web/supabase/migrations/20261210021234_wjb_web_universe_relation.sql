-- Create and edit desktop-compatible direct relations under the workspace sync lock.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

create function wjb_sync.universe_relation_end_exists(ws uuid, endpoint jsonb) returns boolean
language plpgsql stable
set search_path = pg_catalog
as $endpoint$
declare
    kind text := endpoint->>'kind';
    id text := endpoint->>'id';
    week text := endpoint->>'week';
    source_table text;
    source_doc jsonb;
begin
    if not wjb_migration.keys_exact(endpoint,array['kind','id','week'])
       or jsonb_typeof(endpoint->'id') is distinct from 'string'
       or char_length(id) not between 1 and 128
       or jsonb_typeof(endpoint->'week') is distinct from
           (case when kind='note' then 'string' else 'null' end)
    then raise exception 'SYNC_INVALID_CHANGE'; end if;
    source_table := case kind when 'category' then 'category' when 'tag' then 'tag'
        when 'entry' then 'entry_item' when 'cabinet' then 'cabinet_item' when 'note' then 'week_note' end;
    if source_table is null then raise exception 'SYNC_INVALID_CHANGE'; end if;
    if kind='note' then
        if week !~ '^[0-9]{4}-W(0[1-9]|[1-4][0-9]|5[0-3])$' then raise exception 'SYNC_INVALID_CHANGE'; end if;
        select (r.value->>'doc')::jsonb into source_doc from wjb_sync.record r
        where r.workspace_id=ws and r.table_name=source_table and r.value is not null
            and r.record_key=wjb_sync.transfer_key(source_table,array[week]);
        return exists (select 1 from jsonb_array_elements(
            case when jsonb_typeof(source_doc->'boxes')='array' then source_doc->'boxes' else '[]'::jsonb end
        ) as b where b->>'id'=id);
    end if;
    return exists (select 1 from wjb_sync.record r where r.workspace_id=ws and r.table_name=source_table
        and r.value is not null and r.record_key=wjb_sync.transfer_key(source_table,array[id]));
end
$endpoint$;

create function wjb_sync.manage_universe_relation(request jsonb) returns jsonb
language plpgsql
set search_path = pg_catalog
as $relation$
declare
    params jsonb := request->'params';
    command jsonb := params->'universeRelation';
    ws uuid := (params->>'workspaceId')::uuid;
    actor uuid := (request->>'userId')::uuid;
    device uuid := (request->>'deviceId')::uuid;
    operation uuid := (params->>'opId')::uuid;
    action text := command->>'action';
    relation_key text := command->>'key';
    relation_type text := command->>'type';
    note text := command->>'note';
    source jsonb;
    target jsonb;
    swapped jsonb;
    space wjb_sync.space;
    receipt wjb_sync.applied;
    current_row wjb_sync.record;
    updated jsonb;
    outcome jsonb;
    digest text;
    stamp text := to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
    if not wjb_migration.keys_exact(params,array['workspaceId','opId','universeRelation'])
       or operation is null or coalesce(action,'') not in ('create','update','delete','restore')
       or not wjb_migration.keys_exact(command,case action
           when 'create' then array['action','from','to','type','note']
           when 'update' then array['action','key','baseRev','type','note','swap']
           else array['action','key','baseRev'] end)
       or (action<>'create' and (
           jsonb_typeof(command->'key') is distinct from 'string' or coalesce(relation_key,'') !~ '^[a-f0-9]{64}$'
           or jsonb_typeof(command->'baseRev') is distinct from 'number'
           or coalesce(command->>'baseRev','') !~ '^(0|[1-9][0-9]{0,17})$'))
       or (action in ('create','update') and (
           coalesce(relation_type,'') not in ('related','follow-up','supports','contradicts','supersedes')
           or jsonb_typeof(command->'note') is distinct from 'string' or char_length(note)>200))
       or (action='update' and jsonb_typeof(command->'swap') is distinct from 'boolean')
    then raise exception 'SYNC_INVALID_CHANGE'; end if;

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
        if receipt.request_hash is distinct from digest or receipt.device_id<>device
        then raise exception 'SYNC_IDEMPOTENCY_MISMATCH'; end if;
        return receipt.result || jsonb_build_object('replayed',true);
    end if;

    if action='create' then
        relation_key := wjb_sync.transfer_key('universe_relation',array[operation::text]);
        source := command->'from';
        target := command->'to';
        updated := jsonb_build_object('id',operation,'created_at',stamp,'revision',1);
    else
        select * into current_row from wjb_sync.record x
        where x.workspace_id=ws and x.table_name='universe_relation' and x.record_key=relation_key;
        if not found or current_row.value is null or current_row.rev<>(command->>'baseRev')::bigint
           or (action='restore') is distinct from (current_row.value->>'deleted_at' is not null)
        then return jsonb_build_object('applied',false); end if;
        updated := current_row.value;
        if jsonb_typeof(updated->'revision') is distinct from 'number' or (updated->>'revision')::bigint<1
        then raise exception 'SYNC_INVALID_CHANGE'; end if;
        stamp := to_char(greatest(stamp::timestamptz,(updated->>'updated_at')::timestamptz + interval '1 millisecond')
            at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
        source := jsonb_build_object('kind',updated->'from_kind','id',updated->'from_id','week',updated->'from_week');
        target := jsonb_build_object('kind',updated->'to_kind','id',updated->'to_id','week',updated->'to_week');
        updated := updated || jsonb_build_object('revision',(updated->>'revision')::bigint+1);
        if action in ('delete','restore') then
            relation_type := updated->>'relation_type';
            note := updated->>'note';
        elsif (command->>'swap')::boolean then
            swapped := source;
            source := target;
            target := swapped;
        end if;
    end if;

    if action<>'delete' then
        if source=target then raise exception 'SYNC_INVALID_CHANGE'; end if;
        if action in ('create','restore') and (
            not wjb_sync.universe_relation_end_exists(ws,source) or not wjb_sync.universe_relation_end_exists(ws,target)
        ) then return jsonb_build_object('applied',false,'reason','missing'); end if;
        if exists (select 1 from wjb_sync.record r
            cross join lateral (values (
                jsonb_build_object('kind',r.value->'from_kind','id',r.value->'from_id','week',r.value->'from_week'),
                jsonb_build_object('kind',r.value->'to_kind','id',r.value->'to_id','week',r.value->'to_week')
            )) as ends(first_end,second_end)
            where r.workspace_id=ws and r.table_name='universe_relation' and r.record_key<>relation_key
                and r.value->>'deleted_at' is null and r.value->>'relation_type'=relation_type
                and ((first_end=source and second_end=target)
                    or (relation_type='related' and first_end=target and second_end=source))
        ) then return jsonb_build_object('applied',false,'reason','duplicate'); end if;
    end if;
    updated := updated || jsonb_build_object(
        'from_kind',source->'kind','from_id',source->'id','from_week',source->'week',
        'to_kind',target->'kind','to_id',target->'id','to_week',target->'week',
        'relation_type',relation_type,'note',note,'updated_at',stamp,
        'deleted_at',case when action='delete' then stamp end
    );
    outcome := public.wjb_v2_workspace_sync(jsonb_set(request,'{params}',jsonb_build_object(
        'workspaceId',ws,'opId',gen_random_uuid(),'changes',jsonb_build_array(jsonb_build_object(
            'table','universe_relation','key',relation_key,'baseRev',current_row.rev,'value',updated)))));
    if outcome->>'applied' is distinct from 'true' then return jsonb_build_object('applied',false); end if;
    outcome := jsonb_build_object('applied',true,'key',relation_key,'rev',outcome#>'{records,0,rev}');
    insert into wjb_sync.applied(workspace_id,op_id,device_id,request_hash,result)
    values(ws,operation,device,digest,outcome);
    return outcome;
exception when invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format then
    raise exception 'SYNC_INVALID_CHANGE';
end
$relation$;

revoke all on function wjb_sync.universe_relation_end_exists(uuid,jsonb) from public,anon,authenticated,service_role;
revoke all on function wjb_sync.manage_universe_relation(jsonb) from public,anon,authenticated,service_role;
do $install$
declare
    baseline text := pg_get_functiondef('public.wjb_v2_workspace_sync(jsonb)'::regprocedure);
    anchor text := $sql$ IF NOT wjb_migration.keys_exact(p,ARRAY['workspaceId','opId','changes'])$sql$;
begin
    if strpos(baseline,anchor)=0 or strpos(baseline,'wjb_sync.delete_memo_objects(p_request)')=0
        or strpos(baseline,'wjb_sync.manage_universe_relation(p_request)')>0
    then raise exception 'SYNC_UNIVERSE_RELATION_BASELINE_MISMATCH'; end if;
    execute replace(baseline,anchor,
        ' IF p ? ''universeRelation'' THEN RETURN wjb_sync.manage_universe_relation(p_request); END IF;' || chr(10) || anchor);
end
$install$;
commit;
