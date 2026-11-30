\set ON_ERROR_STOP on
\ir entry_bulk_state.sql
\ir ../migrations/20261130045426_wjb_web_kanban_management.sql

create function public.fixture_kanban(command jsonb, caller integer default 1) returns jsonb
language sql as $fixture$
select jsonb_set(public.fixture_move_args(gen_random_uuid(),0,'todo',caller),'{params}',jsonb_build_object(
    'workspaceId',s.workspace_id,'opId',gen_random_uuid(),'kanbanManage',
    command || jsonb_build_object('head',s.seq::text)
)) from wjb_sync.space s
$fixture$;

do $tests$
declare
    ws uuid := (select workspace_id from wjb_sync.space);
    settings_key text := wjb_sync.transfer_key('app_meta',array['settings']);
    entry1 text;
    entry2 text;
    section_key text;
    owner_section text;
    request jsonb;
    result jsonb;
    preferences jsonb;
begin
    assert not has_function_privilege('authenticated','wjb_sync.kanban_manage(jsonb)','EXECUTE');
    update wjb_sync.space set tables=array_append(tables,'app_meta')
      where workspace_id=ws and not 'app_meta'=any(tables);
    insert into wjb_sync.record(workspace_id,table_name,record_key,value,rev,seq)
    values (ws,'app_meta',settings_key,
      '{"key":"settings","value":"{\"theme\":\"signature\",\"ui\":{\"compact\":true},\"workspace\":{\"name\":\"Keep\"}}"}',0,0)
    on conflict (workspace_id,table_name,record_key) do update set value=excluded.value;

    request := public.fixture_kanban('{"action":"section-create","name":"리뷰","color":"teal","icon":"eyes"}');
    result := public.wjb_v2_workspace_sync(request);
    assert (result->>'applied')::boolean;
    owner_section := result->>'section';
    section_key := wjb_sync.transfer_key('kanban_section',array[owner_section]);
    assert (public.wjb_v2_workspace_sync(request)->>'replayed')::boolean;
    assert not (public.wjb_v2_workspace_sync(jsonb_set(request,'{params,opId}',to_jsonb(gen_random_uuid())))->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(public.fixture_kanban(
      '{"action":"section-create","name":"리뷰","color":"rose","icon":null}'))->>'reason')='name';
    begin
      perform public.wjb_v2_workspace_sync(public.fixture_kanban(
        '{"action":"section-icon","section":"todo","icon":"clipboard"}',2));
      raise exception 'FOREIGN_SECTION_ALLOWED';
    exception when raise_exception then
      assert sqlerrm='SYNC_NOT_FOUND';
    end;
    result := public.wjb_v2_workspace_sync(public.fixture_kanban(jsonb_build_object(
      'action','section-edit','section',owner_section,'name','새 리뷰','color','rose','icon','bell')));
    assert (result->>'applied')::boolean;
    assert (select value->>'name'='새 리뷰' and value->>'color'='rose' from wjb_sync.record where record_key=section_key);
    assert (public.wjb_v2_workspace_sync(public.fixture_kanban(
      '{"action":"section-icon","section":"todo","icon":"rocket"}'))->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(public.fixture_kanban(jsonb_build_object(
      'action','section-order','order',jsonb_build_array('done',owner_section,'todo','monitoring'))))->>'applied')::boolean;
    select (value->>'value')::jsonb into preferences from wjb_sync.record where record_key=settings_key;
    assert preferences->>'theme'='signature' and preferences#>>'{ui,compact}'='true';
    assert preferences#>>'{workspace,name}'='Keep';
    assert preferences#>>'{ui,kanbanColumns,order,0}'='done';
    assert preferences#>>'{ui,kanbanColumns,icons,todo}'='rocket';
    assert preferences->'ui'->'kanbanColumns'->'icons'->>owner_section='bell';

    request := public.fixture_kanban(jsonb_build_object(
      'action','card-create','section',owner_section,'category','board-structure-a','date','2026-03-22','text','칸반 기록'));
    result := public.wjb_v2_workspace_sync(request);
    assert (result->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(request)->>'replayed')::boolean;
    entry1 := result->>'key';
    result := public.wjb_v2_workspace_sync(public.fixture_kanban(jsonb_build_object(
      'action','card-create','section',owner_section,'category','board-structure-a','date','2026-03-23','text','다른 날짜')));
    assert (result->>'applied')::boolean;
    entry2 := result->>'key';
    assert (select value->>'seq'='5' and value->>'kanban_section_id'=owner_section from wjb_sync.record where record_key=entry2);
    request := jsonb_set(public.fixture_bulk('complete',array[entry1,entry2]),'{params,entryBulkState,scope}','"kanban"');
    result := public.wjb_v2_workspace_sync(request);
    assert (result->>'applied')::boolean and result->>'count'='2';
    assert (public.wjb_v2_workspace_sync(request)->>'replayed')::boolean;
    assert (select count(*)=2 from wjb_sync.record where table_name='item_status_log'
        and value->>'batch_id'=request#>>'{params,opId}' and value->>'source'='bulk');
    result := public.wjb_v2_workspace_sync(jsonb_set(
      public.fixture_bulk('reopen',array[entry1,entry2]),'{params,entryBulkState,scope}','"kanban"'));
    assert (result->>'applied')::boolean and result->>'count'='2';
    assert (select count(*)=2 from wjb_sync.record where record_key in (entry1,entry2) and value->>'flag_done_at' is null);
    result := public.wjb_v2_workspace_sync(public.fixture_kanban(
      '{"action":"card-create","section":"done","category":"board-structure-a","date":"2026-03-22","text":"완료 카드"}'));
    assert (result->>'applied')::boolean;
    assert (select value->>'flag_done_at' is not null and value->>'kanban_section_id' is null
      from wjb_sync.record where record_key=result->>'key');

    perform public.wjb_v2_workspace_sync(public.fixture_kanban(jsonb_build_object(
      'action','card-create','section',owner_section,'category','board-structure-a','date','2026-03-22','text','유지할 카드')));
    request := public.fixture_kanban(jsonb_build_object('action','section-delete','section',owner_section));
    assert (public.wjb_v2_workspace_sync(request)->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(request)->>'replayed')::boolean;
    assert (select value is null from wjb_sync.record where record_key=section_key);
    assert (select count(*)=1 from wjb_sync.record where table_name='entry_item'
        and value->>'text'='유지할 카드' and value->>'kanban_section_id' is null);
    assert (select count(*)=1 from wjb_sync.record where table_name='item_status_log'
        and value->>'source'='section' and value->>'from_key'=owner_section and value->>'to_key'='todo');
    select (value->>'value')::jsonb into preferences from wjb_sync.record where record_key=settings_key;
    assert not (preferences->'ui'->'kanbanColumns'->'order' ? owner_section);
    assert not (preferences->'ui'->'kanbanColumns'->'icons' ? owner_section);
    raise notice 'Kanban management: shared settings, CRUD, quick add, bulk completion, history, replay and isolation passed';
end
$tests$;
