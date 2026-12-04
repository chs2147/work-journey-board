\set ON_ERROR_STOP on
-- Included by w1_database.sql after it prepares the disposable schema and roles.
\set test_account '55555555-5555-4555-8555-555555555555'
insert into auth.users (id) values (:'test_account');
insert into wj_web.session (id, account_id, payload, expires_at)
values ('legacy-live', :'test_account', 'fixture', now() + interval '1 hour');

\ir ../migrations/20261204054504_wj_web_preview_sessions.sql

set role wj_web_live;
do $$begin
    assert exists (select 1 from wj_web.session where id = 'legacy-live');
    assert not has_schema_privilege(current_user, 'wj_web_preview', 'USAGE');
end$$;
reset role;

-- An old Preview can continue to use its original schema until cutover.
set role wj_web_app;
do $$begin
    assert exists (select 1 from wj_web.session where id = 'legacy-live');
    assert not exists (select 1 from wj_web_preview.session);
end$$;
reset role;

\ir ../migrations/20261204054506_wj_web_session_role_isolation.sql

do $$declare
    runtime record;
    table_name text;
    privilege text;
begin
    assert not pg_has_role('wj_web_live', 'wj_web_app', 'MEMBER');
    for runtime in select * from (values
        ('wj_web_app', 'wj_web'), ('wj_web_live', 'wj_web_preview'),
        ('anon', 'wj_web'), ('anon', 'wj_web_preview'),
        ('authenticated', 'wj_web'), ('authenticated', 'wj_web_preview')
    ) as denied(role_name, schema_name) loop
        assert not has_schema_privilege(runtime.role_name, runtime.schema_name, 'USAGE');
        foreach table_name in array array['session', 'otp_challenge', 'auth_rate_limit', 'consent'] loop
            foreach privilege in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
                assert not has_table_privilege(runtime.role_name, runtime.schema_name || '.' || table_name, privilege);
            end loop;
        end loop;
        assert not has_function_privilege(runtime.role_name, 'wj_web.purge_expired()', 'EXECUTE');
    end loop;
end$$;

set role wj_web_live;
do $$begin
    assert exists (select 1 from wj_web.session where id = 'legacy-live');
end$$;
insert into wj_web.consent (account_id, terms_version) values (:'test_account', 'fixture');
reset role;

set role wj_web_app;
insert into wj_web_preview.session (id, account_id, payload, expires_at)
values ('new-preview', :'test_account', 'fixture', now() + interval '1 hour');
insert into wj_web_preview.consent (account_id, terms_version) values (:'test_account', 'fixture');
reset role;

insert into wj_web.otp_challenge (id, payload, expires_at)
values ('expired', 'fixture', now() - interval '1 minute');
insert into wj_web_preview.otp_challenge (id, payload, expires_at)
values ('expired', 'fixture', now() - interval '1 minute');
select wj_web.purge_expired();
do $$begin
    assert not exists (select 1 from wj_web.otp_challenge where id = 'expired');
    assert not exists (select 1 from wj_web_preview.otp_challenge where id = 'expired');
    assert exists (select 1 from wj_web.session where id = 'legacy-live');
    assert exists (select 1 from wj_web_preview.session where id = 'new-preview');
end$$;

delete from auth.users where id = :'test_account';
do $$begin
    assert not exists (select 1 from wj_web.session where id = 'legacy-live');
    assert not exists (select 1 from wj_web_preview.session where id = 'new-preview');
    assert not exists (select 1 from wj_web.consent where terms_version = 'fixture');
    assert not exists (select 1 from wj_web_preview.consent where terms_version = 'fixture');
end$$;
