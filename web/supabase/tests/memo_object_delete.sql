\set ON_ERROR_STOP on
\ir cabinet_management.sql
\ir ../migrations/20261209213741_wjb_web_memo_object_delete.sql

create function pg_temp.reject_memo_fixture() returns trigger language plpgsql as $fixture$
begin
    if new.table_name='week_note' and current_setting('wj.reject_memo_fixture',true)='on'
    then raise exception 'FIXTURE_MEMO_WRITE_FAILED'; end if;
    return new;
end
$fixture$;
create trigger reject_memo_fixture before update on wjb_sync.record for each row
execute function pg_temp.reject_memo_fixture();

do $tests$
declare
    ws uuid := (select workspace_id from wjb_sync.space);
    week_key text := wjb_sync.transfer_key('week_note',array['2026-W13']);
    board_key text := wjb_sync.transfer_key('cabi_board',array['fixture-memo-board']);
    week_link text := wjb_sync.transfer_key('note_entry_link',array['2026-W13','one','board-first']);
    kept_link text := wjb_sync.transfer_key('note_entry_link',array['2026-W13','three','board-first']);
    board_link text := wjb_sync.transfer_key('cabi_entry_link',array['fixture-memo-board','one','board-first']);
    document text := '{"v":1,"extra":"keep","boxes":[{"id":"one","kind":"text"},{"id":"two","kind":"link"},{"id":"three","kind":"image","asset":"fixture-image"}],"edges":[{"from":"one","to":"three"},{"from":"three","to":"two"},{"from":"two","to":"three"}]}';
    request jsonb;
    command jsonb;
    result jsonb;
    after_doc jsonb;
begin
    assert not has_function_privilege('authenticated','wjb_sync.delete_memo_objects(jsonb)','EXECUTE');
    assert not has_function_privilege('service_role','wjb_sync.delete_memo_objects(jsonb)','EXECUTE');
    update wjb_sync.space set tables=(select array_agg(distinct t) from unnest(tables ||
        array['week_note','cabi_board','note_entry_link','cabi_entry_link']) t) where workspace_id=ws;
    insert into wjb_sync.record(workspace_id,table_name,record_key,value,rev,seq) values
      (ws,'week_note',week_key,jsonb_build_object('week_id','2026-W13','updated_at','2026-03-23T00:00:00Z',
        'doc',document),0,0),
      (ws,'cabi_board',board_key,jsonb_build_object('id','fixture-memo-board','category_id','board-structure-a',
        'format_version',2,'revision',7,'updated_at','2026-03-23T00:00:00Z','doc',document),0,0),
      (ws,'note_entry_link',week_link,'{"note_week_id":"2026-W13","box_id":"one","entry_id":"board-first","created_at":"2026-03-23T00:00:00Z"}',0,0),
      (ws,'note_entry_link',kept_link,'{"note_week_id":"2026-W13","box_id":"three","entry_id":"board-first","created_at":"2026-03-23T00:00:00Z"}',0,0),
      (ws,'cabi_entry_link',board_link,'{"board_id":"fixture-memo-board","box_id":"one","entry_id":"board-first"}',0,0);

    command := jsonb_build_object('table','week_note','key',week_key,'baseRev',0,'objects',array['one','two']);
    request := jsonb_set(public.fixture_move_args(gen_random_uuid(),0,'todo',1),'{params}',
        jsonb_build_object('workspaceId',ws,'opId',gen_random_uuid(),'memoDelete',command));
    assert not (public.wjb_v2_workspace_sync(jsonb_set(request,'{params,memoDelete,baseRev}','1'))->>'applied')::boolean;
    assert (select rev=0 and value is not null from wjb_sync.record where record_key=week_link);
    perform set_config('wj.reject_memo_fixture','on',true);
    begin
        perform public.wjb_v2_workspace_sync(request);
        raise exception 'FAILED_MEMO_WRITE_ACCEPTED';
    exception when others then
        if sqlerrm <> 'FIXTURE_MEMO_WRITE_FAILED' then raise; end if;
    end;
    perform set_config('wj.reject_memo_fixture','off',true);
    assert (select rev=0 and value is not null from wjb_sync.record where record_key=week_link);
    assert (select rev=0 and value->>'doc'=document from wjb_sync.record where record_key=week_key);
    result := public.wjb_v2_workspace_sync(request);
    assert (result->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(request)->>'replayed')::boolean;
    begin
        perform public.wjb_v2_workspace_sync(jsonb_set(request,'{params,memoDelete,objects}','["three"]'));
        raise exception 'CHANGED_MEMO_REPLAY_ALLOWED';
    exception when others then
        if sqlerrm <> 'SYNC_IDEMPOTENCY_MISMATCH' then raise; end if;
    end;
    assert (select value is null and rev=1 from wjb_sync.record where record_key=week_link);
    assert (select value is not null and rev=0 from wjb_sync.record where record_key=kept_link);
    assert (select value is not null and rev=0 from wjb_sync.record where record_key=board_link);
    select (value->>'doc')::jsonb into after_doc from wjb_sync.record where record_key=week_key;
    assert after_doc = '{"v":1,"extra":"keep","boxes":[{"id":"three","kind":"image","asset":"fixture-image"}]}'::jsonb;

    command := jsonb_build_object('table','cabi_board','key',board_key,'baseRev',0,'objects',array['one']);
    request := jsonb_set(request,'{params}',jsonb_build_object(
        'workspaceId',ws,'opId',gen_random_uuid(),'memoDelete',command));
    assert (public.wjb_v2_workspace_sync(request)->>'applied')::boolean;
    assert (select value is null and rev=1 from wjb_sync.record where record_key=board_link);
    assert (select value->>'revision'='8' and rev=1 from wjb_sync.record where record_key=board_key);
    assert (select jsonb_array_length((value->>'doc')::jsonb->'boxes')=2
        and jsonb_array_length((value->>'doc')::jsonb->'edges')=2 from wjb_sync.record where record_key=board_key);

    request := jsonb_set(public.fixture_move_args(gen_random_uuid(),0,'todo',2),'{params}',request->'params');
    begin
        perform public.wjb_v2_workspace_sync(request);
        raise exception 'FOREIGN_MEMO_DELETE_ALLOWED';
    exception when others then
        if sqlerrm not in ('SYNC_NOT_FOUND','SYNC_ACCESS_DENIED') then raise; end if;
    end;
    raise notice 'Memo objects: both board types, edges, record links, rollback, revisions, replay and account isolation passed';
end
$tests$;
drop trigger reject_memo_fixture on wjb_sync.record;
