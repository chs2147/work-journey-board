-- Apply a server-prepared journal plan only to the workspace head it was built from.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
create function wjb_sync.apply_journal_plan(request jsonb) returns jsonb
language plpgsql set search_path=pg_catalog as $plan$
declare
    p jsonb := request->'params';
    plan jsonb := p->'journalPlan';
    ws uuid := (p->>'workspaceId')::uuid;
    actor uuid := (request->>'userId')::uuid;
    device uuid := (request->>'deviceId')::uuid;
    operation uuid := (p->>'opId')::uuid;
    space wjb_sync.space;
    receipt wjb_sync.applied;
    digest text := encode(sha256(convert_to(p::text,'UTF8')),'hex');
    outcome jsonb;
begin
    if not wjb_migration.keys_exact(p,array['workspaceId','opId','journalPlan'])
        or not wjb_migration.keys_exact(plan,array['head','changes'])
        or coalesce(plan->>'head','') !~ '^(0|[1-9][0-9]{0,17})$'
        or operation is null
    then raise exception 'SYNC_INVALID_CHANGE'; end if;
    perform wjb_sync.ensure_space(ws,actor);
    perform 1 from wjb_gateway.workspace x where x.id=ws and x.owner_id=actor for update;
    select * into space from wjb_sync.space x where x.workspace_id=ws and x.owner_id=actor for update;
    if not found then raise exception 'SYNC_NOT_FOUND'; end if;
    if not exists(select 1 from wjb_migration.workspace_header x
        where x.job_id=space.job_id and x.value->>'sourceSchema'='20')
    then raise exception 'SYNC_INVALID_CHANGE'; end if;
    select * into receipt from wjb_sync.applied x where x.workspace_id=ws and x.op_id=operation;
    if found then
        if receipt.request_hash is distinct from digest or receipt.device_id<>device
        then raise exception 'SYNC_IDEMPOTENCY_MISMATCH'; end if;
        return receipt.result || jsonb_build_object('replayed',true);
    end if;
    if space.seq<>(plan->>'head')::bigint then return jsonb_build_object('applied',false); end if;
    outcome := public.wjb_v2_workspace_sync(jsonb_set(request,'{params}',jsonb_build_object(
        'workspaceId',ws,'opId',gen_random_uuid(),'changes',plan->'changes')));
    if outcome->>'applied'<>'true' then return jsonb_build_object('applied',false); end if;
    insert into wjb_sync.applied(workspace_id,op_id,device_id,request_hash,result)
    values(ws,operation,device,digest,outcome);
    return outcome;
exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'SYNC_INVALID_CHANGE';
end
$plan$;
revoke all on function wjb_sync.apply_journal_plan(jsonb) from public,anon,authenticated,service_role;
do $install$
declare
    baseline text := pg_get_functiondef('public.wjb_v2_workspace_sync(jsonb)'::regprocedure);
    anchor text := $sql$ IF NOT wjb_migration.keys_exact(p,ARRAY['workspaceId','opId','changes'])$sql$;
begin
    if strpos(baseline,anchor)=0 or strpos(baseline,'wjb_sync.restore_memo_objects(p_request)')=0
        or strpos(baseline,'wjb_sync.apply_journal_plan(p_request)')>0
    then raise exception 'SYNC_JOURNAL_PLAN_BASELINE_MISMATCH'; end if;
    execute replace(baseline,anchor,' IF p ? ''journalPlan'' THEN RETURN wjb_sync.apply_journal_plan(p_request); END IF;' || chr(10) || anchor);
end
$install$;
commit;
