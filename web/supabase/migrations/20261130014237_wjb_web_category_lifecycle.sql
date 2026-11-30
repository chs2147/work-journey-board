-- Keep the desktop category and period records while applying lifecycle writes under the workspace lock.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table wjb_sync.applied add column category_lifecycle_hash text;

create function wjb_sync.category_references(table_name text, value jsonb) returns text[]
language sql immutable strict
set search_path = pg_catalog
as $refs$
    select case
        when table_name in ('entry_item', 'cabi_note', 'cabi_board', 'recurrence', 'cabinet_link',
                            'knowledge_card_category', 'category_period', 'category_tag')
          then array_remove(array[value->>'category_id'], null)
        when table_name = 'universe_relation' and value->>'deleted_at' is null
          then array_remove(array[case when value->>'from_kind' = 'category' then value->>'from_id' end,
                                  case when value->>'to_kind' = 'category' then value->>'to_id' end], null)
        else array[]::text[]
    end
$refs$;

create function wjb_sync.category_reference_conflicts(ws uuid, changes jsonb) returns jsonb
language sql stable
set search_path = pg_catalog
as $references$
    -- Report the child as a standard sync conflict so existing desktops preserve the unsynced edit.
    with incoming as materialized (
        select value->>'table' as table_name, value->>'key' as record_key,
               value->'baseRev' as base_rev, value->'value' as value
        from jsonb_array_elements(changes)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'table', i.table_name, 'key', i.record_key, 'baseRev', i.base_rev,
        'rev', prior.rev, 'exists', prior.record_key is not null, 'value', prior.value
    )), '[]'::jsonb)
    from incoming i
    left join wjb_sync.record prior on prior.workspace_id = ws and prior.table_name = i.table_name
                                    and prior.record_key = i.record_key
    where exists (
        select 1 from unnest(wjb_sync.category_references(i.table_name, i.value)) r(category_id)
        join wjb_sync.record category on category.workspace_id = ws and category.table_name = 'category'
            and category.record_key = wjb_sync.transfer_key('category', array[r.category_id])
        left join incoming next_category on next_category.table_name = 'category'
            and next_category.record_key = category.record_key
        where (next_category.record_key is null and category.value is null)
           or next_category.value = 'null'::jsonb
    );
$references$;

create function wjb_sync.change_category_lifecycle(request jsonb) returns jsonb
language plpgsql
set search_path = pg_catalog
as $lifecycle$
declare
    params jsonb := request->'params';
    command jsonb := params->'categoryLifecycle';
    ws uuid := (params->>'workspaceId')::uuid;
    actor uuid := (request->>'userId')::uuid;
    device uuid := (request->>'deviceId')::uuid;
    operation uuid := (params->>'opId')::uuid;
    category_key text := command->>'key';
    action text := command->>'action';
    today date;
    server_day date := (clock_timestamp() at time zone 'UTC')::date;
    week_start date;
    edited_at text := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    digest text;
    space wjb_sync.space;
    receipt wjb_sync.applied;
    category wjb_sync.record;
    period wjb_sync.record;
    category_id text;
    period_id text;
    patches jsonb;
    patch_batch record;
    outcome jsonb;
