\set ON_ERROR_STOP on
\ir entry_transfer.sql
\ir ../migrations/20261129104259_wjb_web_tag_management.sql

update wjb_sync.space set tables = tables || array['tag','category_tag'];

create function public.fixture_tag_args(op uuid, command jsonb, caller integer default 1) returns jsonb
language sql as $$
select jsonb_set(public.fixture_move_args(op, 0, 'todo', caller), '{params}', jsonb_build_object(
  'workspaceId', workspace_id, 'opId', op, 'tagManage', command || jsonb_build_object('head', seq::text)
))
from wjb_sync.space
$$;

do $tests$
declare
  ws uuid := (select workspace_id from wjb_sync.space);
  command jsonb;
  first_tag wjb_sync.record;
  second_tag wjb_sync.record;
  affected_count integer;
begin
  assert not has_function_privilege('authenticated','wjb_sync.manage_tags(jsonb)','EXECUTE');
  assert not has_function_privilege('service_role','wjb_sync.manage_tags(jsonb)','EXECUTE');
  command := public.fixture_tag_args(gen_random_uuid(), '{"action":"create","name":"First"}');
  assert (public.wjb_v2_workspace_sync(command)->>'applied')::boolean;
  assert (public.wjb_v2_workspace_sync(command)->>'replayed')::boolean;
  assert not (public.wjb_v2_workspace_sync(
    jsonb_set(command,'{params,opId}',to_jsonb(gen_random_uuid())))->>'applied')::boolean;

  command := public.fixture_tag_args(gen_random_uuid(), '{"action":"create","name":"FIRST"}');
  assert public.wjb_v2_workspace_sync(command)->>'reason' = 'name';
  assert (public.wjb_v2_workspace_sync(public.fixture_tag_args(
    gen_random_uuid(), '{"action":"create","name":"둘째"}'))->>'applied')::boolean;

  select * into first_tag from wjb_sync.record where table_name='tag' and value->>'name'='First';
  select * into second_tag from wjb_sync.record where table_name='tag' and value->>'name'='둘째';
  assert first_tag.record_key = wjb_sync.transfer_key('tag', array[first_tag.value->>'id']);
  command := public.fixture_tag_args(gen_random_uuid(), jsonb_build_object(
    'action','rename','key',second_tag.record_key,'name','셋째'));
  assert (public.wjb_v2_workspace_sync(command)->>'applied')::boolean;
  command := public.fixture_tag_args(gen_random_uuid(), jsonb_build_object(
    'action','move','key',second_tag.record_key,'direction','up'));
  assert (public.wjb_v2_workspace_sync(command)->>'applied')::boolean;
  assert (select value->>'sort_order' from wjb_sync.record where record_key=second_tag.record_key)='1';
  assert (select value->>'sort_order' from wjb_sync.record where record_key=first_tag.record_key)='2';

  begin
    command := public.fixture_tag_args(gen_random_uuid(), '{"action":"create","name":"Foreign"}', 2);
    perform public.wjb_v2_workspace_sync(command);
    raise exception 'FOREIGN_WORKSPACE_ALLOWED';
  exception when raise_exception then
    assert sqlerrm='SYNC_NOT_FOUND';
  end;
  begin
    command := jsonb_set(public.fixture_tag_args(gen_random_uuid(), '{}'::jsonb), '{params}', jsonb_build_object(
      'workspaceId',ws,'opId',gen_random_uuid(),'changes',jsonb_build_array(jsonb_build_object(
        'table','tag','key',repeat('9',64),'baseRev',null,'value',jsonb_build_object('id','from-desktop','name','first')
      ))
    ));
    perform public.wjb_v2_workspace_sync(command);
    raise exception 'DUPLICATE_DESKTOP_TAG_ALLOWED';
  exception when unique_violation then
    null;
  end;

  insert into wjb_sync.record(workspace_id,table_name,record_key,value,rev,seq)
  select ws,'category_tag',wjb_sync.transfer_key('category_tag',array[n::text,first_tag.value->>'id']),
         jsonb_build_object('category_id',n::text,'tag_id',first_tag.value->>'id'),0,0
  from generate_series(1,501) n;
  command := public.fixture_tag_args(gen_random_uuid(), jsonb_build_object('action','delete','key',first_tag.record_key));
  assert (public.wjb_v2_workspace_sync(command)->>'applied')::boolean;
  assert (public.wjb_v2_workspace_sync(command)->>'replayed')::boolean;
  select count(*) into affected_count from wjb_sync.record where table_name='category_tag' and value is null;
  assert affected_count=501;
  assert (select value is null from wjb_sync.record where record_key=first_tag.record_key);
  assert (select value->>'name' from wjb_sync.record where record_key=second_tag.record_key)='셋째';
  raise notice 'Tag management: revisions, name uniqueness, access, replay, renaming, ordering and 501 atomic link removals passed';
end
$tests$;
