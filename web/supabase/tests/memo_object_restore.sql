\set ON_ERROR_STOP on
\ir universe_relation.sql
\ir ../migrations/20261210043011_wjb_web_memo_object_restore.sql

do $tests$
declare
    ws uuid := (select workspace_id from wjb_sync.space);
    week_key text := wjb_sync.transfer_key('week_note',array['2026-W13']);
    link_key text := wjb_sync.transfer_key('note_entry_link',array['2026-W13','three','board-first']);
    deleted uuid := gen_random_uuid();
    context jsonb := public.fixture_move_args(gen_random_uuid(),0,'todo',1);
    removal jsonb;
    restore jsonb;
    result jsonb;
begin
    assert not has_function_privilege('authenticated','wjb_sync.restore_memo_objects(jsonb)','EXECUTE');
    update wjb_sync.record set value=value || jsonb_build_object('entry_id','board-tail') where record_key=link_key;
    removal := jsonb_set(context,'{params}',jsonb_build_object('workspaceId',ws,'opId',deleted,
        'memoDelete',jsonb_build_object('table','week_note','key',week_key,'baseRev',1,'objects',array['three'])));
    restore := jsonb_set(context,'{params}',jsonb_build_object('workspaceId',ws,'opId',gen_random_uuid(),'memoRestore',deleted));
    result := public.wjb_v2_workspace_sync(removal);
    assert (result->>'undoable')::boolean and not result ? 'memoUndo';
    result := public.wjb_v2_workspace_sync(removal);
    assert (result->>'replayed')::boolean and not result ? 'memoUndo';
    assert (select value is null from wjb_sync.record where record_key=link_key);
    assert (public.wjb_v2_workspace_sync(restore)->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(restore)->>'replayed')::boolean;
    assert (select rev=2 and value->>'entry_id'='board-tail' from wjb_sync.record where record_key=link_key);
    assert (select rev=3 and (value->>'doc')::jsonb#>>'{boxes,0,id}'='three' from wjb_sync.record where record_key=week_key);
    assert not (public.wjb_v2_workspace_sync(jsonb_set(restore,'{params,opId}',to_jsonb(gen_random_uuid())))->>'applied')::boolean;

    deleted := gen_random_uuid();
    removal := jsonb_set(jsonb_set(removal,'{params,opId}',to_jsonb(deleted)),'{params,memoDelete,baseRev}','3');
    restore := jsonb_set(context,'{params}',jsonb_build_object('workspaceId',ws,'opId',gen_random_uuid(),'memoRestore',deleted));
    assert (public.wjb_v2_workspace_sync(removal)->>'applied')::boolean;
    update wjb_sync.record set rev=rev+1 where record_key=week_key;
    assert not (public.wjb_v2_workspace_sync(restore)->>'applied')::boolean;
    assert (select value is null from wjb_sync.record where record_key=link_key);
    raise notice 'Memo restore: original object and link, receipt privacy, replay and stale conflict passed';
end
$tests$;