begin
    if not wjb_migration.keys_exact(params, array['workspaceId','opId','categoryLifecycle'])
       or not wjb_migration.keys_exact(command, array['key','action','head','date'])
       or operation is null
       or jsonb_typeof(command->'head') is distinct from 'string'
       or coalesce(command->>'head', '') !~ '^(0|[1-9][0-9]{0,17})$'
       or jsonb_typeof(command->'key') is distinct from 'string'
       or coalesce(category_key, '') !~ '^[a-f0-9]{64}$'
       or coalesce(action, '') not in ('archive','restart','delete')
       or jsonb_typeof(command->'date') is distinct from 'string'
       or coalesce(command->>'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    then raise exception 'SYNC_INVALID_CHANGE'; end if;

    perform wjb_sync.ensure_space(ws, actor);
    perform 1 from wjb_gateway.workspace x where x.id = ws and x.owner_id = actor for update;
    select * into space from wjb_sync.space x where x.workspace_id = ws and x.owner_id = actor for update;
    if not found then raise exception 'SYNC_NOT_FOUND'; end if;
    if not exists (
        select 1 from wjb_migration.workspace_header x
        where x.job_id = space.job_id and x.value->>'sourceSchema' = '20'
    ) then raise exception 'SYNC_INVALID_CHANGE'; end if;

    digest := encode(sha256(convert_to(params::text, 'UTF8')), 'hex');
    select * into receipt from wjb_sync.applied x where x.workspace_id = ws and x.op_id = operation;
    if found then
        if receipt.category_lifecycle_hash is distinct from digest or receipt.device_id <> device then
            raise exception 'SYNC_IDEMPOTENCY_MISMATCH';
        end if;
        return receipt.result || jsonb_build_object('replayed', true);
    end if;
    if space.seq <> (command->>'head')::bigint then return jsonb_build_object('applied', false); end if;

    begin
        today := (command->>'date')::date;
    exception when invalid_datetime_format or datetime_field_overflow then
        raise exception 'SYNC_INVALID_CHANGE';
    end;
    if action <> 'delete' and (today < server_day - 1 or today > server_day + 1) then
        return jsonb_build_object('applied', false, 'reason', 'date');
    end if;
    week_start := today - (extract(isodow from today)::integer - 1);

    select * into category from wjb_sync.record x
    where x.workspace_id = ws and x.table_name = 'category' and x.record_key = category_key and x.value is not null;
    if not found then return jsonb_build_object('applied', false); end if;
    category_id := category.value->>'id';

    if action = 'delete' then
        if exists (
            select 1 from wjb_sync.record x
            where x.workspace_id = ws and x.value is not null
              and x.table_name in ('entry_item','recurrence','cabi_note','cabi_board','cabinet_link',
                                   'knowledge_card_category','universe_relation')
              and category_id = any(wjb_sync.category_references(x.table_name, x.value))
        ) then return jsonb_build_object('applied', false, 'reason', 'not-empty'); end if;

        select jsonb_agg(jsonb_build_object('table', x.table_name, 'key', x.record_key, 'baseRev', x.rev,
                                          'value', null) order by (x.table_name = 'category'), x.record_key)
        into patches
        from wjb_sync.record x
        where x.workspace_id = ws and x.value is not null
          and ((x.table_name = 'category' and x.record_key = category_key)
            or (x.table_name in ('category_period','category_tag') and x.value->>'category_id' = category_id));
    else
        select * into period from wjb_sync.record x
        where x.workspace_id = ws and x.table_name = 'category_period' and x.value->>'category_id' = category_id
        order by (x.value->>'end_date' is null) desc, x.value->>'start_date' desc, x.record_key limit 1;

        if action = 'archive' then
            if period.record_key is null or period.value->>'end_date' is not null then
                return jsonb_build_object('applied', false);
            end if;
            patches := jsonb_build_array(jsonb_build_object(
                'table','category_period','key',period.record_key,'baseRev',period.rev,
                'value',period.value || jsonb_build_object('end_date',greatest(today,(period.value->>'start_date')::date))
            ));
        else
            if period.record_key is not null and period.value->>'end_date' is null then
                return jsonb_build_object('applied', false);
            end if;
            patches := jsonb_build_array(jsonb_build_object(
                'table','category','key',category.record_key,'baseRev',category.rev,
                'value',category.value || jsonb_build_object('nudge_snoozed_until',null,'updated_at',edited_at)
            ));
            if (period.value->>'end_date')::date >= week_start then
                patches := patches || jsonb_build_array(jsonb_build_object(
                    'table','category_period','key',period.record_key,'baseRev',period.rev,
                    'value',period.value || jsonb_build_object('end_date',null)
                ));
            else
                period_id := gen_random_uuid()::text;
                patches := patches || jsonb_build_array(jsonb_build_object(
                    'table','category_period','key',wjb_sync.transfer_key('category_period',array[period_id]),'baseRev',null,
                    'value',jsonb_build_object('id',period_id,'category_id',category_id,'start_date',week_start,'end_date',null)
                ));
            end if;
        end if;
    end if;

    for patch_batch in
      select (p.position-1)/500 as number, jsonb_agg(p.value order by p.position) as changes
      from jsonb_array_elements(patches) with ordinality p(value,position)
      group by (p.position-1)/500 order by number
    loop
        outcome := public.wjb_v2_workspace_sync(jsonb_set(request, '{params}', jsonb_build_object(
            'workspaceId',ws,'opId',case when patch_batch.number = 0 then operation else gen_random_uuid() end,
            'changes',patch_batch.changes
        )));
        if outcome->>'applied' is distinct from 'true' then raise exception 'SYNC_CATEGORY_LIFECYCLE_CONFLICT'; end if;
    end loop;
    outcome := jsonb_build_object('applied',true,'head',outcome->>'head');
    update wjb_sync.applied x set category_lifecycle_hash = digest, result = outcome
    where x.workspace_id = ws and x.op_id = operation;
    return outcome;
end
$lifecycle$;

revoke all on function wjb_sync.category_references(text,jsonb) from public,anon,authenticated,service_role;
revoke all on function wjb_sync.category_reference_conflicts(uuid,jsonb) from public,anon,authenticated,service_role;
revoke all on function wjb_sync.change_category_lifecycle(jsonb) from public,anon,authenticated,service_role;

do $install$
declare
    baseline text := pg_get_functiondef('public.wjb_v2_workspace_sync(jsonb)'::regprocedure);
    dispatch text := $sql$ IF NOT wjb_migration.keys_exact(p,ARRAY['workspaceId','opId','changes'])$sql$;
    before_write text := $sql$ v_seq:=sp.seq;$sql$;
begin
    if strpos(baseline,dispatch) = 0 or strpos(baseline,before_write) = 0
       or strpos(baseline,'wjb_sync.reorder_categories(p_request)') = 0
       or strpos(baseline,'wjb_sync.change_category_lifecycle(p_request)') > 0
    then raise exception 'SYNC_CATEGORY_LIFECYCLE_BASELINE_MISMATCH'; end if;
    baseline := replace(baseline,dispatch,
        ' IF p ? ''categoryLifecycle'' THEN RETURN wjb_sync.change_category_lifecycle(p_request); END IF;' || chr(10) || dispatch);
    execute replace(baseline,before_write,
        ' conflicts:=wjb_sync.category_reference_conflicts(ws,p->''changes'');' || chr(10) ||
        ' IF jsonb_array_length(conflicts)>0 THEN RETURN jsonb_build_object(''applied'',false,''conflicts'',conflicts,''head'',sp.seq::text); END IF;' || chr(10) ||
        before_write);
end
$install$;

commit;
