# Vercel 공개 오픈베타 · DEV 온라인 데이터

`work-journey-board.vercel.app`의 Vercel Production은 `web-service-v1-production` 브랜치를 사용합니다. `web-service-v1`은 Preview에서 검토합니다. 공개 사이트는 Open Beta로 표시합니다. 초대 전용 웹 로그인과 온라인 공간은 기존 Supabase DEV 프로젝트를 사용하므로 DEV 데스크탑과 같은 계정·공간에서 동기화합니다.

- Supabase DEV에 `wj_web_live` 역할 마이그레이션을 적용합니다. 역할에는 기존 웹 세션 권한만 상속됩니다. 비밀번호는 관리자 연결에서 설정하고 저장소에 남기지 않습니다.
- Vercel **Production**에 기존 DEV 프로젝트 참조·공개 키·CA 인증서를 등록합니다. `WJB_WEB_ORIGIN`은 `https://work-journey-board.vercel.app`로 설정합니다.
- `WJB_WEB_DATABASE_URL`은 `wj_web_live.<DEV 프로젝트 참조>`의 Transaction pooler URI로 설정합니다. `WJB_WEB_SESSION_KEY`는 Production 전용 32바이트 Base64 키로 설정합니다. 두 값은 **Sensitive**로 등록합니다. Preview에서 시작한 웹 세션은 Production 전환 후 다시 로그인해야 합니다.
- 쓰기 기능을 공개할 때는 Preview와 같은 활성화 플래그를 **Production**에 설정하고, 기존 DEV 마이그레이션과 게이트웨이의 적용 상태를 확인합니다.
- 공개 도메인 자동 배정을 끄고 Production 배포를 먼저 준비합니다. Production 빌드는 실제 설정으로 로그인 화면, 동일 출처 검증, 기존 세션 DB의 읽기 권한을 확인합니다. 통과한 배포를 승격하고 기존 공개 주소를 Production 환경에 연결합니다.

웹 인증번호 발송은 Vercel이 제공하는 클라이언트 IP로 출처별 요청 한도를 적용합니다. 이메일별 제한으로 발송을 생략하면 전체 발송 한도를 차감하지 않습니다. Vercel Firewall 규칙은 앱의 발송 한도와 별도로 적용할 수 있습니다.

[Vercel의 단계적 Production 배포](https://vercel.com/docs/deployments/promoting-a-deployment)

## 자동 승격(2026-12-01)

`web-service-v1-production`에 푸시하면 GitHub Actions [Web production promote](../.github/workflows/web-promote.yml)가 [scripts/web-promote.mjs](../scripts/web-promote.mjs)로 다음을 차례로 확인하고, 모두 통과할 때만 승격합니다. 하나라도 실패하면 승격하지 않고 실패로 끝나며, 그때는 Vercel에서 직접 확인·승격합니다.

1. 같은 커밋의 CI가 성공했는지(`web-service-v1`에서 돈 CI 포함, 진행 중이면 기다림)
2. 그 커밋의 Vercel Production 빌드가 READY인지(빌드 ERROR·CANCELED면 중단)
3. 승격 전, 그 배포 주소에서 `/healthz`의 `app`·`status`·`revision`(= 커밋)과 `/login` 화면
4. 공개 주소가 이미 그 커밋이면 승격 없이 끝
5. 승격(Vercel API `POST /v10/projects/{project}/promote/{deployment}`)
6. 승격 후 `https://work-journey-board.vercel.app/healthz`의 `revision`이 커밋과 같은지

설정(값은 저장소·로그에 남기지 않음):

| 종류 | 이름 | 값 |
| --- | --- | --- |
| Repository secret | `VERCEL_TOKEN` | Vercel 계정 Settings → Tokens에서 만든 토큰(범위 = 이 프로젝트의 팀, 만료일 지정 권장) |
| Repository secret | `VERCEL_AUTOMATION_BYPASS_SECRET` | Vercel 프로젝트 Settings → Deployment Protection → Protection Bypass for Automation 값. 승격 전 확인이 보호된 배포 주소를 읽을 때 씀 |
| Repository variable | `VERCEL_TEAM` | Vercel 팀 slug(대시보드 주소의 팀 이름) 또는 `team_…` ID |
| Repository variable | `VERCEL_PROJECT` | 프로젝트 이름 또는 ID(없으면 `work-journey-board`) |

되돌리기는 지금처럼 Vercel Deployments에서 이전 배포를 다시 승격(Instant Rollback)합니다. 수동 실행(workflow_dispatch)은 그 브랜치의 최신 커밋으로 같은 확인을 다시 합니다.
