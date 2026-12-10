\set ON_ERROR_STOP on
-- Prepare the disposable local wj_web_test database for web/w1.test.mjs.
-- Usage: psql -d wj_web_test -v app_password=<throwaway> -f web/supabase/tests/w1_database.sql
do $$begin
  if current_database() <> 'wj_web_test' then raise exception 'DISPOSABLE_WEB_DB_REQUIRED'; end if;
end$$;

do $$begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end$$;

create schema auth;
create table auth.users (id uuid primary key);
insert into auth.users values
  ('11111111-1111-4111-8111-111111111111'),
  ('33333333-3333-4333-8333-333333333333');

\ir ../migrations/20261127113752_wj_web_sessions.sql
\ir ../migrations/20261128065604_wjb_web_live_role.sql
\ir session_role_isolation.sql
\ir ../migrations/20261210044427_wjb_web_workspace_archive.sql

do $$begin
    assert not has_table_privilege('wj_web_app','wj_web.workspace_archive','SELECT');
    assert not has_table_privilege('wj_web_live','wj_web_preview.workspace_archive','SELECT');
    assert not has_table_privilege('authenticated','wj_web_preview.workspace_archive','SELECT');
end$$;

alter role wj_web_app password :'app_password';
alter role wj_web_live password :'app_password';
