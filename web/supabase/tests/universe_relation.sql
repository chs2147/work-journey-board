\set ON_ERROR_STOP on
\ir memo_object_delete.sql
\ir ../migrations/20261210021234_wjb_web_universe_relation.sql

create function pg_temp.relation_request(command jsonb, actor int default 1, op uuid default gen_random_uuid())
returns jsonb language sql as $fixture$
    select jsonb_set(public.fixture_move_args(gen_random_uuid(),0,'todo',actor),'{params}',
        jsonb_build_object('workspaceId',(select workspace_id from wjb_sync.space),'opId',op,'universeRelation',command))
$fixture$;

do $tests$
declare
    source jsonb := '{"kind":"entry","id":"board-tail","week":null}';
    target jsonb := '{"kind":"note","id":"three","week":"2026-W13"}';
    forward jsonb := jsonb_build_object('action','create','from',source,'to',target,'type','related','note','회의 근거');
    backward jsonb := forward || jsonb_build_object('from',target,'to',source);
    request jsonb := pg_temp.relation_request(forward);
    result jsonb;
    saved_key text;
    edit jsonb;
    removal jsonb;
    restore jsonb;
    duplicate text;
begin
    assert not has_function_privilege('authenticated','wjb_sync.manage_universe_relation(jsonb)','EXECUTE');
    assert not has_function_privilege('service_role','wjb_sync.universe_relation_end_exists(uuid,jsonb)','EXECUTE');
    update wjb_sync.space set tables=array_append(tables,'universe_relation')
        where not ('universe_relation'=any(tables));

    result := public.wjb_v2_workspace_sync(request);
    assert (result->>'applied')::boolean and result->>'rev'='1';
    saved_key := result->>'key';
    assert saved_key=wjb_sync.transfer_key('universe_relation',array[request#>>'{params,opId}']);
    assert (public.wjb_v2_workspace_sync(request)->>'replayed')::boolean;
    assert (select value->>'note'='회의 근거' and value->>'to_week'='2026-W13' and value->>'revision'='1'
        from wjb_sync.record where record_key=saved_key);
    begin
        perform public.wjb_v2_workspace_sync(jsonb_set(request,'{params,universeRelation,note}','"바뀐 내용"'));
        raise exception 'CHANGED_RELATION_REPLAY_ALLOWED';
    exception when others then
        if sqlerrm <> 'SYNC_IDEMPOTENCY_MISMATCH' then raise; end if;
    end;
    assert public.wjb_v2_workspace_sync(pg_temp.relation_request(backward))->>'reason'='duplicate';
    assert public.wjb_v2_workspace_sync(pg_temp.relation_request(
        jsonb_set(forward,'{to,id}','"missing"')))->>'reason'='missing';
    begin
        perform public.wjb_v2_workspace_sync(pg_temp.relation_request(forward || jsonb_build_object('to',source)));
        raise exception 'SELF_RELATION_ALLOWED';
    exception when others then
        if sqlerrm <> 'SYNC_INVALID_CHANGE' then raise; end if;
    end;

    edit := jsonb_build_object('action','update','key',saved_key,'baseRev',1,
        'type','supports','note','편집한 메모','swap',true);
    result := public.wjb_v2_workspace_sync(pg_temp.relation_request(edit));
    assert (result->>'applied')::boolean and result->>'rev'='2';
    assert (select value->>'from_kind'='note' and value->>'to_id'='board-tail' and value->>'relation_type'='supports'
        and value->>'note'='편집한 메모' and value->>'revision'='2' from wjb_sync.record where record_key=saved_key);
    assert not (public.wjb_v2_workspace_sync(pg_temp.relation_request(edit))->>'applied')::boolean;
    assert (public.wjb_v2_workspace_sync(pg_temp.relation_request(
        forward || '{"type":"supports"}'))->>'applied')::boolean;

    removal := jsonb_build_object('action','delete','key',saved_key,'baseRev',2);
    restore := jsonb_build_object('action','restore','key',saved_key,'baseRev',3);
    request := pg_temp.relation_request(removal);
    result := public.wjb_v2_workspace_sync(request);
    assert (result->>'applied')::boolean and result->>'rev'='3';
    assert (public.wjb_v2_workspace_sync(request)->>'replayed')::boolean;
    assert (select value->>'deleted_at' is not null from wjb_sync.record where record_key=saved_key);
    assert (select value is not null from wjb_sync.record where table_name='entry_item'
        and record_key=wjb_sync.transfer_key('entry_item',array['board-tail']));

    result := public.wjb_v2_workspace_sync(pg_temp.relation_request(backward || '{"type":"supports"}'));
    duplicate := result->>'key';
    assert (result->>'applied')::boolean;
    request := pg_temp.relation_request(restore);
    assert public.wjb_v2_workspace_sync(request)->>'reason'='duplicate';
    assert (public.wjb_v2_workspace_sync(pg_temp.relation_request(
        removal || jsonb_build_object('key',duplicate,'baseRev',1)))->>'applied')::boolean;
    result := public.wjb_v2_workspace_sync(request);
    assert (result->>'applied')::boolean and result->>'rev'='4';
    assert (public.wjb_v2_workspace_sync(request)->>'replayed')::boolean;
    assert (select value->>'deleted_at' is null and value->>'revision'='4'
        from wjb_sync.record where record_key=saved_key);
    begin
        perform public.wjb_v2_workspace_sync(pg_temp.relation_request(forward,2));
        raise exception 'FOREIGN_RELATION_ALLOWED';
    exception when others then
        if sqlerrm not in ('SYNC_NOT_FOUND','SYNC_ACCESS_DENIED') then raise; end if;
    end;
    raise notice 'Universe relation: endpoints, duplicates, direction, revision, restore, replay and account isolation passed';
end
$tests$;
