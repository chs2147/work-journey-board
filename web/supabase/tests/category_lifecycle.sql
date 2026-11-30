\set ON_ERROR_STOP on
\ir category_order.sql
\ir ../migrations/20261130014237_wjb_web_category_lifecycle.sql

update wjb_sync.space set tables=tables || array['recurrence','cabi_note','cabi_board','knowledge_card_category','universe_relation'];

create function public.fixture_lifecycle(key text, action text, caller integer default 1) returns jsonb
language sql as $fixture$
select jsonb_set(public.fixture_move_args(gen_random_uuid(),0,'todo',caller),'{params}',
  jsonb_build_object('workspaceId',workspace_id,'opId',gen_random_uuid(),'categoryLifecycle',
    jsonb_build_object('key',key,'action',action,'head',seq::text,'date',(now() at time zone 'UTC')::date)))
from wjb_sync.space
$fixture$;

do $tests$
declare
    ws uuid := (select workspace_id from wjb_sync.space);
    today date := (now() at time zone 'UTC')::date;
    monday date := date_trunc('week',today::timestamp)::date;
    active text := wjb_sync.transfer_key('category',array['lifecycle-active']);
    old text := wjb_sync.transfer_key('category',array['lifecycle-ended']);
    blank text := wjb_sync.transfer_key('category',array['lifecycle-empty']);
    old_period text := wjb_sync.transfer_key('category_period',array['lifecycle-old-period']);
    active_period text := wjb_sync.transfer_key('category_period',array['lifecycle-active-period']);
    blank_period text := wjb_sync.transfer_key('category_period',array['lifecycle-blank-period']);
    tag_link text := wjb_sync.transfer_key('category_tag',array['lifecycle-empty','qa-tag']);
    command jsonb;
    result jsonb;
    dependency text;
    dependency_value jsonb;
begin
    assert not has_function_privilege('authenticated','wjb_sync.change_category_lifecycle(jsonb)','EXECUTE');
    assert not has_function_privilege('service_role','wjb_sync.category_reference_conflicts(uuid,jsonb)','EXECUTE');
    insert into wjb_sync.record(workspace_id,table_name,record_key,value,rev,seq) values
        (ws,'category',active,'{"id":"lifecycle-active","name":"진행 업무","color":"c2"}',0,0),
        (ws,'category',old,'{"id":"lifecycle-ended","name":"종료 업무","color":"c1","nudge_snoozed_until":"2027-10-01"}',0,0),
        (ws,'category',blank,'{"id":"lifecycle-empty","name":"빈 업무","color":"c3"}',0,0),
        (ws,'category_period',active_period,jsonb_build_object('id','lifecycle-active-period','category_id','lifecycle-active','start_date',today+2,'end_date',null),0,0),
        (ws,'category_period',old_period,jsonb_build_object('id','lifecycle-old-period','category_id','lifecycle-ended','start_date',monday-14,'end_date',monday-7),0,0),
        (ws,'category_period',blank_period,jsonb_build_object('id','lifecycle-blank-period','category_id','lifecycle-empty','start_date',monday,'end_date',null),0,0),
        (ws,'category_tag',tag_link,'{"category_id":"lifecycle-empty","tag_id":"qa-tag"}',0,0);

    command := public.fixture_lifecycle(active,'archive');
    result := public.wjb_v2_workspace_sync(command);
    assert (result->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(command)->>'replayed')::boolean;
    assert not (public.wjb_v2_workspace_sync(jsonb_set(command,'{params,opId}',to_jsonb(gen_random_uuid())))->>'applied')::boolean;
    assert (select value->>'end_date' from wjb_sync.record where record_key=active_period)=(today+2)::text;
    assert (public.wjb_v2_workspace_sync(public.fixture_lifecycle(active,'restart'))->>'applied')::boolean;
    assert (select value->>'end_date' is null from wjb_sync.record where record_key=active_period);
    assert (select count(*) from wjb_sync.record where table_name='category_period' and value->>'category_id'='lifecycle-active')=1;

    assert (public.wjb_v2_workspace_sync(public.fixture_lifecycle(old,'restart'))->>'applied')::boolean;
    assert (select value->>'end_date' from wjb_sync.record where record_key=old_period)=(monday-7)::text;
    assert (select value->>'start_date' from wjb_sync.record where table_name='category_period'
      and value->>'category_id'='lifecycle-ended' and value->>'end_date' is null)=monday::text;
    assert (select value->>'nudge_snoozed_until' is null and value->>'color'='c1' from wjb_sync.record where record_key=old);

    foreach dependency in array array['entry_item','cabi_note','cabi_board','recurrence','cabinet_link','knowledge_card_category','universe_relation']
    loop
        dependency_value := case when dependency='universe_relation'
          then '{"from_kind":"entry","to_kind":"category","to_id":"lifecycle-empty"}'::jsonb
          else '{"category_id":"lifecycle-empty"}'::jsonb end;
        insert into wjb_sync.record(workspace_id,table_name,record_key,value,rev,seq)
        values (ws,dependency,repeat('8',64),dependency_value,0,0);
        assert public.wjb_v2_workspace_sync(public.fixture_lifecycle(blank,'delete'))->>'reason'='not-empty';
        delete from wjb_sync.record where table_name=dependency and record_key=repeat('8',64);
    end loop;
    begin
        perform public.wjb_v2_workspace_sync(public.fixture_lifecycle(blank,'delete',2));
        raise exception 'FOREIGN_WORKSPACE_ALLOWED';
    exception when raise_exception then
        assert sqlerrm='SYNC_NOT_FOUND';
    end;
    command := public.fixture_lifecycle(blank,'delete');
    result := public.wjb_v2_workspace_sync(command);
    assert (result->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(command)->>'replayed')::boolean;
    assert (select count(*)=3 from wjb_sync.record where record_key in (blank,blank_period,tag_link) and value is null);

    command := jsonb_set(command,'{params}',jsonb_build_object('workspaceId',ws,'opId',gen_random_uuid(),
        'changes',jsonb_build_array(jsonb_build_object('table','entry_item','key',repeat('8',64),'baseRev',null,
            'value',jsonb_build_object('id','stale-desktop-item','category_id','lifecycle-empty')))));
    result := public.wjb_v2_workspace_sync(command);
    assert not (result->>'applied')::boolean;
    assert result->'conflicts'->0->>'key'=repeat('8',64);
    assert (result->'conflicts'->0->>'exists')::boolean is false;
    assert not exists(select 1 from wjb_sync.record where table_name='entry_item' and record_key=repeat('8',64));
    raise notice 'Category lifecycle: close/reopen, new weekly period, dependent data, atomic deletion, replay and stale desktop write verified';
end
$tests$;
