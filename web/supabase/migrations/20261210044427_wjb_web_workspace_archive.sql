-- Archive markers are kept with each web channel's private account data.
begin;
set local lock_timeout = '5s';
do $archive$
declare
    channel record;
begin
    for channel in select * from (values ('wj_web','wj_web_live'), ('wj_web_preview','wj_web_app')) as runtime(schema_name, runtime_role)
    loop
        execute format('create table %I.workspace_archive (
            account_id uuid not null references auth.users(id) on delete cascade,
            workspace_id uuid not null,
            archived_at timestamptz not null default clock_timestamp(),
            primary key(account_id,workspace_id)
        )',channel.schema_name);
        execute format('alter table %I.workspace_archive enable row level security',channel.schema_name);
        execute format('revoke all on %I.workspace_archive from public,anon,authenticated',channel.schema_name);
        execute format('grant select,insert,delete on %I.workspace_archive to %I',channel.schema_name,channel.runtime_role);
        execute format('create policy runtime_workspace_archive on %I.workspace_archive to %I using (true) with check (true)',
            channel.schema_name,channel.runtime_role);
    end loop;
end
$archive$;
commit;
