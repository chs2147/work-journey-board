-- The web requests a move or copy. The existing sync transaction owns all writes.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table wjb_sync.applied add column entry_transfer_hash text;

create function wjb_sync.transfer_key(table_name text, ids text[]) returns text
language sql immutable strict
set search_path = pg_catalog
as $$
    select encode(sha256(convert_to(
        '[' || to_json(table_name)::text || ',[' ||
        (select string_agg(to_json(id)::text, ',' order by position) from unnest(ids) with ordinality as p(id, position)) ||
        ']]', 'UTF8')), 'hex')
$$;

create function wjb_sync.entry_transfer(request jsonb) returns jsonb
language plpgsql
set search_path = pg_catalog
as $transfer$
declare
    params jsonb := request->'params';
    command jsonb := params->'entryTransfer';
    ws uuid := (params->>'workspaceId')::uuid;
    actor uuid := (request->>'userId')::uuid;
    device uuid := (request->>'deviceId')::uuid;
    operation uuid := (params->>'opId')::uuid;
    mode text := command->>'mode';
    target_day date;
    target_monday date;
    source_day text;
    category text;
    digest text;
    space wjb_sync.space;
    receipt wjb_sync.applied;
    item wjb_sync.record;
    source wjb_sync.record;
    source_position bigint;
    next_parent bigint;
    target_position bigint;
    patches jsonb := '[]';
    copied_ids jsonb := '{}';
    record_value jsonb;
    new_id text;
    first_key text;
    copied_key text;
    row_count integer := 0;
    happened_at text;
    outcome jsonb;
