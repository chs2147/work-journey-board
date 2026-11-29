-- Tag edits use the same workspace lock, record revisions, and receipts as other sync writes.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table wjb_sync.applied add column tag_manage_hash text;

-- Match the desktop SQLite lower(name) index for regular desktop pushes as well.
create unique index wjb_sync_tag_name on wjb_sync.record (
    workspace_id, lower((value->>'name') collate "C")
) where table_name = 'tag' and value is not null;

create function wjb_sync.manage_tags(request jsonb) returns jsonb
language plpgsql
set search_path = pg_catalog
as $tags$
declare
    params jsonb := request->'params';
    command jsonb := params->'tagManage';
    ws uuid := (params->>'workspaceId')::uuid;
    actor uuid := (request->>'userId')::uuid;
    device uuid := (request->>'deviceId')::uuid;
    operation uuid := (params->>'opId')::uuid;
    action text := command->>'action';
    target_key text := command->>'key';
    next_name text := command->>'name';
    direction text := command->>'direction';
    digest text;
    space wjb_sync.space;
    receipt wjb_sync.applied;
    tag wjb_sync.record;
    tag_id text;
    ordered text[];
    position integer;
    destination integer;
    temporary text;
    patches jsonb;
    patch_batch record;
    outcome jsonb;
begin
    if not wjb_migration.keys_exact(params, array['workspaceId','opId','tagManage'])
       or operation is null
       or jsonb_typeof(command->'head') is distinct from 'string'
       or coalesce(command->>'head', '') !~ '^(0|[1-9][0-9]{0,17})$'
       or not coalesce(case action
          when 'create' then wjb_migration.keys_exact(command, array['action','head','name'])
          when 'rename' then wjb_migration.keys_exact(command, array['action','head','key','name'])
          when 'move' then wjb_migration.keys_exact(command, array['action','head','key','direction'])
          when 'delete' then wjb_migration.keys_exact(command, array['action','head','key'])
       end, false)
       or (action <> 'create' and (jsonb_typeof(command->'key') is distinct from 'string'
           or coalesce(target_key, '') !~ '^[a-f0-9]{64}$'))
       or (action in ('create','rename') and (jsonb_typeof(command->'name') is distinct from 'string'
           or length(btrim(next_name)) not between 1 and 20 or next_name <> btrim(next_name)
           or left(next_name,1) = '#' or next_name ~ '[[:cntrl:]]'))
       or (action = 'move' and coalesce(direction, '') not in ('up','down')) then
        raise exception 'SYNC_INVALID_CHANGE';
    end if;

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
        if receipt.tag_manage_hash is distinct from digest or receipt.device_id <> device then
            raise exception 'SYNC_IDEMPOTENCY_MISMATCH';
        end if;
        return receipt.result || jsonb_build_object('replayed', true);
    end if;
    if space.seq <> (command->>'head')::bigint then return jsonb_build_object('applied', false); end if;

    if action <> 'create' then
        select * into tag from wjb_sync.record x
        where x.workspace_id = ws and x.table_name = 'tag' and x.record_key = target_key and x.value is not null;
        if not found then return jsonb_build_object('applied', false); end if;
    end if;
    if action in ('create','rename') and exists (
        select 1 from wjb_sync.record x
        where x.workspace_id = ws and x.table_name = 'tag' and x.record_key is distinct from target_key
          and lower(x.value->>'name') = lower(next_name)
    ) then return jsonb_build_object('applied', false, 'reason', 'name'); end if;

    case action
      when 'create' then
        tag_id := gen_random_uuid()::text;
        patches := jsonb_build_array(jsonb_build_object(
          'table', 'tag', 'key', wjb_sync.transfer_key('tag', array[tag_id]), 'baseRev', null,
          'value', jsonb_build_object('id', tag_id, 'name', next_name,
            'sort_order', (select coalesce(max((x.value->>'sort_order')::bigint),0) + 1 from wjb_sync.record x
                          where x.workspace_id = ws and x.table_name = 'tag' and x.value is not null),
            'created_at', to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
        ));
      when 'rename' then
        patches := jsonb_build_array(jsonb_build_object(
          'table', 'tag', 'key', tag.record_key, 'baseRev', tag.rev,
          'value', tag.value || jsonb_build_object('name', next_name)
        ));
      when 'delete' then
        select jsonb_agg(jsonb_build_object(
            'table', x.table_name, 'key', x.record_key, 'baseRev', x.rev, 'value', null
        ) order by x.table_name, x.record_key) into patches
        from wjb_sync.record x
        where x.workspace_id = ws and (
          (x.table_name = 'tag' and x.record_key = target_key)
          or (x.table_name = 'category_tag' and x.value->>'tag_id' = tag.value->>'id')
        );
      when 'move' then
        select array_agg(x.record_key order by (x.value->>'sort_order')::bigint,
          (x.value->>'name') collate "C", x.record_key) into ordered
        from wjb_sync.record x where x.workspace_id = ws and x.table_name = 'tag' and x.value is not null;
        position := array_position(ordered, tag.record_key);
        destination := position + case when direction = 'up' then -1 else 1 end;
        if destination not between 1 and cardinality(ordered) then return jsonb_build_object('applied', false); end if;
        temporary := ordered[destination];
        ordered[destination] := target_key;
        ordered[position] := temporary;
        select jsonb_agg(jsonb_build_object(
            'table', 'tag', 'key', x.record_key, 'baseRev', x.rev,
            'value', x.value || jsonb_build_object('sort_order', q.slot)
        ) order by q.slot) into patches
        from unnest(ordered) with ordinality q(key,slot)
        join wjb_sync.record x on x.record_key = q.key and x.workspace_id = ws and x.table_name = 'tag'
        where (x.value->>'sort_order')::bigint is distinct from q.slot;
    end case;

    -- A popular tag can have more than one standard push worth of links. The outer transaction is atomic.
    for patch_batch in
      select (p.position-1)/500 as number, jsonb_agg(p.value order by p.position) as changes
      from jsonb_array_elements(patches) with ordinality p(value,position)
      group by (p.position-1)/500 order by number
    loop
        outcome := public.wjb_v2_workspace_sync(jsonb_set(request, '{params}', jsonb_build_object(
            'workspaceId', ws, 'opId', case when patch_batch.number = 0 then operation else gen_random_uuid() end,
            'changes', patch_batch.changes
        )));
        if outcome->>'applied' is distinct from 'true' then raise exception 'SYNC_TAG_CONFLICT'; end if;
    end loop;
    outcome := jsonb_build_object('applied',true,'head',outcome->>'head');
    update wjb_sync.applied x set tag_manage_hash = digest, result = outcome
    where x.workspace_id = ws and x.op_id = operation;
    return outcome;
end
$tags$;

revoke all on function wjb_sync.manage_tags(jsonb) from public, anon, authenticated, service_role;

do $install$
declare
    baseline text := pg_get_functiondef('public.wjb_v2_workspace_sync(jsonb)'::regprocedure);
    anchor text := $sql$ IF NOT wjb_migration.keys_exact(p,ARRAY['workspaceId','opId','changes'])$sql$;
begin
    if strpos(baseline, anchor) = 0 or strpos(baseline, 'wjb_sync.entry_transfer(p_request)') = 0
       or strpos(baseline, 'wjb_sync.manage_tags(p_request)') > 0 then
        raise exception 'SYNC_TAG_MANAGEMENT_BASELINE_MISMATCH';
    end if;
    execute replace(baseline, anchor,
        ' IF p ? ''tagManage'' THEN RETURN wjb_sync.manage_tags(p_request); END IF;' || chr(10) || anchor);
end
$install$;

commit;
