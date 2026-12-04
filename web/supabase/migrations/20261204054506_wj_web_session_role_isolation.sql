begin;

set local lock_timeout = '5s';

-- Apply after the Preview deployment reads wj_web_preview successfully.
revoke all on all tables in schema wj_web from wj_web_app;
revoke all on schema wj_web from wj_web_app;

alter policy runtime_session on wj_web.session to wj_web_live;
alter policy runtime_challenge on wj_web.otp_challenge to wj_web_live;
alter policy runtime_rate_limit on wj_web.auth_rate_limit to wj_web_live;
alter policy runtime_consent on wj_web.consent to wj_web_live;

commit;
