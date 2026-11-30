-- Use the existing board status transaction for Kanban selections across dates.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

create or replace function wjb_sync.entry_bulk_state(request jsonb) returns jsonb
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
    kanban boolean := coalesce(command->>'scope'='kanban',false);
    input_count integer;
    matching_count integer;
    patched_count integer;
    written_at text;
    patches jsonb;
    cell_count integer;
    ambiguous boolean;
    batch record;
    outcome jsonb;
begin
    if not wjb_migration.keys_exact(params,array['workspaceId','opId','entryBulkState'])
       or not (wjb_migration.keys_exact(command,array['action','head','keys'])
            or (kanban and wjb_migration.keys_exact(command,array['action','head','keys','scope'])))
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

    written_at := to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    with requested as materialized (
        select x.record_key,x.value->>'date' as day,x.value->>'category_id' as category
        from jsonb_array_elements_text(command->'keys') k
        join wjb_sync.record x on x.workspace_id=ws and x.table_name='entry_item' and x.record_key=k
        where x.value is not null and (not kanban or x.value->>'depth'='0')
    ), cells as materialized (
        select distinct day,category from requested
    ), cell as materialized (
        select x.record_key,x.rev,x.value,c.day,c.category,(x.value->>'depth')::integer as depth,
               (coalesce(x.value->>'flagged','0')='0' and x.value->>'flag_done_at' is not null) as done,
               max(case when x.value->>'depth'='0' then (x.value->>'seq')::bigint end)
                 over (partition by c.day,c.category order by (x.value->>'seq')::bigint) as parent_slot,
               (x.value->>'seq')::bigint as slot
        from cells c join wjb_sync.record x on x.workspace_id=ws and x.table_name='entry_item'
          and x.value->>'date'=c.day and x.value->>'category_id'=c.category
    ), selected as materialized (
        select c.* from cell c join requested r using(record_key)
        where c.done=reopening and c.depth in (0,1)
    ), affected as materialized (
        select c.*,
               (c.depth=0 or command->'keys' ? c.record_key) as explicit_item,
               case when reopening then 'done' else coalesce(c.value->>'kanban_section_id','todo') end as old_section,
               -1-('x'||substr(encode(sha256(convert_to(operation::text||':'||c.record_key,'UTF8')),'hex'),1,13))::bit(52)::bigint as history_id
        from cell c where c.done=reopening and (
            exists(select 1 from selected s where s.record_key=c.record_key)
            or (c.depth=1 and exists(select 1 from selected s where s.depth=0 and s.slot=c.parent_slot
                and s.day=c.day and s.category=c.category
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
                  'changed_at',written_at,'source',case when kanban then 'bulk' else 'board' end,'batch_id',case when kanban then operation::text end)
        from affected a where a.depth=0
    )
    select (select count(*) from selected),(select count(*) from affected),
           jsonb_agg(jsonb_build_object('table',c.table_name,'key',c.record_key,'baseRev',c.rev,'value',c.value)
             order by c.table_name,c.record_key),
           (select count(*) from cells),
           exists(select 1 from cell group by day,category,slot having count(*)>1)
    into matching_count,patched_count,patches,cell_count,ambiguous from changes c;
    if (not kanban and cell_count<>1) or matching_count<>input_count or patches is null then return jsonb_build_object('applied',false); end if;

    if ambiguous then return jsonb_build_object('applied',false,'reason','position'); end if;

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

alter table wjb_sync.applied add column kanban_manage_hash text;

create function wjb_sync.kanban_manage(request jsonb) returns jsonb
language plpgsql set search_path = pg_catalog
as $manage$
declare
    params jsonb := request->'params';
    command jsonb := params->'kanbanManage';
    ws uuid := (params->>'workspaceId')::uuid;
    actor uuid := (request->>'userId')::uuid;
    device uuid := (request->>'deviceId')::uuid;
    operation uuid := (params->>'opId')::uuid;
    action text := command->>'action';
    section_id text := command->>'section';
    name text := trim(coalesce(command->>'name',''));
    color text := command->>'color';
    icon text := command->>'icon';
    settings_key text := wjb_sync.transfer_key('app_meta',array['settings']);
    category_id text := command->>'category';
    entry_day text := command->>'date';
    entry_text text := trim(coalesce(command->>'text',''));
    expected text[];
    section wjb_sync.record;
    settings_record wjb_sync.record;
    preferences jsonb;
    ui jsonb;
    columns jsonb;
    icons jsonb;
    column_order jsonb;
    custom_sections text[];
    digest text;
    receipt wjb_sync.applied;
    space wjb_sync.space;
    timestamp_text text;
    entry_key text;
    slot bigint;
    patches jsonb := '[]';
    batch record;
    outcome jsonb;
begin
    expected := case action
        when 'section-create' then array['action','head','name','color','icon']
        when 'section-edit' then array['action','head','section','name','color','icon']
        when 'section-icon' then array['action','head','section','icon']
        when 'section-delete' then array['action','head','section']
        when 'section-order' then array['action','head','order']
        when 'card-create' then array['action','head','section','category','date','text'] end;
    if expected is null or not wjb_migration.keys_exact(params,array['workspaceId','opId','kanbanManage'])
       or not wjb_migration.keys_exact(command,expected) or operation is null
       or jsonb_typeof(command->'head') is distinct from 'string'
       or coalesce(command->>'head','') !~ '^(0|[1-9][0-9]{0,17})$'
       or ('section'=any(expected) and (
            jsonb_typeof(command->'section') is distinct from 'string' or length(section_id) not between 1 and 64))
       or ('icon'=any(expected) and command->'icon'<>'null'::jsonb and (
            jsonb_typeof(command->'icon') is distinct from 'string' or not (icon=any(string_to_array(
              'clipboard,pushpin,eyes,pause-button,rocket,check-mark-button,memo,fire,star,bullseye,light-bulb,magnifying-glass-tilted-left,test-tube,hammer-and-wrench,gear,construction,speech-balloon,megaphone,package,chequered-flag,compass,bar-chart,chart-increasing,locked,handshake,inbox-tray,bookmark-tabs,brain,bell,stopwatch,spiral-calendar,alarm-clock,hourglass-not-done,card-index-dividers,file-folder,label', ',')))))
       or ('name'=any(expected) and (jsonb_typeof(command->'name') is distinct from 'string'
            or length(name) not between 1 and 20 or name ~ '[[:cntrl:]]' or lower(name) in ('todo','done')
            or coalesce(color,'') not in ('violet','amber','teal','rose','gray')))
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
        if receipt.kanban_manage_hash is distinct from digest or receipt.device_id<>device
        then raise exception 'SYNC_IDEMPOTENCY_MISMATCH'; end if;
        return receipt.result || jsonb_build_object('replayed',true);
    end if;
    if space.seq<>(command->>'head')::bigint then return jsonb_build_object('applied',false); end if;

    timestamp_text := to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    select * into section from wjb_sync.record x where x.workspace_id=ws and x.table_name='kanban_section'
        and x.value->>'id'=section_id;
    if 'section'=any(expected)
       and not (section.value is not null or (action='section-icon' and section_id in ('todo','done'))
            or (action='card-create' and section_id in ('todo','done')))
    then return jsonb_build_object('applied',false,'reason','section'); end if;

    if action='card-create' then
        if jsonb_typeof(command->'text') is distinct from 'string' or length(entry_text) not between 1 and 2000
            or entry_text ~ '[\r\n]' or coalesce(entry_day,'') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
            or entry_day<'0100-01-01' or to_char(entry_day::date,'YYYY-MM-DD')<>entry_day
            or coalesce(category_id,'')='' or length(category_id)>128
        then raise exception 'SYNC_INVALID_CHANGE'; end if;
        if not exists (select 1 from wjb_sync.record x where x.workspace_id=ws and x.table_name='category'
            and x.value->>'id'=category_id)
        then return jsonb_build_object('applied',false,'reason','category'); end if;

        if exists(select 1 from wjb_sync.record x where x.workspace_id=ws and x.table_name='category_period'
            and x.value->>'category_id'=category_id) and not exists (
            select 1 from wjb_sync.record x where x.workspace_id=ws and x.table_name='category_period'
                and x.value->>'category_id'=category_id
                and (x.value->>'start_date')::date <= date_trunc('week',entry_day::date)::date+6
                and ((x.value->>'end_date')::date is null or
                     (x.value->>'end_date')::date >= date_trunc('week',entry_day::date)::date)
        ) then return jsonb_build_object('applied',false,'reason','category'); end if;

        select coalesce(max((x.value->>'seq')::bigint),0)+1 into slot
        from wjb_sync.record x where x.workspace_id=ws and x.table_name='entry_item'
            and x.value->>'date'=entry_day and x.value->>'category_id'=category_id;
        entry_key := wjb_sync.transfer_key('entry_item',array[operation::text]);
        patches := jsonb_build_array(jsonb_build_object('table','entry_item','key',entry_key,'baseRev',null,
            'value',jsonb_build_object('id',operation,'date',entry_day,'category_id',category_id,
            'seq',slot,'depth',0,'text',entry_text,'flagged',0,
            'flag_done_at',case when section_id='done' then timestamp_text end,'completion_was_flagged',0,
            'recurrence_id',null,'start_time',null,'due_date',null,
            'kanban_section_id',case when section_id not in ('todo','done') then section_id end,
            'import_id',null,'created_at',timestamp_text,'updated_at',timestamp_text)));
    else
        select coalesce(array_agg(x.value->>'id' order by (x.value->>'sort_order')::bigint,x.record_key),
                array[]::text[]) into custom_sections
        from wjb_sync.record x where x.workspace_id=ws and x.table_name='kanban_section' and x.value is not null;

        if action in ('section-create','section-edit') and exists (
            select 1 from wjb_sync.record x where x.workspace_id=ws and x.table_name='kanban_section'
                and lower(trim(x.value->>'name'))=lower(name) and x.value->>'id' is distinct from section_id
        ) then return jsonb_build_object('applied',false,'reason','name'); end if;
        if action='section-create' then
            if cardinality(custom_sections)>=8 then return jsonb_build_object('applied',false,'reason','limit'); end if;
            section_id := operation::text;
            select coalesce(max((x.value->>'sort_order')::bigint),0)+1 into slot
            from wjb_sync.record x where x.workspace_id=ws and x.table_name='kanban_section' and x.value is not null;
            patches := jsonb_build_array(jsonb_build_object('table','kanban_section',
                'key',wjb_sync.transfer_key('kanban_section',array[section_id]),'baseRev',null,
                'value',jsonb_build_object('id',section_id,'name',name,'color',color,'sort_order',slot,
                    'created_at',timestamp_text,'updated_at',timestamp_text)));
        elsif action='section-edit' then
            patches := jsonb_build_array(jsonb_build_object('table','kanban_section','key',section.record_key,
                'baseRev',section.rev,'value',section.value || jsonb_build_object(
                    'name',name,'color',color,'updated_at',timestamp_text)));
        elsif action='section-delete' then
            with cards as materialized (
              select x.*, -1-('x'||substr(encode(sha256(convert_to(operation::text||':'||x.record_key,'UTF8')),'hex'),1,13))::bit(52)::bigint as history_id
              from wjb_sync.record x where x.workspace_id=ws and x.table_name='entry_item' and x.value->>'kanban_section_id'=section_id
            ), changes as (
              select 'entry_item' as table_name,c.record_key,c.rev,c.value || '{"kanban_section_id":null}'::jsonb as value
              from cards c
              union all
              select 'item_status_log',encode(sha256(convert_to('["item_status_log",['||c.history_id::text||']]','UTF8')),'hex'),
                 null::bigint,jsonb_build_object('id',c.history_id,'item_id',c.value->>'id','source','section','batch_id',null,
                    'from_key',section_id,'from_name',section.value->>'name','to_key','todo','to_name','TODO','changed_at',timestamp_text)
              from cards c where c.value->>'depth'='0'
                 and (c.value->>'flagged' is distinct from '0' or c.value->>'flag_done_at' is null)
            )
            select coalesce(jsonb_agg(jsonb_build_object('table',c.table_name,'key',c.record_key,'baseRev',c.rev,'value',c.value)
              order by c.table_name,c.record_key),'[]') into patches from changes c;
            patches := patches || jsonb_build_array(jsonb_build_object('table','kanban_section',
                'key',section.record_key,'baseRev',section.rev,'value',null));
        end if;

        -- Match the desktop settings shape and preserve its other UI and workspace preferences.
        select * into settings_record from wjb_sync.record x
            where x.workspace_id=ws and x.table_name='app_meta' and x.record_key=settings_key;
        begin
            preferences := coalesce((settings_record.value->>'value')::jsonb,'{}'::jsonb);
        exception when invalid_text_representation then
            return jsonb_build_object('applied',false,'reason','settings');
        end;
        if jsonb_typeof(preferences)<>'object' then return jsonb_build_object('applied',false,'reason','settings'); end if;
        ui := coalesce(preferences->'ui','{}'::jsonb);
        columns := coalesce(ui->'kanbanColumns','{}'::jsonb);
        icons := coalesce(columns->'icons','{}'::jsonb);
        column_order := coalesce(columns->'order','[]'::jsonb);
        if jsonb_typeof(ui)<>'object' or jsonb_typeof(columns)<>'object'
            or jsonb_typeof(icons)<>'object' or jsonb_typeof(column_order)<>'array'
        then return jsonb_build_object('applied',false,'reason','settings'); end if;
        if action='section-order' then
            if jsonb_typeof(command->'order') is distinct from 'array' then raise exception 'SYNC_INVALID_CHANGE'; end if;
            if jsonb_array_length(command->'order')<>cardinality(custom_sections)+2
                or (select count(distinct k) from jsonb_array_elements_text(command->'order') k)<>cardinality(custom_sections)+2
                or not (command->'order' ?& (custom_sections || array['todo','done']))
            then return jsonb_build_object('applied',false,'reason','section'); end if;
            column_order := command->'order';
        elsif action='section-delete' then
            column_order := column_order - section_id;
            icons := icons - section_id;
        elsif 'icon'=any(expected) then
            icons := case when icon is null then icons - section_id else icons || jsonb_build_object(section_id,icon) end;
        end if;
        preferences := preferences || jsonb_build_object('ui',ui || jsonb_build_object(
           'kanbanColumns',columns || jsonb_build_object('order',column_order,'icons',icons)));
        patches := patches || jsonb_build_array(jsonb_build_object('table','app_meta','key',settings_key,
            'baseRev',settings_record.rev,'value',coalesce(settings_record.value,'{}') ||
                jsonb_build_object('key','settings','value',preferences::text)));
    end if;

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
        if outcome->>'applied' is distinct from 'true' then raise exception 'SYNC_KANBAN_MANAGE_CONFLICT'; end if;
    end loop;
    outcome := jsonb_build_object('applied',true,'head',outcome->>'head','section',section_id,'key',entry_key);
    update wjb_sync.applied x set kanban_manage_hash=digest,result=outcome where x.workspace_id=ws and x.op_id=operation;
    return outcome;
end
$manage$;

revoke all on function wjb_sync.kanban_manage(jsonb) from public,anon,authenticated,service_role;

do $install$
declare
    baseline text := pg_get_functiondef('public.wjb_v2_workspace_sync(jsonb)'::regprocedure);
    anchor text := $sql$ IF NOT wjb_migration.keys_exact(p,ARRAY['workspaceId','opId','changes'])$sql$;
begin
    if strpos(baseline,anchor)=0 or strpos(baseline,'wjb_sync.entry_bulk_state(p_request)')=0
       or strpos(baseline,'wjb_sync.kanban_manage(p_request)')>0
    then raise exception 'SYNC_KANBAN_MANAGE_BASELINE_MISMATCH'; end if;
    execute replace(baseline,anchor,
        ' IF p ? ''kanbanManage'' THEN RETURN wjb_sync.kanban_manage(p_request); END IF;' || chr(10) || anchor);
end
$install$;

commit;
