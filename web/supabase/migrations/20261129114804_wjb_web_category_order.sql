-- Keep the shared desktop category.sort_order and apply a whole reorder in one sync transaction.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table wjb_sync.applied add column category_order_hash text;

create function wjb_sync.reorder_categories(request jsonb) returns jsonb
language plpgsql
set search_path = pg_catalog
as $reorder$
declare
    params jsonb := request->'params';
    command jsonb := params->'categoryOrder';
    ws uuid := (params->>'workspaceId')::uuid;
    actor uuid := (request->>'userId')::uuid;
    device uuid := (request->>'deviceId')::uuid;
    operation uuid := (params->>'opId')::uuid;
    source_key text := command->>'key';
    before_key text := command->>'before';
    digest text;
    space wjb_sync.space;
    receipt wjb_sync.applied;
    display_order text[];
    remaining text[];
    destination integer;
    next_order text[];
    patches jsonb;
    patch_batch record;
    outcome jsonb;
    edited_at text := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
    if not wjb_migration.keys_exact(params, array['workspaceId','opId','categoryOrder'])
       or not wjb_migration.keys_exact(command, array['key','before','head'])
       or operation is null
       or jsonb_typeof(command->'head') is distinct from 'string'
       or coalesce(command->>'head', '') !~ '^(0|[1-9][0-9]{0,17})$'
       or jsonb_typeof(command->'key') is distinct from 'string'
       or coalesce(source_key, '') !~ '^[a-f0-9]{64}$'
       or jsonb_typeof(command->'before') not in ('string','null')
       or (before_key is not null and (before_key = source_key or before_key !~ '^[a-f0-9]{64}$'))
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
        if receipt.category_order_hash is distinct from digest or receipt.device_id <> device then
            raise exception 'SYNC_IDEMPOTENCY_MISMATCH';
        end if;
        return receipt.result || jsonb_build_object('replayed', true);
    end if;
    if space.seq <> (command->>'head')::bigint then return jsonb_build_object('applied', false); end if;

    select array_agg(x.record_key order by (x.value->>'sort_order')::bigint, x.record_key collate "C")
    into display_order
    from wjb_sync.record x where x.workspace_id = ws and x.table_name = 'category' and x.value is not null;
    if array_position(display_order, source_key) is null then return jsonb_build_object('applied', false); end if;
    remaining := array_remove(display_order, source_key);
    destination := case when before_key is null then cardinality(remaining) + 1
        else array_position(remaining, before_key) end;
    if destination is null then return jsonb_build_object('applied', false); end if;
    next_order := remaining[:destination-1] || array[source_key] || remaining[destination:];

    select jsonb_agg(jsonb_build_object(
        'table', 'category', 'key', x.record_key, 'baseRev', x.rev,
        'value', x.value || jsonb_build_object('sort_order', q.slot, 'updated_at', edited_at)
    ) order by q.slot) into patches
    from unnest(next_order) with ordinality q(key,slot)
    join wjb_sync.record x on x.record_key = q.key and x.workspace_id = ws and x.table_name = 'category'
    where (x.value->>'sort_order')::bigint is distinct from q.slot;
    if patches is null then return jsonb_build_object('applied', false); end if;

    -- The standard push validates each batch. The outer transaction commits every batch together.
    for patch_batch in
      select (p.position-1)/500 as number, jsonb_agg(p.value order by p.position) as changes
      from jsonb_array_elements(patches) with ordinality p(value,position)
      group by (p.position-1)/500 order by number
    loop
        outcome := public.wjb_v2_workspace_sync(jsonb_set(request, '{params}', jsonb_build_object(
            'workspaceId', ws, 'opId', case when patch_batch.number = 0 then operation else gen_random_uuid() end,
            'changes', patch_batch.changes
        )));
        if outcome->>'applied' is distinct from 'true' then raise exception 'SYNC_CATEGORY_ORDER_CONFLICT'; end if;
    end loop;
    outcome := jsonb_build_object('applied', true, 'head', outcome->>'head');
    update wjb_sync.applied x set category_order_hash = digest, result = outcome
    where x.workspace_id = ws and x.op_id = operation;
    return outcome;
end
$reorder$;

revoke all on function wjb_sync.reorder_categories(jsonb) from public, anon, authenticated, service_role;

do $install$
declare
    baseline text := pg_get_functiondef('public.wjb_v2_workspace_sync(jsonb)'::regprocedure);
    anchor text := $sql$ IF NOT wjb_migration.keys_exact(p,ARRAY['workspaceId','opId','changes'])$sql$;
begin
    if strpos(baseline, anchor) = 0 or strpos(baseline, 'wjb_sync.manage_tags(p_request)') = 0
       or strpos(baseline, 'wjb_sync.reorder_categories(p_request)') > 0 then
        raise exception 'SYNC_CATEGORY_ORDER_BASELINE_MISMATCH';
    end if;
    execute replace(baseline, anchor,
        ' IF p ? ''categoryOrder'' THEN RETURN wjb_sync.reorder_categories(p_request); END IF;' || chr(10) || anchor);
end
$install$;

commit;
