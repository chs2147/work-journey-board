begin;

set local lock_timeout = '5s';

-- Prepare an empty Preview store while both existing deployments still work.
create schema wj_web_preview;
revoke all on schema wj_web_preview from public, anon, authenticated, wj_web_live;
grant usage on schema wj_web_preview to wj_web_app;

create table wj_web_preview.session (like wj_web.session including all);
create table wj_web_preview.otp_challenge (like wj_web.otp_challenge including all);
create table wj_web_preview.auth_rate_limit (like wj_web.auth_rate_limit including all);
create table wj_web_preview.consent (like wj_web.consent including all);

-- LIKE does not copy foreign keys. Deleting an auth user must clear both stores.
alter table wj_web_preview.session
    add foreign key (account_id) references auth.users (id) on delete cascade;
alter table wj_web_preview.consent
    add foreign key (account_id) references auth.users (id) on delete cascade;

revoke all on all tables in schema wj_web_preview from public, anon, authenticated, wj_web_live;
grant select, insert, update, delete on wj_web_preview.session to wj_web_app;
grant select, insert, delete on wj_web_preview.otp_challenge to wj_web_app;
grant select, insert, update on wj_web_preview.auth_rate_limit to wj_web_app;
grant select, insert on wj_web_preview.consent to wj_web_app;

alter table wj_web_preview.session enable row level security;
alter table wj_web_preview.otp_challenge enable row level security;
alter table wj_web_preview.auth_rate_limit enable row level security;
alter table wj_web_preview.consent enable row level security;
create policy runtime_session on wj_web_preview.session to wj_web_app using (true) with check (true);
create policy runtime_challenge on wj_web_preview.otp_challenge to wj_web_app using (true) with check (true);
create policy runtime_rate_limit on wj_web_preview.auth_rate_limit to wj_web_app using (true) with check (true);
create policy runtime_consent on wj_web_preview.consent to wj_web_app using (true) with check (true);

grant usage on schema wj_web to wj_web_live;
grant select, insert, update, delete on wj_web.session to wj_web_live;
grant select, insert, delete on wj_web.otp_challenge to wj_web_live;
grant select, insert, update on wj_web.auth_rate_limit to wj_web_live;
grant select, insert on wj_web.consent to wj_web_live;
alter policy runtime_session on wj_web.session to wj_web_app, wj_web_live;
alter policy runtime_challenge on wj_web.otp_challenge to wj_web_app, wj_web_live;
alter policy runtime_rate_limit on wj_web.auth_rate_limit to wj_web_app, wj_web_live;
alter policy runtime_consent on wj_web.consent to wj_web_app, wj_web_live;
revoke wj_web_app from wj_web_live;

-- The existing cron job calls this function. The runtime roles cannot run it.
create or replace function wj_web.purge_expired() returns void
language sql
set search_path = pg_catalog
as $body$
    delete from wj_web.session where expires_at <= now();
    delete from wj_web.otp_challenge where expires_at <= now();
    delete from wj_web.auth_rate_limit where expires_at <= now();
    delete from wj_web.consent where accepted_at <= now() - interval '365 days';
    delete from wj_web_preview.session where expires_at <= now();
    delete from wj_web_preview.otp_challenge where expires_at <= now();
    delete from wj_web_preview.auth_rate_limit where expires_at <= now();
    delete from wj_web_preview.consent where accepted_at <= now() - interval '365 days';
$body$;

revoke all on function wj_web.purge_expired() from public, anon, authenticated, wj_web_app, wj_web_live;

commit;
