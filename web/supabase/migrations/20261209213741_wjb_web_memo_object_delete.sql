-- Remove memo boxes and their record links in one workspace sync transaction.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

create function wjb_sync.delete_memo_objects(request jsonb) returns jsonb
language plpgsql
set search_path = pg_catalog
as $delete$
declare
    params jsonb := request->'params';
    command jsonb := params->'memoDelete';
    ws uuid := (params->>'workspaceId')::uuid;
    actor uuid := (request->>'userId')::uuid;
    device uuid := (request->>'deviceId')::uuid;
    operation uuid := (params->>'opId')::uuid;
    board_table text := command->>'table';
    board_key text := command->>'key';
    parent_id text;
    link_table text;
    board_row wjb_sync.record;
    space wjb_sync.space;
    receipt wjb_sync.applied;
    object_ids text[];
    document jsonb;
    updated jsonb;
    kept_edges jsonb;
    patches jsonb;
    batch record;
    outcome jsonb;
    digest text;
    stamp text := to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
    if not wjb_migration.keys_exact(params,array['workspaceId','opId','memoDelete'])
       or not wjb_migration.keys_exact(command,array['table','key','baseRev','objects'])
       or operation is null
       or coalesce(board_table,'') not in ('week_note','cabi_board')
       or coalesce(board_key,'') !~ '^[a-f0-9]{64}$'
       or jsonb_typeof(command->'baseRev') is distinct from 'number'
       or coalesce(command->>'baseRev','') !~ '^(0|[1-9][0-9]{0,17})$'
       or jsonb_typeof(command->'objects') is distinct from 'array'
    then raise exception 'SYNC_INVALID_CHANGE'; end if;
    if jsonb_array_length(command->'objects') not between 1 and 100 or exists (
        select 1 from jsonb_array_elements(command->'objects') i
        where jsonb_typeof(i) <> 'string' or char_length(i #>> '{}') not between 1 and 128
    ) then raise exception 'SYNC_INVALID_CHANGE'; end if;
    select array_agg(distinct id) into object_ids from jsonb_array_elements_text(command->'objects') as selected(id);
    if cardinality(object_ids) <> jsonb_array_length(command->'objects')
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

    select * into board_row from wjb_sync.record x where x.workspace_id=ws and x.table_name=board_table and x.record_key=board_key;
    if not found or board_row.value is null or board_row.rev<>(command->>'baseRev')::bigint
    then return jsonb_build_object('applied',false); end if;
    document := (board_row.value->>'doc')::jsonb;
    if document->'v' is distinct from '1'::jsonb
        or jsonb_typeof(document->'boxes') is distinct from 'array'
        or (document ? 'edges' and jsonb_typeof(document->'edges') is distinct from 'array')
    then raise exception 'SYNC_INVALID_CHANGE'; end if;
    if (select count(distinct box->>'id') from jsonb_array_elements(document->'boxes') box
        where box->>'id'=any(object_ids)) <> cardinality(object_ids)
    then return jsonb_build_object('applied',false); end if;

    select jsonb_set(document,'{boxes}',coalesce(jsonb_agg(box order by ord),'[]'::jsonb)) into document
    from jsonb_array_elements(document->'boxes') with ordinality item(box,ord)
    where not coalesce(box->>'id'=any(object_ids),false);
    select jsonb_agg(edge order by ord) into kept_edges
    from jsonb_array_elements(document->'edges') with ordinality item(edge,ord)
    where not coalesce(edge->>'from'=any(object_ids) or edge->>'to'=any(object_ids),false);
    document := case when kept_edges is null then document - 'edges'
        else jsonb_set(document,'{edges}',kept_edges) end;
    updated := board_row.value || jsonb_build_object('doc',document::text,'updated_at',stamp);
    if board_table='week_note' then
        link_table := 'note_entry_link';
        parent_id := board_row.value->>'week_id';
    else
        link_table := 'cabi_entry_link';
        parent_id := board_row.value->>'id';
        updated := updated || jsonb_build_object('revision',(board_row.value->>'revision')::bigint + 1);
    end if;
    if parent_id is null then raise exception 'SYNC_INVALID_CHANGE'; end if;

    select coalesce(jsonb_agg(jsonb_build_object('table',x.table_name,'key',x.record_key,
        'baseRev',x.rev,'value',null) order by x.record_key),'[]'::jsonb) into patches
    from wjb_sync.record x where x.workspace_id=ws and x.table_name=link_table
        and x.value->>(case when board_table='week_note' then 'note_week_id' else 'board_id' end)=parent_id
        and x.value->>'box_id'=any(object_ids);
    patches := patches || jsonb_build_array(jsonb_build_object(
        'table',board_table,'key',board_key,'baseRev',board_row.rev,'value',updated));

    for batch in
        select jsonb_agg(change order by ord) as changes
        from jsonb_array_elements(patches) with ordinality item(change,ord)
        group by (ord-1)/500 order by min(ord)
    loop
        outcome := public.wjb_v2_workspace_sync(jsonb_set(request,'{params}',jsonb_build_object(
            'workspaceId',ws,'opId',gen_random_uuid(),'changes',batch.changes)));
        if outcome->>'applied' is distinct from 'true' then raise exception 'SYNC_MEMO_DELETE_CONFLICT'; end if;
    end loop;
    outcome := jsonb_build_object('applied',true,'head',outcome->>'head');
    insert into wjb_sync.applied(workspace_id,op_id,device_id,request_hash,result)
    values(ws,operation,device,digest,outcome);
    return outcome;
exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'SYNC_INVALID_CHANGE';
end
$delete$;

revoke all on function wjb_sync.delete_memo_objects(jsonb) from public,anon,authenticated,service_role;
do $install$
declare
    baseline text := pg_get_functiondef('public.wjb_v2_workspace_sync(jsonb)'::regprocedure);
    anchor text := $sql$ IF NOT wjb_migration.keys_exact(p,ARRAY['workspaceId','opId','changes'])$sql$;
begin
    if strpos(baseline,anchor)=0 or strpos(baseline,'wjb_sync.cabinet_manage(p_request)')=0
        or strpos(baseline,'wjb_sync.delete_memo_objects(p_request)')>0
    then raise exception 'SYNC_MEMO_DELETE_BASELINE_MISMATCH'; end if;
    execute replace(baseline,anchor,
        ' IF p ? ''memoDelete'' THEN RETURN wjb_sync.delete_memo_objects(p_request); END IF;' || chr(10) || anchor);
end
$install$;
commit;
