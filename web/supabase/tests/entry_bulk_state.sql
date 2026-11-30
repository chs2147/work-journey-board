\set ON_ERROR_STOP on
\ir entry_structure.sql
\ir ../migrations/20261130043708_wjb_web_entry_bulk_state.sql

create function public.fixture_bulk(action text, record_keys text[], caller integer default 1) returns jsonb
language sql as $fixture$
select jsonb_set(public.fixture_move_args(gen_random_uuid(),0,'todo',caller),'{params}',jsonb_build_object(
    'workspaceId',s.workspace_id,'opId',gen_random_uuid(),'entryBulkState',
    jsonb_build_object('action',action,'head',s.seq::text,'keys',record_keys)
)) from wjb_sync.space s
$fixture$;

do $tests$
declare
    ws uuid := (select workspace_id from wjb_sync.space);
    parent text := wjb_sync.transfer_key('entry_item',array['bulk-parent']);
    child text := wjb_sync.transfer_key('entry_item',array['bulk-child']);
    separate text := wjb_sync.transfer_key('entry_item',array['bulk-separate']);
    other text := wjb_sync.transfer_key('entry_item',array['bulk-other']);
    foreign_cell text := wjb_sync.transfer_key('entry_item',array['board-dest']);
    completed text := '2026-03-23T01:00:00.000Z';
    request jsonb;
    result jsonb;
begin
    assert not has_function_privilege('service_role','wjb_sync.entry_bulk_state(jsonb)','EXECUTE');
    insert into wjb_sync.record(workspace_id,table_name,record_key,value,rev,seq)
    select ws,'entry_item',key,jsonb_build_object('id',id,'date','2026-03-23','category_id','board-structure-a',
       'seq',position,'depth',depth,'text',id,'flagged',flag,'flag_done_at',done_at,'kanban_section_id',lane),0,0
    from (values (parent,'bulk-parent',1,0,1,null,'monitor'),
                 (child,'bulk-child',2,1,1,null,null),
                 (separate,'bulk-separate',3,1,0,completed,null),
                 (other,'bulk-other',4,0,0,null,null)) x(key,id,position,depth,flag,done_at,lane);

    assert not (public.wjb_v2_workspace_sync(public.fixture_bulk('complete',array[parent,foreign_cell]))->>'applied')::boolean;
    assert (select value->>'flagged'='1' from wjb_sync.record where record_key=parent);
    begin
      perform public.wjb_v2_workspace_sync(public.fixture_bulk('complete',array[parent],2));
      raise exception 'FOREIGN_ENTRY_ALLOWED';
    exception when raise_exception then
      assert sqlerrm='SYNC_NOT_FOUND';
    end;
    request := public.fixture_bulk('complete',array[parent,other]);
    result := public.wjb_v2_workspace_sync(request);
    assert (result->>'applied')::boolean and result->>'count'='3';
    assert public.wjb_v2_workspace_sync(request)=result || '{"replayed":true}'::jsonb;
    assert not (public.wjb_v2_workspace_sync(jsonb_set(request,'{params,opId}',to_jsonb(gen_random_uuid())))->>'applied')::boolean;
    assert (select value->>'kanban_section_id' is null and value->>'completion_was_flagged'='1'
            from wjb_sync.record where record_key=parent);
    assert (select count(distinct value->>'flag_done_at')=1 and count(value->>'flag_done_at')=3
            from wjb_sync.record where record_key in (parent,child,other));
    assert (select value->>'flag_done_at'=completed from wjb_sync.record where record_key=separate);
    assert (select count(*)=2 and count(*) filter (where value->>'from_key'='monitor')=1
            from wjb_sync.record where table_name='item_status_log' and value->>'item_id' in ('bulk-parent','bulk-other')
            and value->>'source'='board' and value->>'to_key'='done');

    result := public.wjb_v2_workspace_sync(public.fixture_bulk('reopen',array[parent]));
    assert (result->>'applied')::boolean and result->>'count'='2';
    assert (select count(*)=2 from wjb_sync.record where record_key in (parent,child)
            and value->>'flagged'='1' and value->>'flag_done_at' is null);
    assert (select value->>'flag_done_at'=completed from wjb_sync.record where record_key=separate);
    assert (select value->>'flag_done_at' is not null from wjb_sync.record where record_key=other);
    assert (select count(*)=1 from wjb_sync.record where table_name='item_status_log' and value->>'item_id'='bulk-parent'
            and value->>'source'='board' and value->>'to_key'='todo');
    raise notice 'Bulk board state: same-cell scope, descendants, independent completion, flags, history, conflicts and replay passed';
end
$tests$;
