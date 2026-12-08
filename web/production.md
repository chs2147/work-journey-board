# Vercel 공개 오픈베타 · DEV 온라인 데이터

`work-journey-board.vercel.app`의 Vercel Production은 `web-service-v1-production` 브랜치를 사용합니다. `web-service-v1`은 Preview에서 검토합니다. 공개 사이트는 Open Beta로 표시합니다. 초대 전용 웹 로그인과 온라인 공간은 기존 Supabase DEV 프로젝트를 사용하므로 DEV 데스크탑과 같은 계정·공간에서 동기화합니다.

- Supabase DEV에 `wj_web_live` 역할 마이그레이션을 적용합니다. 세션 분리가 끝나면 이 역할은 `wj_web` 스키마에 직접 부여된 권한으로 접속합니다. 비밀번호는 관리자 연결에서 설정하고 저장소에 남기지 않습니다.
- Vercel **Production**에 기존 DEV 프로젝트 참조·공개 키·CA 인증서를 등록합니다. `WJB_WEB_ORIGIN`은 `https://work-journey-board.vercel.app`로 설정합니다.
- `WJB_WEB_DATABASE_URL`은 `wj_web_live.<DEV 프로젝트 참조>`의 Transaction pooler URI로 설정합니다. `WJB_WEB_SESSION_KEY`는 Production 전용 32바이트 Base64 키로 설정합니다. 두 값은 **Sensitive**로 등록합니다. Preview에서 시작한 웹 세션은 Production 전환 후 다시 로그인해야 합니다.
- 쓰기 기능을 공개할 때는 Preview와 같은 활성화 플래그를 **Production**에 설정하고, 기존 DEV 마이그레이션과 게이트웨이의 적용 상태를 확인합니다.
- 공개 도메인 자동 배정을 끄고 Production 배포를 먼저 준비합니다. Production 빌드는 실제 설정으로 로그인 화면, 동일 출처 검증, 기존 세션 DB의 읽기 권한을 확인합니다. 통과한 배포를 승격하고 기존 공개 주소를 Production 환경에 연결합니다.

웹 인증번호 발송은 Vercel이 제공하는 클라이언트 IP로 출처별 요청 한도를 적용합니다. 이메일별 제한으로 발송을 생략하면 전체 발송 한도를 차감하지 않습니다. Vercel Firewall 규칙은 앱의 발송 한도와 별도로 적용할 수 있습니다.

[Vercel의 단계적 Production 배포](https://vercel.com/docs/deployments/promoting-a-deployment)

## 웹 세션 DB 분리

Preview는 `wj_web_app`으로 `wj_web_preview`를 사용합니다. 공개 웹은 `wj_web_live`로 기존 `wj_web`을 계속 사용합니다. 양쪽의 OTP 챌린지, 발송 한도, 동의 기록도 각 스키마에 저장합니다. 인증 계정과 온라인 공간의 게이트웨이 계약 및 데스크탑 코드는 그대로입니다. 웹 런타임 SQL과 Vercel 빌드 검증만 바뀌므로 사용자 가이드와 코칭 변경은 없습니다.

1. 공개 웹과 Preview가 연결된 Supabase **DEV** 프로젝트에 [Preview 스키마 준비](supabase/migrations/20261204054504_wj_web_preview_sessions.sql)를 적용합니다. 공개 웹 역할에 기존 테이블 권한을 직접 부여하고, 공유 역할 상속을 제거합니다. 기존 Preview에는 전환 기간 동안 기존 스키마 접근 권한을 유지합니다. 기존 정리 작업은 새 스키마의 만료 행도 정리합니다.
2. 새 코드를 Vercel Preview에 배포합니다. Preview 빌드가 미등록 세션 조회에서 `401`을 확인하므로 새 스키마와 DB 역할로 접속할 수 있어야 배포가 완료됩니다. 기존 Preview 세션은 새 스키마로 복사하지 않으므로 Preview에서는 다시 로그인합니다. 공개 웹의 세션과 동의 기록은 기존 테이블에 보존합니다.
3. Preview 배포가 준비되고 로그인 및 공간 조회를 확인하면 [기존 권한 회수](supabase/migrations/20261204054506_wj_web_session_role_isolation.sql)를 적용합니다. `wj_web_app`에 `wj_web` 접근 권한이 없고 `wj_web_live`에 `wj_web_preview` 접근 권한이 없는지 확인합니다. 두 SQL을 일괄 적용하면 전환 전 Preview 로그인이 중단될 수 있습니다.
4. 같은 커밋의 CI가 통과하면 공개 브랜치에 적용합니다. 공개 웹은 계속 기존 테이블을 사용하므로 이전 공개 배포로 되돌릴 수 있습니다. 권한 회수 이후 Preview의 롤백 대상은 새 스키마를 사용하는 배포에서 선택합니다.

## 데스크톱 설치 파일

Vercel Production 빌드는 GitHub Releases에서 `main`의 최신 공개 데스크톱 릴리스를 확인합니다. Windows 설치 파일, macOS 설치 파일, SHA-256 체크섬이 모두 게시되어야 빌드가 완료됩니다. 해당 릴리스의 버전을 빌드에 기록하고 공개 `/download` 페이지에서 같은 버전의 파일을 직접 내려받도록 연결합니다. 설치 파일의 저장 위치는 GitHub Releases입니다. 공개 웹과 데스크톱 Open Beta의 버전이 다를 때는 다운로드 페이지에 실제 데스크톱 설치 파일 버전을 표시합니다. 로컬과 Preview에서는 GitHub의 최신 공식 릴리스 페이지로 연결합니다.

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
