\set ON_ERROR_STOP on
\ir kanban_management.sql
\ir ../migrations/20261130125137_wjb_web_cabinet_management.sql

create function public.fixture_cabinet(command jsonb, caller integer default 1) returns jsonb
language sql as $fixture$
select jsonb_set(public.fixture_move_args(gen_random_uuid(),0,'todo',caller),'{params}',jsonb_build_object(
    'workspaceId',s.workspace_id,'opId',gen_random_uuid(),'cabinetManage',
    command || jsonb_build_object('head',s.seq::text)
)) from wjb_sync.space s
$fixture$;

do $tests$
declare
    ws uuid := (select workspace_id from wjb_sync.space);
    cat_a text := wjb_sync.transfer_key('category',array['board-structure-a']);
    cat_b text := wjb_sync.transfer_key('category',array['board-structure-b']);
    folder text := wjb_sync.transfer_key('cabinet_item',array['fixture-folder']);
    entry_binding text := wjb_sync.transfer_key('cabinet_link',array['fixture-entry-binding']);
    first_key text;
    second_key text;
    first_id text;
    request jsonb;
    result jsonb;
    create_link jsonb := '{"action":"create","title":"공유 자료","url":"https://example.invalid/materials","categories":[]}';
begin
    assert not has_function_privilege('authenticated','wjb_sync.cabinet_manage(jsonb)','EXECUTE');
    update wjb_sync.space set tables=(select array_agg(distinct t) from unnest(tables || array['cabinet_item','cabinet_link']) t)
      where workspace_id=ws;
    request := public.fixture_cabinet(create_link || jsonb_build_object('categories',array[cat_a]));
    result := public.wjb_v2_workspace_sync(request);
    assert (result->>'applied')::boolean;
    first_key := result->>'key';
    first_id := request#>>'{params,opId}';
    assert first_key=wjb_sync.transfer_key('cabinet_item',array[first_id]);
    assert (public.wjb_v2_workspace_sync(request)->>'replayed')::boolean;
    assert not (public.wjb_v2_workspace_sync(jsonb_set(request,'{params,opId}',to_jsonb(gen_random_uuid())))->>'applied')::boolean;
    assert (select count(*)=1 from wjb_sync.record where table_name='cabinet_link'
        and value->>'item_id'=first_id and value->>'category_id'='board-structure-a');

    insert into wjb_sync.record(workspace_id,table_name,record_key,value,rev,seq) values
      (ws,'cabinet_link',entry_binding,jsonb_build_object('id','fixture-entry-binding','item_id',first_id,
        'category_id',null,'entry_id','board-first','created_at','2026-01-01T00:00:00.000Z'),0,0),
      (ws,'cabinet_item',folder,'{"id":"fixture-folder","kind":"folder","title":"폴더","target":null,"sort_order":2,
        "created_at":"2026-01-01T00:00:00.000Z","updated_at":"2026-01-01T00:00:00.000Z"}',0,0);
    result := public.wjb_v2_workspace_sync(public.fixture_cabinet(create_link ||
      jsonb_build_object('title','중복 제목','categories',array[cat_b])));
    assert (result->>'applied')::boolean and result->>'key'=first_key;
    assert (select value->>'title'='공유 자료' from wjb_sync.record where record_key=first_key);
    assert (select count(*)=2 from wjb_sync.record where table_name='cabinet_link'
      and value->>'item_id'=first_id and value->>'category_id' is not null);

    assert (public.wjb_v2_workspace_sync(public.fixture_cabinet(jsonb_build_object(
      'action','bindings','key',first_key,'categories',array[cat_b])))->>'applied')::boolean;
    assert (select count(*)=1 from wjb_sync.record where table_name='cabinet_link'
      and value->>'item_id'=first_id and value->>'category_id'='board-structure-b');
    assert (select count(*)=2 from wjb_sync.record where table_name='cabinet_link' and value->>'item_id'=first_id);
    assert (select value->>'entry_id'='board-first' and rev=0 from wjb_sync.record where record_key=entry_binding);
    request := public.fixture_cabinet(create_link);
    assert (public.wjb_v2_workspace_sync(request)->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(request)->>'replayed')::boolean;
    assert (select seq::text=request#>>'{params,cabinetManage,head}' from wjb_sync.space);

    result := public.wjb_v2_workspace_sync(public.fixture_cabinet(create_link || '{"url":"https://example.invalid/second"}'));
    second_key := result->>'key';
    assert second_key<>first_key;
    assert (public.wjb_v2_workspace_sync(public.fixture_cabinet(jsonb_build_object(
      'action','move','key',second_key,'before',first_key)))->>'applied')::boolean;
    assert (select value->>'sort_order'='1' from wjb_sync.record where record_key=second_key);
    assert (select value->>'sort_order'='3' from wjb_sync.record where record_key=first_key);
    assert (select rev=0 and value->>'sort_order'='2' and value->>'target' is null
      from wjb_sync.record where record_key=folder);
    assert not (public.wjb_v2_workspace_sync(public.fixture_cabinet(jsonb_build_object(
      'action','move','key',first_key,'before',folder)))->>'applied')::boolean;
    assert not (public.wjb_v2_workspace_sync(public.fixture_cabinet(create_link ||
      jsonb_build_object('categories',array[repeat('b',64)])))->>'applied')::boolean;
    begin
      perform public.wjb_v2_workspace_sync(public.fixture_cabinet(create_link,2));
      raise exception 'FOREIGN_CABINET_ALLOWED';
    exception when raise_exception then
      assert sqlerrm='SYNC_NOT_FOUND';
    end;
    begin
      perform public.wjb_v2_workspace_sync(public.fixture_cabinet(create_link || '{"url":"https://u@example.invalid"}'));
      raise exception 'CREDENTIAL_URL_ALLOWED';
    exception when raise_exception then
      assert sqlerrm='SYNC_INVALID_CHANGE';
    end;
end
$tests$;