begin
    if not wjb_migration.keys_exact(params, array['workspaceId','opId','entryTransfer'])
       or not wjb_migration.keys_exact(command, array['key','baseRev','head','date','mode'])
       or coalesce(command->>'key', '') !~ '^[a-f0-9]{64}$'
       or jsonb_typeof(command->'baseRev') is distinct from 'number'
       or coalesce(command->>'baseRev', '') !~ '^(0|[1-9][0-9]{0,17})$'
       or jsonb_typeof(command->'head') is distinct from 'string'
       or coalesce(command->>'head', '') !~ '^(0|[1-9][0-9]{0,17})$'
       or jsonb_typeof(command->'date') is distinct from 'string'
       or coalesce(command->>'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(mode, '') not in ('move','copy') or operation is null then
        raise exception 'SYNC_INVALID_CHANGE';
    end if;
    target_day := (command->>'date')::date;
    target_monday := target_day - (extract(isodow from target_day)::integer - 1);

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
        if receipt.entry_transfer_hash is distinct from digest or receipt.device_id <> device then
            raise exception 'SYNC_IDEMPOTENCY_MISMATCH';
        end if;
        return receipt.result || jsonb_build_object('replayed', true);
    end if;

    -- A desktop write may insert a child or append a new target row without updating the selected row.
    if space.seq <> (command->>'head')::bigint then
        return jsonb_build_object('applied', false);
    end if;
    select * into item from wjb_sync.record x
    where x.workspace_id = ws and x.table_name = 'entry_item' and x.record_key = command->>'key'
      and x.value->>'depth' in ('0','1');
    if not found or item.rev <> (command->>'baseRev')::bigint then
        return jsonb_build_object('applied', false);
    end if;
    source_day := item.value->>'date';
    category := item.value->>'category_id';
    if mode = 'move' and source_day = command->>'date' then
        raise exception 'SYNC_INVALID_CHANGE';
    end if;

    if not exists (
        select 1 from wjb_sync.record x
        where x.workspace_id = ws and x.table_name = 'category' and x.value->>'id' = category
    ) or (mode = 'copy' and not exists (
        select 1 from wjb_sync.record x
        where x.workspace_id = ws and x.table_name = 'category_period' and x.value->>'category_id' = category
          and (x.value->>'start_date')::date <= target_monday + 6
          and ((x.value->>'end_date')::date >= target_monday or x.value->>'end_date' is null)
    )) then
        return jsonb_build_object('applied', false, 'reason', 'category');
    end if;

    source_position := (item.value->>'seq')::bigint;
    if item.value->>'depth' = '0' then
        select min((x.value->>'seq')::bigint) into next_parent
        from wjb_sync.record x
        where x.workspace_id = ws and x.table_name = 'entry_item' and x.value->>'date' = source_day
          and x.value->>'category_id' = category and x.value->>'depth' = '0'
          and (x.value->>'seq')::bigint > source_position;
        if exists (
            select 1 from wjb_sync.record x
            where x.workspace_id = ws and x.table_name = 'entry_item' and x.value->>'date' = source_day
              and x.value->>'category_id' = category
              and (x.value->>'seq')::bigint in (source_position, next_parent)
            group by x.value->>'seq' having count(*) > 1
        ) then return jsonb_build_object('applied', false, 'reason', 'order'); end if;
    end if;
    select coalesce(max((x.value->>'seq')::bigint),0) into target_position
    from wjb_sync.record x
    where x.workspace_id = ws and x.table_name = 'entry_item'
      and x.value->>'date' = command->>'date' and x.value->>'category_id' = category;

    happened_at := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    for source in select x.* from wjb_sync.record x
        where x.workspace_id = ws and x.table_name = 'entry_item'
          and (x.record_key = item.record_key or (
            item.value->>'depth' = '0' and x.value->>'depth' = '1'
            and x.value->>'date' = source_day and x.value->>'category_id' = category
            and (x.value->>'seq')::bigint > source_position
            and (next_parent is null or (x.value->>'seq')::bigint < next_parent)
          ))
        order by (x.value->>'seq')::bigint, x.record_key
    loop
        row_count := row_count + 1;
        if row_count > 500 or target_position >= 2147483647 then raise exception 'SYNC_LIMIT'; end if;
        target_position := target_position + 1;
        record_value := source.value || jsonb_build_object(
            'date', command->>'date', 'seq', target_position, 'updated_at', happened_at,
            'depth', case when row_count = 1 then 0 else 1 end
        );
        if mode = 'copy' then
            new_id := gen_random_uuid()::text;
            copied_ids := copied_ids || jsonb_build_object(source.value->>'id', new_id);
            record_value := record_value || jsonb_build_object(
                'id', new_id, 'created_at', happened_at, 'flag_done_at', null, 'completion_was_flagged', 1,
                'flagged', case when source.value->>'flag_done_at' is not null
                      then coalesce((source.value->>'completion_was_flagged')::integer, 1)
                      else (source.value->>'flagged')::integer end,
                'recurrence_id', null, 'kanban_section_id', null, 'import_id', null
            );
            copied_key := wjb_sync.transfer_key('entry_item', array[new_id]);
        else
            copied_key := source.record_key;
        end if;
        if row_count = 1 then first_key := copied_key; end if;
        patches := patches || jsonb_build_array(jsonb_build_object(
            'table', 'entry_item', 'key', copied_key, 'value', record_value,
            'baseRev', case when mode = 'move' then source.rev end
        ));
    end loop;

    if mode = 'copy' then
        for source in select x.* from wjb_sync.record x
            where x.workspace_id = ws and x.table_name in ('note_entry_link','cabinet_link','cabi_entry_link')
              and copied_ids ? (x.value->>'entry_id')
        loop
            if jsonb_array_length(patches) >= 500 then raise exception 'SYNC_LIMIT'; end if;
            new_id := copied_ids->>(source.value->>'entry_id');
            record_value := source.value || jsonb_build_object('entry_id', new_id);
            case source.table_name
              when 'note_entry_link' then
                record_value := record_value || jsonb_build_object('created_at', happened_at);
                copied_key := wjb_sync.transfer_key(source.table_name, array[
                    source.value->>'note_week_id', source.value->>'box_id', new_id
                ]);
              when 'cabinet_link' then
                record_value := record_value || jsonb_build_object(
                    'id', gen_random_uuid()::text, 'category_id', null, 'created_at', happened_at
                );
                copied_key := wjb_sync.transfer_key(source.table_name, array[record_value->>'id']);
              when 'cabi_entry_link' then
                copied_key := wjb_sync.transfer_key(source.table_name, array[
                    source.value->>'board_id', source.value->>'box_id', new_id
                ]);
            end case;
            patches := patches || jsonb_build_array(jsonb_build_object(
                'table', source.table_name, 'key', copied_key, 'value', record_value, 'baseRev', null
            ));
        end loop;
        -- Desktop week notes allow at most 20 linked entries per box.
        if exists (
            select 1 from (
                select patch.value->'value'->>'note_week_id' as week_id,
                       patch.value->'value'->>'box_id' as box_id,
                       count(*) as additions
                from jsonb_array_elements(patches) patch
                where patch.value->>'table' = 'note_entry_link'
                group by 1, 2
            ) incoming
            where incoming.additions + (
                select count(*) from wjb_sync.record x
                where x.workspace_id = ws and x.table_name = 'note_entry_link'
                  and x.value->>'note_week_id' = incoming.week_id and x.value->>'box_id' = incoming.box_id
            ) > 20
        ) then
            return jsonb_build_object('applied', false, 'reason', 'note-limit');
        end if;
    end if;

    if octet_length(patches::text) > 1050000 then raise exception 'SYNC_LIMIT'; end if;
    outcome := public.wjb_v2_workspace_sync(jsonb_set(request, '{params}', jsonb_build_object(
        'workspaceId', ws, 'opId', operation, 'changes', patches
    )));
    if outcome->>'applied' = 'true' then
        outcome := outcome || jsonb_build_object('transfer', jsonb_build_object('key', first_key, 'count', row_count));
        update wjb_sync.applied x set entry_transfer_hash = digest, result = outcome
        where x.workspace_id = ws and x.op_id = operation;
    end if;
    return outcome;
exception when datetime_field_overflow or invalid_datetime_format then
    raise exception 'SYNC_INVALID_CHANGE';
end
$transfer$;

revoke all on function wjb_sync.transfer_key(text,text[]) from public, anon, authenticated, service_role;
revoke all on function wjb_sync.entry_transfer(jsonb) from public, anon, authenticated, service_role;

do $install$
declare
    baseline text := pg_get_functiondef('public.wjb_v2_workspace_sync(jsonb)'::regprocedure);
    anchor text := $sql$ IF NOT wjb_migration.keys_exact(p,ARRAY['workspaceId','opId','changes'])$sql$;
begin
    if strpos(baseline, anchor) = 0 or strpos(baseline, 'wjb_sync.entry_transfer') > 0 then
        raise exception 'SYNC_ENTRY_TRANSFER_BASELINE_MISMATCH';
    end if;
    execute replace(baseline, anchor,
        ' IF p ? ''entryTransfer'' THEN RETURN wjb_sync.entry_transfer(p_request); END IF;' || chr(10) || anchor);
end
$install$;

commit;
