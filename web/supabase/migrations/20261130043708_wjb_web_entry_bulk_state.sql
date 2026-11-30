-- Complete or reopen an explicit selection from one board cell under the existing sync transaction.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table wjb_sync.applied add column entry_bulk_state_hash text;

create function wjb_sync.entry_bulk_state(request jsonb) returns jsonb
language plpgsql
set search_path = pg_catalog
as $bulk$
declare
    params jsonb := request->'params';
    command jsonb := params->'entryBulkState';
    ws uuid := (params->>'workspaceId')::uuid;
    actor uuid := (request->>'userId')::uuid;
    device uuid := (request->>'deviceId')::uuid;
    operation uuid := (params->>'opId')::uuid;
    action text := command->>'action';
    reopening boolean := action = 'reopen';
    digest text;
    space wjb_sync.space;
    receipt wjb_sync.applied;
    source_day text;
    source_category text;
    input_count integer;
    matching_count integer;
    patched_count integer;
    written_at text;
    patches jsonb;
    batch record;
    outcome jsonb;
begin
    if not wjb_migration.keys_exact(params,array['workspaceId','opId','entryBulkState'])
       or not wjb_migration.keys_exact(command,array['action','head','keys'])
       or operation is null or coalesce(action,'') not in ('complete','reopen')
       or jsonb_typeof(command->'head') is distinct from 'string'
       or coalesce(command->>'head','') !~ '^(0|[1-9][0-9]{0,17})$'
       or jsonb_typeof(command->'keys') is distinct from 'array'
    then raise exception 'SYNC_INVALID_CHANGE'; end if;
    input_count := jsonb_array_length(command->'keys');
    if input_count not between 1 and 500 or exists (
        select 1 from jsonb_array_elements(command->'keys') k
        where jsonb_typeof(k) is distinct from 'string' or k#>>'{}' !~ '^[a-f0-9]{64}$'
    ) or input_count <> (select count(distinct k) from jsonb_array_elements_text(command->'keys') k)
    then raise exception 'SYNC_INVALID_CHANGE'; end if;

    perform wjb_sync.ensure_space(ws,actor);
    perform 1 from wjb_gateway.workspace x where x.id=ws and x.owner_id=actor for update;
    select * into space from wjb_sync.space x where x.workspace_id=ws and x.owner_id=actor for update;
    if not found then raise exception 'SYNC_NOT_FOUND'; end if;
    if not exists (select 1 from wjb_migration.workspace_header x
        where x.job_id=space.job_id and x.value->>'sourceSchema'='20')
    then raise exception 'SYNC_INVALID_CHANGE'; end if;

    digest := encode(sha256(convert_to(params::text,'UTF8')),'hex');
    select * into receipt from wjb_sync.applied x where x.workspace_id=ws and x.op_id=operation;
    if found then
        if receipt.entry_bulk_state_hash is distinct from digest or receipt.device_id<>device
        then raise exception 'SYNC_IDEMPOTENCY_MISMATCH'; end if;
        return receipt.result || jsonb_build_object('replayed',true);
    end if;
    if space.seq<>(command->>'head')::bigint then return jsonb_build_object('applied',false); end if;

    select x.value->>'date',x.value->>'category_id' into source_day,source_category
    from wjb_sync.record x where x.workspace_id=ws and x.table_name='entry_item'
      and x.record_key=command->'keys'->>0 and x.value is not null;
    if not found then return jsonb_build_object('applied',false); end if;
    if exists (select 1 from wjb_sync.record x
        where x.workspace_id=ws and x.table_name='entry_item' and x.value->>'date'=source_day
          and x.value->>'category_id'=source_category
        group by (x.value->>'seq')::bigint having count(*)>1
    ) then return jsonb_build_object('applied',false,'reason','position'); end if;

    written_at := to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    with cell as materialized (
        select x.record_key,x.rev,x.value,(x.value->>'depth')::integer as depth,
               (coalesce(x.value->>'flagged','0')='0' and x.value->>'flag_done_at' is not null) as done,
               max(case when x.value->>'depth'='0' then (x.value->>'seq')::bigint end)
                 over (order by (x.value->>'seq')::bigint) as parent_slot,
               (x.value->>'seq')::bigint as slot
        from wjb_sync.record x where x.workspace_id=ws and x.table_name='entry_item'
          and x.value->>'date'=source_day and x.value->>'category_id'=source_category
    ), selected as materialized (
        select * from cell c where command->'keys' ? c.record_key and c.done=reopening and c.depth in (0,1)
    ), affected as materialized (
        select c.*,
               (c.depth=0 or command->'keys' ? c.record_key) as explicit_item,
               case when reopening then 'done' else coalesce(c.value->>'kanban_section_id','todo') end as old_section,
               -1-('x'||substr(encode(sha256(convert_to(operation::text||':'||c.record_key,'UTF8')),'hex'),1,13))::bit(52)::bigint as history_id
        from cell c where c.done=reopening and (
            exists(select 1 from selected s where s.record_key=c.record_key)
            or (c.depth=1 and exists(select 1 from selected s where s.depth=0 and s.slot=c.parent_slot
                and (not reopening or s.value->>'flag_done_at'=c.value->>'flag_done_at')))
        )
    ), changes as (
        select 'entry_item'::text as table_name,a.record_key,a.rev,
            a.value || jsonb_build_object('updated_at',written_at,'flag_done_at',case when not reopening then written_at end,
                'flagged',case when reopening then coalesce((a.value->>'completion_was_flagged')::integer,1) else 0 end)
                || case when reopening then '{}'::jsonb else jsonb_build_object('completion_was_flagged',coalesce((a.value->>'flagged')::integer,0)) end
                || case when a.explicit_item then '{"kanban_section_id":null}'::jsonb else '{}'::jsonb end as value
        from affected a
        union all
        select 'item_status_log',encode(sha256(convert_to('["item_status_log",['||a.history_id::text||']]', 'UTF8')),'hex'),
               null::bigint,jsonb_build_object(
                  'id',a.history_id,'item_id',a.value->>'id','from_key',a.old_section,
                  'from_name',case a.old_section when 'todo' then 'TODO' when 'done' then 'DONE'
                              else coalesce((select s.value->>'name' from wjb_sync.record s where s.workspace_id=ws
                                    and s.table_name='kanban_section' and s.value->>'id'=a.old_section limit 1),'(지운 섹션)') end,
                  'to_key',case when reopening then 'todo' else 'done' end,'to_name',case when reopening then 'TODO' else 'DONE' end,
                  'changed_at',written_at,'source','board','batch_id',null)
        from affected a where a.depth=0
    )
    select (select count(*) from selected),(select count(*) from affected),
           jsonb_agg(jsonb_build_object('table',c.table_name,'key',c.record_key,'baseRev',c.rev,'value',c.value)
             order by c.table_name,c.record_key)
    into matching_count,patched_count,patches from changes c;
    if matching_count<>input_count or patches is null then return jsonb_build_object('applied',false); end if;

    for batch in
      with sized as (
        select p.value,p.pos,octet_length(p.value::text)+16 as bytes
        from jsonb_array_elements(patches) with ordinality p(value,pos)
      ), running as (
        select *,sum(bytes) over (order by pos)-bytes as start_byte from sized
      )
      select jsonb_agg(value order by pos) as changes,min(pos) as first_position
      from running group by (pos-1)/500,start_byte/750000 order by first_position
    loop
        outcome := public.wjb_v2_workspace_sync(jsonb_set(request,'{params}',jsonb_build_object(
            'workspaceId',ws,'opId',case when batch.first_position=1 then operation else gen_random_uuid() end,'changes',batch.changes
        )));
        if outcome->>'applied' is distinct from 'true' then raise exception 'SYNC_ENTRY_BULK_STATE_CONFLICT'; end if;
    end loop;
    outcome := jsonb_build_object('applied',true,'head',outcome->>'head','count',patched_count);
    update wjb_sync.applied x set entry_bulk_state_hash=digest,result=outcome where x.workspace_id=ws and x.op_id=operation;
    return outcome;
end
$bulk$;

revoke all on function wjb_sync.entry_bulk_state(jsonb) from public,anon,authenticated,service_role;

do $install$
declare
    baseline text := pg_get_functiondef('public.wjb_v2_workspace_sync(jsonb)'::regprocedure);
    anchor text := $sql$ IF NOT wjb_migration.keys_exact(p,ARRAY['workspaceId','opId','changes'])$sql$;
begin
    if strpos(baseline,anchor)=0 or strpos(baseline,'wjb_sync.entry_structure(p_request)')=0
       or strpos(baseline,'wjb_sync.entry_bulk_state(p_request)')>0
    then raise exception 'SYNC_ENTRY_BULK_STATE_BASELINE_MISMATCH'; end if;
    execute replace(baseline,anchor,
        ' IF p ? ''entryBulkState'' THEN RETURN wjb_sync.entry_bulk_state(p_request); END IF;' || chr(10) || anchor);
end
$install$;

commit;
