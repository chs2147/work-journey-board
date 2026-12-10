\set ON_ERROR_STOP on
\ir memo_object_restore.sql
\ir ../migrations/20261210043419_wjb_web_journal_plan.sql
do $tests$
declare
    ws uuid := (select workspace_id from wjb_sync.space);
    k text := wjb_sync.transfer_key('category',array['board-structure-a']);
    row wjb_sync.record := (select x from wjb_sync.record x where record_key=k);
    head text := (select seq::text from wjb_sync.space where workspace_id=ws);
    request jsonb := jsonb_set(public.fixture_move_args(gen_random_uuid(),0,'todo',1),'{params}',
        jsonb_build_object('workspaceId',ws,'opId',gen_random_uuid(),'journalPlan',jsonb_build_object(
            'head',head,'changes',jsonb_build_array(jsonb_build_object(
                'table','category','key',k,'baseRev',row.rev,'value',row.value || '{"name":"계획"}'::jsonb)))));
begin
    assert not has_function_privilege('authenticated','wjb_sync.apply_journal_plan(jsonb)','EXECUTE');
    assert not (public.wjb_v2_workspace_sync(jsonb_set(request,'{params,journalPlan,head}','"0"'))->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(request)->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(request)->>'replayed')::boolean;
    assert not (public.wjb_v2_workspace_sync(jsonb_set(request,'{params,opId}',to_jsonb(gen_random_uuid())))->>'applied')::boolean;
    assert (select value->>'name'='계획' from wjb_sync.record where record_key=k);
    raise notice 'Journal plan: per-space head locking, atomic record updates, private entry and idempotent replay passed';
end
$tests$;
