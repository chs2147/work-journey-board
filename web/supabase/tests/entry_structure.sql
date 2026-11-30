\set ON_ERROR_STOP on
\ir category_lifecycle.sql
\ir ../migrations/20261130042258_wjb_web_entry_structure.sql

create function public.fixture_structure(record_key text, action text, target jsonb default null, caller integer default 1) returns jsonb
language sql as $fixture$
select jsonb_set(public.fixture_move_args(gen_random_uuid(),0,'todo',caller),'{params}',jsonb_build_object(
    'workspaceId',s.workspace_id,'opId',gen_random_uuid(),'entryStructure',
    jsonb_build_object('key',r.record_key,'action',action,'head',s.seq::text,'baseRev',r.rev)
        || case when target is null then '{}'::jsonb else jsonb_build_object('target',target) end
))
from wjb_sync.space s join wjb_sync.record r using(workspace_id)
where r.table_name='entry_item' and r.record_key=fixture_structure.record_key
$fixture$;

do $tests$
declare
    ws uuid := (select workspace_id from wjb_sync.space);
    cat_a text := wjb_sync.transfer_key('category',array['board-structure-a']);
    cat_b text := wjb_sync.transfer_key('category',array['board-structure-b']);
    first text := wjb_sync.transfer_key('entry_item',array['board-first']);
    child text := wjb_sync.transfer_key('entry_item',array['board-child']);
    tail text := wjb_sync.transfer_key('entry_item',array['board-tail']);
    dest text := wjb_sync.transfer_key('entry_item',array['board-dest']);
    other text := wjb_sync.transfer_key('entry_item',array['board-other']);
    record_week text := '2026-03-09';
    next_week text := '2026-03-16';
    request jsonb;
    result jsonb;
    link_table text;
begin
    assert not has_function_privilege('service_role','wjb_sync.entry_structure(jsonb)','EXECUTE');
    assert not has_function_privilege('authenticated','wjb_sync.entry_reference_conflicts(uuid,jsonb)','EXECUTE');
    insert into wjb_sync.record(workspace_id,table_name,record_key,value,rev,seq) values
        (ws,'category',cat_a,'{"id":"board-structure-a","sort_order":1}',0,0),
        (ws,'category',cat_b,'{"id":"board-structure-b","sort_order":2}',0,0);
    insert into wjb_sync.record(workspace_id,table_name,record_key,value,rev,seq)
    select ws,'entry_item',key,jsonb_build_object('id',id,'date',day,'category_id',category_id,
       'seq',position,'depth',depth,'text',id,'due_date','2026-03-24'),0,0
    from (values (first,'board-first',record_week,'board-structure-a',3,0),
                 (child,'board-child',record_week,'board-structure-a',4,1),
                 (tail,'board-tail',record_week,'board-structure-a',5,0),
                 (dest,'board-dest',next_week,'board-structure-b',7,0),
                 (other,'board-other',next_week,'board-structure-b',8,1)) x(key,id,day,category_id,position,depth);
    insert into wjb_sync.record(workspace_id,table_name,record_key,value,rev,seq)
    select ws,t,repeat('7',64),jsonb_build_object('entry_id','board-child'),0,0
    from unnest(array['note_entry_link','cabinet_link','cabi_entry_link']) t;

    assert public.wjb_v2_workspace_sync(public.fixture_structure(first,'indent'))->>'reason'='position';
    request := public.fixture_structure(tail,'indent');
    result := public.wjb_v2_workspace_sync(request);
    assert (result->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(request)->>'replayed')::boolean;
    assert not (public.wjb_v2_workspace_sync(jsonb_set(request,'{params,opId}',to_jsonb(gen_random_uuid())))->>'applied')::boolean;
    assert (select value->>'depth'='1' from wjb_sync.record where record_key=tail);
    assert (public.wjb_v2_workspace_sync(public.fixture_structure(tail,'outdent'))->>'applied')::boolean;

    assert (public.wjb_v2_workspace_sync(public.fixture_structure(first,'down'))->>'applied')::boolean;
    assert (select value->>'seq'='2' from wjb_sync.record where record_key=first);
    assert (select value->>'seq'='3' from wjb_sync.record where record_key=child);
    assert (public.wjb_v2_workspace_sync(public.fixture_structure(first,'up'))->>'applied')::boolean;
    assert (select value->>'seq'='1' from wjb_sync.record where record_key=first);

    request := public.fixture_structure(first,'place',jsonb_build_object(
        'date',next_week,'category',cat_b,'anchor',dest,'after',true));
    assert (public.wjb_v2_workspace_sync(request)->>'applied')::boolean;
    assert (select value->>'seq'='3' and value->>'category_id'='board-structure-b' from wjb_sync.record where record_key=first);
    assert (select value->>'seq'='4' and value->>'date'=next_week and value->>'due_date'='2026-03-24'
       from wjb_sync.record where record_key=child);
    assert (select value->>'seq'='1' from wjb_sync.record where record_key=tail);
    assert (select count(*)=3 from wjb_sync.record where record_key=repeat('7',64) and value->>'entry_id'='board-child');

    -- A standalone child dropped at the top becomes a parent, then reattaches when indented.
    assert (public.wjb_v2_workspace_sync(public.fixture_structure(child,'place',jsonb_build_object(
        'date',next_week,'category',cat_b,'anchor',dest,'after',false)))->>'applied')::boolean;
    assert (select value->>'seq'='1' and value->>'depth'='0' from wjb_sync.record where record_key=child);
    assert (public.wjb_v2_workspace_sync(public.fixture_structure(child,'place',jsonb_build_object(
        'date',next_week,'category',cat_b,'anchor',null,'after',false)))->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(public.fixture_structure(child,'indent'))->>'applied')::boolean;

    begin
      perform public.wjb_v2_workspace_sync(public.fixture_structure(first,'delete',null,2));
      raise exception 'FOREIGN_ENTRY_ALLOWED';
    exception when raise_exception then
      assert sqlerrm='SYNC_NOT_FOUND';
    end;
    request := public.fixture_structure(first,'delete');
    assert (public.wjb_v2_workspace_sync(request)->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(request)->>'replayed')::boolean;
    assert (select count(*)=5 from wjb_sync.record where record_key in (first,child,repeat('7',64)) and value is null);
    assert (select count(*)=3 from wjb_sync.record where record_key in (tail,dest,other) and value is not null);

    foreach link_table in array array['note_entry_link','cabinet_link','cabi_entry_link']
    loop
      request := jsonb_set(request,'{params}',jsonb_build_object('workspaceId',ws,'opId',gen_random_uuid(),
          'changes',jsonb_build_array(jsonb_build_object('table',link_table,'key',repeat('8',64),'baseRev',null,
          'value',jsonb_build_object('entry_id','board-child')))));
      result := public.wjb_v2_workspace_sync(request);
      assert not (result->>'applied')::boolean;
      assert result->'conflicts'->0->>'key'=repeat('8',64);
    end loop;
    raise notice 'Record structure: indent/outdent, grouped reordering, cross-cell placement, deletion, link conflicts and replay passed';
end
$tests$;
