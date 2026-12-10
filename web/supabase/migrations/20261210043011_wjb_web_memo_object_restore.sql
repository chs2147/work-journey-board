-- Keep the inverse of each new memo deletion in its existing sync receipt.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $delete$
declare
    baseline text := pg_get_functiondef('wjb_sync.delete_memo_objects(jsonb)'::regprocedure);
    declaration text := '    patches jsonb;';
    append_board text := '    patches := patches || jsonb_build_array(jsonb_build_object(';
    result text := '    outcome := jsonb_build_object(''applied'',true,''head'',outcome->>''head'');';
begin
    if strpos(baseline,declaration)=0 or strpos(baseline,append_board)=0 or strpos(baseline,result)=0
        or strpos(baseline,'memoUndo')>0
    then raise exception 'SYNC_MEMO_RESTORE_BASELINE_MISMATCH'; end if;
    baseline := replace(baseline,declaration,declaration || chr(10) || '    inverse jsonb;');
    baseline := replace(baseline,append_board,$inverse$
    select coalesce(jsonb_agg(jsonb_build_object(
        'table',x.table_name,'key',x.record_key,'baseRev',x.rev+1,'value',x.value
    ) order by x.record_key),'[]'::jsonb) into inverse
    from jsonb_array_elements(patches) change
    join wjb_sync.record x on x.workspace_id=ws and x.table_name=link_table and x.record_key=change->>'key';
    inverse := jsonb_build_array(jsonb_build_object('table',board_table,'key',board_key,
        'baseRev',board_row.rev+1,'value',board_row.value)) || inverse;
$inverse$ || append_board);
    baseline := replace(baseline,result,
        '    outcome := jsonb_build_object(''applied'',true,''head'',outcome->>''head'',''undoable'',true,''memoUndo'',inverse);');
    baseline := replace(baseline,'return receipt.result ||','return (receipt.result - ''memoUndo'') ||');
    baseline := replace(baseline,'return outcome;','return outcome - ''memoUndo'';');
    execute baseline;
end
$delete$;

create function wjb_sync.restore_memo_objects(request jsonb) returns jsonb
language plpgsql
set search_path=pg_catalog
as $restore$
declare
    params jsonb := request->'params';
    ws uuid := (params->>'workspaceId')::uuid;
    actor uuid := (request->>'userId')::uuid;
    device uuid := (request->>'deviceId')::uuid;
    operation uuid := (params->>'opId')::uuid;
    deleted uuid := (params->>'memoRestore')::uuid;
    digest text := encode(sha256(convert_to(params::text,'UTF8')),'hex');
    space wjb_sync.space;
    receipt wjb_sync.applied;
    patches jsonb;
    board jsonb;
    stamp text := to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    batch record;
    outcome jsonb;
begin
    if not wjb_migration.keys_exact(params,array['workspaceId','opId','memoRestore'])
        or jsonb_typeof(params->'memoRestore') is distinct from 'string'
        or operation is null or deleted is null
    then raise exception 'SYNC_INVALID_CHANGE'; end if;
    perform wjb_sync.ensure_space(ws,actor);
    perform 1 from wjb_gateway.workspace x where x.id=ws and x.owner_id=actor for update;
    select * into space from wjb_sync.space x where x.workspace_id=ws and x.owner_id=actor for update;
    if not found then raise exception 'SYNC_NOT_FOUND'; end if;
    if not exists (select 1 from wjb_migration.workspace_header x
        where x.job_id=space.job_id and x.value->>'sourceSchema'='20')
    then raise exception 'SYNC_INVALID_CHANGE'; end if;
    select * into receipt from wjb_sync.applied x where x.workspace_id=ws and x.op_id=operation;
    if found then
        if receipt.request_hash is distinct from digest or receipt.device_id<>device
        then raise exception 'SYNC_IDEMPOTENCY_MISMATCH'; end if;
        return receipt.result || jsonb_build_object('replayed',true);
    end if;
    select x.result->'memoUndo' into patches from wjb_sync.applied x
    where x.workspace_id=ws and x.op_id=deleted and x.device_id=device
        and x.created_at >= clock_timestamp()-interval '7 days';
    if patches is null then return jsonb_build_object('applied',false); end if;
    if exists (
        select 1 from jsonb_array_elements(patches) change
        left join wjb_sync.record x on x.workspace_id=ws and x.table_name=change->>'table' and x.record_key=change->>'key'
        where x.rev is distinct from (change->>'baseRev')::bigint
    ) then return jsonb_build_object('applied',false); end if;
    board := patches->0->'value' || jsonb_build_object('updated_at',stamp);
    if patches->0->>'table'='cabi_board' then
        board := board || jsonb_build_object('revision',(board->>'revision')::bigint+2);
    end if;
    patches := jsonb_set(patches,'{0,value}',board);
    for batch in
        select jsonb_agg(change order by ord) as changes
        from jsonb_array_elements(patches) with ordinality item(change,ord)
        group by (ord-1)/500 order by min(ord)
    loop
        outcome := public.wjb_v2_workspace_sync(jsonb_set(request,'{params}',jsonb_build_object(
            'workspaceId',ws,'opId',gen_random_uuid(),'changes',batch.changes)));
        if outcome->>'applied' is distinct from 'true' then raise exception 'SYNC_MEMO_DELETE_CONFLICT'; end if;
    end loop;
    update wjb_sync.applied set result=result-'memoUndo'-'undoable' where workspace_id=ws and op_id=deleted;
    outcome := jsonb_build_object('applied',true,'head',outcome->>'head');
    insert into wjb_sync.applied(workspace_id,op_id,device_id,request_hash,result)
    values(ws,operation,device,digest,outcome);
    return outcome;
exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'SYNC_INVALID_CHANGE';
end
$restore$;

revoke all on function wjb_sync.restore_memo_objects(jsonb) from public,anon,authenticated,service_role;
do $install$
declare
    baseline text := pg_get_functiondef('public.wjb_v2_workspace_sync(jsonb)'::regprocedure);
    anchor text := $sql$ IF NOT wjb_migration.keys_exact(p,ARRAY['workspaceId','opId','changes'])$sql$;
begin
    if strpos(baseline,anchor)=0 or strpos(baseline,'wjb_sync.delete_memo_objects(p_request)')=0
        or strpos(baseline,'wjb_sync.restore_memo_objects(p_request)')>0
    then raise exception 'SYNC_MEMO_RESTORE_BASELINE_MISMATCH'; end if;
    execute replace(baseline,anchor,
        ' IF p ? ''memoRestore'' THEN RETURN wjb_sync.restore_memo_objects(p_request); END IF;' || chr(10) || anchor);
end
$install$;
commit;
