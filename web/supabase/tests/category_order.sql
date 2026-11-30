\set ON_ERROR_STOP on
\ir tag_management.sql
\ir ../migrations/20261129114804_wjb_web_category_order.sql

do $tests$
declare
  ws uuid := (select workspace_id from wjb_sync.space);
  initial_head text := (select seq::text from wjb_sync.space);
  first_key text := repeat('0',64);
  last_key text := repeat('f',64);
  args jsonb;
  result jsonb;
  initial_count integer;
begin
  assert not has_function_privilege('authenticated','wjb_sync.reorder_categories(jsonb)','EXECUTE');
  assert not has_function_privilege('service_role','wjb_sync.reorder_categories(jsonb)','EXECUTE');
  insert into wjb_sync.record(workspace_id,table_name,record_key,value,rev,seq)
  select ws,'category', lpad(to_hex(n),64,'0'),
         jsonb_build_object('id','category-'||n,'name','Fixture task','sort_order',0,'color','c1'),0,0
  from generate_series(0,500) n;
  insert into wjb_sync.record(workspace_id,table_name,record_key,value,rev,seq)
  values (ws,'category',last_key,'{"id":"last-task","name":"마지막 업무","sort_order":5,"color":"c2","nudge_snoozed_until":"2026-12-01"}',0,0);
  select count(*) into initial_count from wjb_sync.record where table_name='category' and value is not null;
  args := jsonb_set(public.fixture_move_args(gen_random_uuid(), 0, 'todo', 1), '{params}', jsonb_build_object(
    'workspaceId',ws,'opId',gen_random_uuid(),'categoryOrder',jsonb_build_object('key',last_key,'before',first_key,'head',initial_head)
  ));
  result := public.wjb_v2_workspace_sync(args);
  assert (result->>'applied')::boolean;
  assert (public.wjb_v2_workspace_sync(args)->>'replayed')::boolean;
  assert not (public.wjb_v2_workspace_sync(jsonb_set(args,'{params,opId}',to_jsonb(gen_random_uuid())))->>'applied')::boolean;
  assert (select value->>'sort_order' from wjb_sync.record where table_name='category' and record_key=last_key)='1';
  assert (select value->>'sort_order' from wjb_sync.record where table_name='category' and record_key=first_key)='2';
  assert (select value->>'nudge_snoozed_until' from wjb_sync.record where table_name='category' and record_key=last_key)='2026-12-01';
  assert (select count(distinct value->>'sort_order') from wjb_sync.record where table_name='category' and value is not null)=initial_count;

  args := jsonb_set(args,'{params,opId}',to_jsonb(gen_random_uuid()));
  args := jsonb_set(args,'{params,categoryOrder,head}',result->'head');
  args := jsonb_set(args,'{params,categoryOrder,before}','null');
  result := public.wjb_v2_workspace_sync(args);
  assert (result->>'applied')::boolean;
  assert (select value->>'sort_order' from wjb_sync.record where table_name='category' and record_key=last_key)=initial_count::text;
  raise notice 'Category order: ties, append, atomic batches, field preservation, stale conflict and replay passed';
end
$tests$;
