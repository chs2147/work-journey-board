\set ON_ERROR_STOP on
\ir kanban_move.sql
\ir ../migrations/20261129063118_wjb_web_entry_transfer.sql

update wjb_sync.space set tables = tables || array['category','category_period','note_entry_link','cabinet_link','cabi_entry_link'];
insert into wjb_sync.record (workspace_id, table_name, record_key, value, rev, seq)
select workspace_id, item.table_name, repeat(item.mark,64), item.value::jsonb, 0, 0
from wjb_sync.space cross join (values
  ('category','1','{"id":"category-1","name":"업무"}'),
  ('category_period','2','{"id":"period-1","category_id":"category-1","start_date":"2026-11-23","end_date":null}'),
  ('note_entry_link','3','{"note_week_id":"2026-W48","box_id":"한글 상자","entry_id":"a","created_at":"2026-11-27T01:00:00.000Z"}'),
  ('cabi_entry_link','4','{"board_id":"board","box_id":"box","entry_id":"b"}'),
  ('cabinet_link','5','{"id":"cabinet","item_id":"file","category_id":null,"entry_id":"a","created_at":"2026-11-27T01:00:00.000Z"}'),
  ('entry_item','6','{"id":"target","category_id":"category-1","date":"2026-12-02","seq":8,"depth":0,"flagged":0,"text":"기존 기록"}')
) item(table_name,mark,value);

create function public.fixture_transfer_args(op uuid, source text, mode text, target_date text) returns jsonb
language sql as $$
  select jsonb_set(public.fixture_move_args(op, r.rev, 'todo'), '{params}', jsonb_build_object(
    'workspaceId', s.workspace_id, 'opId', op, 'entryTransfer', jsonb_build_object(
      'key', r.record_key, 'baseRev', r.rev, 'head', s.seq::text, 'date', target_date, 'mode', mode
    )
  ))
  from wjb_sync.space s join wjb_sync.record r using (workspace_id)
  where r.table_name = 'entry_item' and r.record_key = repeat(source,64)
$$;

do $tests$
declare
  operation uuid := gen_random_uuid();
  command jsonb;
  result jsonb;
  clone jsonb;
  child_id text;
begin
  assert not has_function_privilege('authenticated','wjb_sync.entry_transfer(jsonb)','EXECUTE');
  assert not has_function_privilege('service_role','wjb_sync.entry_transfer(jsonb)','EXECUTE');

  -- Move accepts a date outside the category period. Copy follows the desktop visibility rule.
  command := public.fixture_transfer_args(gen_random_uuid(),'a','copy','2026-10-01');
  assert public.wjb_v2_workspace_sync(command)->>'reason' = 'category';

  command := public.fixture_transfer_args(operation,'a','copy','2026-12-02');
  result := public.wjb_v2_workspace_sync(command);
  assert result->'transfer'->>'count' = '3';
  assert (public.wjb_v2_workspace_sync(command)->>'replayed')::boolean;
  assert not (public.wjb_v2_workspace_sync(
    jsonb_set(command,'{params,opId}',to_jsonb(gen_random_uuid())))->>'applied')::boolean;

  select value into clone from wjb_sync.record where record_key = result->'transfer'->>'key';
  assert clone->>'id' <> 'a' and clone->>'date' = '2026-12-02' and clone->>'seq' = '9';
  assert clone->>'flag_done_at' is null and clone->>'flagged' = '1';
  assert exists (select 1 from wjb_sync.record where table_name='note_entry_link'
    and value->>'entry_id'=clone->>'id' and value->>'box_id'='한글 상자');
  assert exists (select 1 from wjb_sync.record where table_name='cabinet_link'
    and value->>'entry_id'=clone->>'id' and value->>'item_id'='file');
  select value->>'id' into child_id from wjb_sync.record where table_name='entry_item'
    and value->>'date'='2026-12-02' and value->>'seq'='10';
  assert exists (select 1 from wjb_sync.record where table_name='cabi_entry_link'
    and value->>'entry_id'=child_id and value->>'board_id'='board');

  result := public.wjb_v2_workspace_sync(public.fixture_transfer_args(gen_random_uuid(),'a','move','2026-10-01'));
  assert result->'transfer'->>'key' = repeat('a',64) and result->'transfer'->>'count' = '3';
  assert (select value->>'date' from wjb_sync.record where record_key=repeat('b',64)) = '2026-10-01';
  assert (select value->>'date' from wjb_sync.record where record_key=repeat('d',64)) = '2026-11-27';
  assert (select value->>'entry_id' from wjb_sync.record where record_key=repeat('3',64)) = 'a';

  result := public.wjb_v2_workspace_sync(public.fixture_transfer_args(gen_random_uuid(),'b','move','2026-12-02'));
  assert result->'transfer'->>'key' = repeat('b',64) and result->'transfer'->>'count' = '1';
  assert (select value->>'depth' from wjb_sync.record where record_key=repeat('b',64)) = '0';
  drop function public.fixture_transfer_args(uuid,text,text,text);
end
$tests$;
