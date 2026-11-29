# Work Journey Board 웹 · DEV

웹은 로그인한 DEV 계정의 온라인 워크스페이스 목록을 표시합니다. Vercel은 웹 화면과 API를 실행하고, 기존 Supabase DEV는 초대 전용 이메일 인증, 온라인 공간과 웹 세션을 제공합니다. W2에서 공간을 선택하면 오늘·주간·칸반·검색·요약을 열고 기록 본문을 편집할 수 있습니다. [상세 설계](../docs/web-service-v1-spec.md)

## W2 온라인 일지

웹은 기존 게이트웨이의 `header`, 페이지 단위 `records`, `sync/pull`을 순서대로 호출해 최초 게시본과 이후 변경을 합칩니다. 페이지 응답에는 화면에 필요한 필드만 담고 데이터는 현재 탭 메모리에서 관리합니다. 돌아오기와 새로고침에서 서버 변경을 다시 확인합니다.

본문 저장은 기존 `sync/push`에 원래 레코드의 revision과 작업 ID를 보냅니다. 입력한 본문과 수정 시각만 바꾸며, 다른 기기가 먼저 저장하면 충돌을 표시합니다. 주간 요약은 Markdown으로 다운로드할 수 있습니다.

주간 보드는 넓은 화면에서 업무×요일 격자를 보여 줍니다. 펼친 폴드와 태블릿에서는 요일을 고르면 업무별 기록과 선택한 기록의 상세가 나란히 표시됩니다. 휴대폰에서는 기록을 누르면 편집 화면이 열립니다. 업무 색상과 4px 직선 띠는 데스크탑 주간 보드와 같은 기준을 사용합니다. [화면 설계](../docs/web-service-v1-spec.md#4-화면-폭과-터치-설계)

칸반에서 카드의 **이동할 섹션**을 고르고 **이동**을 누릅니다. DONE으로 이동하면 미완료 세부 항목도 같은 시각에 완료됩니다. DONE에서 다시 열면 같은 시각에 함께 완료했던 세부 항목도 다시 열립니다. 상태와 이력은 기존 데스크탑 동기화 경로로 공유됩니다.

데일리 보드는 요일별 기록을 업무 카드와 데일리 메모로 표시합니다. 칸반은 넓은 화면에 여러 섹션을 표시하고 휴대폰에서는 섹션을 골라 봅니다. 검색은 본문에서 검색어를 강조하고, 넓은 화면에서는 결과와 선택한 기록을 나란히 보여 줍니다. 주간 요약은 저장된 수정본이나 AI 요약을 표시하며, 저장본이 없는 주는 업무별로 기록을 모아 보여 줍니다. Markdown 다운로드는 선택한 주의 내용을 담습니다.

### 반응형 공통 화면

작은 화면의 하단 메뉴는 **오늘 · 주간 · 칸반 · 더 보기**로 구성합니다. 상단에서 로그인 계정의 온라인 공간을 전환하고, 현재 날짜를 유지한 채 화면을 이동할 수 있습니다. 본문 폭에 따라 기록 상세를 전체 화면이나 목록 옆에서 열며, 넓은 주간 격자에서는 옆에 겹쳐 표시합니다. 화면 폭이 바뀌어도 편집 내용을 유지하고, 닫기나 브라우저 뒤로 가기로 원래 기록을 다시 선택합니다.

칸반 카드에서는 상세의 **이동할 섹션**을 사용합니다. 작은 화면과 펼친 폴드에서 한 섹션을 선택하고, 넓은 화면에서는 열을 나란히 비교합니다. 기존 서버로 본문 저장·상태 이동을 처리합니다. [반응형 구현 계획](../docs/web-service-v1-responsive-implementation.md)

칸반에서는 같은 섹션의 카드 손잡이를 드래그하거나 손잡이에 초점을 두고 위·아래 화살표를 눌러 순서를 바꿀 수 있습니다. 필터로 숨긴 카드의 자리는 유지되며 **기본 정렬**로 되돌릴 수 있습니다. 사용자 섹션의 **기간 설정**은 상단 기간 따르기, 전체 기간, 최근 주차 범위 또는 직접 지정한 날짜를 지원합니다. TODO·DONE은 상단 기간을 따릅니다. 순서와 기간 설정은 이 브라우저에 계정·온라인 공간별로 저장됩니다.

## 로컬 빌드

저장소 루트에서 Node.js 24로 실행합니다.

```sh
npm ci
npm ci --prefix web
npm run build --prefix web
```

웹 빌드는 `web/.vercel/output`에 서비스 산출물을 만듭니다. 웹 서버 코드, PostgreSQL 드라이버, 공통 디자인 자산, 내보내기 워커를 패키징합니다. 로컬 서버는 아래 환경변수를 준비한 뒤 `npm start --prefix web`으로 실행합니다.

## W3 주간 메모와 자료 읽기

**검색**에서는 현재 공간의 기록을 본문·업무·태그로 찾고 업무와 기간으로 거릅니다. 기록 상세에서 원래 날짜를 열 수 있습니다. 검색과 **Cabi.NET**의 상세는 휴대폰에서 전체 화면으로 열리고, 폭이 충분하면 목록 옆에 표시됩니다. 같은 화면에서 상세를 닫거나 뒤로 가면 검색 조건과 목록 위치를 유지합니다. Cabi.NET에는 제목·본문 검색과 업무·자료 유형 필터를 제공합니다.

주간 보드·주간 요약·주간 메모 사이에서 선택한 주가 유지됩니다. **주간 메모**는 텍스트와 링크 카드를 표시하고, 주간 문서가 만들어지기 전의 기록은 데일리 메모에서 읽습니다.

웹은 로그인한 공간에서 각 화면에 필요한 자료만 받아 표시합니다. 폴더는 이름과 데스크탑에서 여는 안내를 표시하고 링크 열기는 HTTP(S) 주소에 제공됩니다. 데스크탑 전용 메모 객체는 메모 안에서 확인 안내를 표시합니다.

주간 메모의 첨부 이미지는 기존 비공개 게이트웨이에서 최대 10 MiB까지 읽습니다. 웹은 계정·공간을 확인하고 동일 출처에서 이미지를 전송합니다. 이미지 전송이 실패하면 설명을 유지하고 해당 카드에서 다시 불러올 수 있습니다. 원본 저장소 주소와 접근 토큰은 서버에서만 사용합니다. Vercel Preview에서 실제 이미지 읽기와 크기 경계를 검증한 뒤 공개 배포합니다.

## 기록 시작 시각과 마감일

**기록 편집**에서 시작 시각과 마감일을 설정하거나 지울 수 있습니다. 시작 시각은 15분 단위이며 마감일을 새로 정하면 데스크탑과 같이 중요 표시가 켜집니다. 마감일을 지운 뒤에도 중요 표시를 유지합니다. 본문·시각·마감일 가운데 변경한 값만 기존 동기화 계약으로 저장하고, 다른 기기의 수정과 충돌하면 입력한 값을 편집기에 유지합니다. [시작 시각·마감일 기능 범위](../docs/web-service-v1-feature-scope.md#주간-보드입력)

## 업무일지 내보내기

**오늘**, **주간**, **주간 요약**, **더 보기**에서 **내보내기**를 엽니다. 열었던 주를 기준으로 한 주, 최근 4주, 지정 기간, 전체 기간을 선택할 수 있습니다. 지정 날짜는 해당 주의 월요일과 일요일까지 포함하며, 한 번에 최대 530주까지 다운로드할 수 있습니다.

Excel에서는 주간보고·원장·주간 요약 시트를, Markdown에서는 업무 기록·주간 요약·주간 메모 글을 선택합니다. 전체 업무를 내보낼 때 주간 요약은 수정본, AI본, 자동 집계 순으로 선택합니다. 일부 업무를 고르면 해당 업무의 기록으로 요약을 다시 집계합니다. 파일명에 공간명이 포함되고 브라우저 다운로드로 저장됩니다.

같은 온라인 기록을 읽어 브라우저에서 파일을 만들며 생성 중 취소할 수 있습니다. Excel과 Markdown의 생성 로직은 데스크탑과 공유합니다. 서버는 내보내기용 읽기 응답에 메모 텍스트와 보고서 필드만 제공하며, 이미지 파일과 메모 캔버스는 내보내기 범위에서 제외합니다. 번들러와 파일 생성 라이브러리는 설치·빌드 시 사용하며 내보내기 중 외부 서비스에 연결하지 않습니다. [내보내기 기능 범위](../docs/web-service-v1-feature-scope.md#엑셀-내보내기)

## 주간 요약 편집과 비교

**주간 요약**에서 최종본과 자동 집계를 전환할 수 있습니다. 자동 집계는 업무 기록, 휴가, 메모 글을 데스크탑과 같은 규칙으로 묶습니다. **메모 포함**을 누르면 현재 웹 화면의 집계에 적용됩니다. 열린 본문을 복사하거나 Markdown으로 다운로드할 수 있습니다.

**수정본 만들기**는 현재 자동 집계에서 시작합니다. 입력을 멈추면 자동으로 저장하며 **저장**으로 바로 마칠 수 있습니다. 기록이 달라지면 자동 집계와 저장된 수정본을 비교하고, **기록 변경 확인**으로 기준을 갱신합니다. 수정본을 삭제하면 같은 주 화면에서 되돌릴 수 있습니다.

수정본은 기존 온라인 동기화 API가 관리하는 같은 주의 기록입니다. 기존 AI본을 유지하며 다른 기기의 편집이 먼저 저장되면 현재 입력을 보존하고 서버 요약을 보여줍니다. [주간 요약 기능 범위](../docs/web-service-v1-feature-scope.md#주간-요약)

## Supabase DEV 준비

기존 Supabase DEV에는 마이그레이션 `20261127113752`가 적용되었습니다. 같은 프로젝트를 사용하면 마이그레이션 이력을 확인하고 전용 역할의 접속 정보 설정부터 진행합니다.

1. 기존 데스크탑 DEV와 같은 프로젝트에서 백업과 적용 대상을 확인합니다. DB 소유자 권한으로 [W1 마이그레이션](supabase/migrations/20261127113752_wj_web_sessions.sql)을 적용합니다. `wj_web` 비공개 스키마와 제한된 로그인 역할 `wj_web_app`이 생성됩니다.
2. DEV DB 관리 연결에서 `psql`의 `\password wj_web_app`로 새 비밀번호를 설정합니다. Supabase Dashboard **Connect → Transaction pooler**의 호스트와 포트 `6543`을 사용하고, 사용자 이름은 `wj_web_app.<DEV 프로젝트 참조값>`으로 구성합니다. Database Settings의 SSL Configuration에서 해당 프로젝트의 CA 인증서를 내려받습니다.
3. 역할로 접속해 `wj_web` 접근을 확인합니다. `anon`과 `authenticated`의 스키마 접근 및 웹 역할의 온라인 원장 직접 접근은 차단되어야 합니다. `cron.job`에서 `wj-web-expiration`이 등록됐는지 확인합니다.

| 환경변수 | 설정 값 |
| --- | --- |
| `WJB_SUPABASE_DEV_PROJECT_REF` | 기존 데스크탑 DEV와 동일한 Supabase 프로젝트 참조 |
| `WJB_SUPABASE_DEV_PUBLISHABLE_KEY` | 같은 DEV 프로젝트의 `sb_publishable_` 키 |
| `WJB_WEB_ORIGIN` | 끝 슬래시를 뺀 정확한 웹 출처. 로컬 예시는 `http://127.0.0.1:8080` |
| `WJB_WEB_PUBLIC_ORIGIN` | 공개 도메인을 같은 웹 브랜치에 연결할 때 추가하는 정확한 HTTPS 출처 |
| `WJB_WEB_DATABASE_URL` | 전용 역할의 Transaction pooler URI. 비밀번호는 URL 인코딩하며 URI 쿼리 문자열 없이 저장 |
| `WJB_WEB_DB_CA` | DEV Supabase에서 내려받은 CA 인증서의 PEM 전체 텍스트. 로컬 평문 테스트에서만 생략 |
| `WJB_WEB_SESSION_KEY` | Base64 32바이트 세션 키. `openssl rand -base64 32`로 생성하고 배포 간에 유지 |

DB 접속 URI와 세션 키는 Vercel Preview의 **Sensitive** 환경변수로 등록합니다. 키를 변경하면 웹에서 다시 로그인합니다. 인증과 공간 권한 조회에는 기존 사용자 세션과 게이트웨이를 사용합니다. [Supabase DB 연결](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Supabase Cron](https://supabase.com/docs/guides/cron)

## Vercel Preview

1. Vercel 프로젝트에서 **Root Directory**를 `web`, **Framework Preset**을 **Other**, **Node.js Version**을 **24.x**로 지정합니다. **Include source files outside of the Root Directory in the Build Step**을 활성화해 저장소의 로고와 DEV 대상 정의를 웹 빌드에 전달합니다.
2. W1 프로젝트의 Git 빌드 범위를 `web-service-v1` Preview로 제한합니다. **Deployment Protection**에서 Preview에 Vercel Authentication을 적용하고, **System Environment Variables**를 활성화합니다. 위 환경변수는 `web-service-v1` Preview에 연결합니다. 브라우저는 `WJB_WEB_ORIGIN`에 등록한 주소로 접속합니다.
3. `web-service-v1`의 Preview를 배포합니다. Deployments의 Source 커밋과 `/healthz`의 `revision`을 대조하고, `app`이 `work-journey-board-web`인지 확인합니다.
4. Vercel 접근 인증을 통과한 뒤 제품 로그아웃 상태에서 `/`, `/spaces`, `/app/…`가 `/login`으로 이동하는지 확인합니다. `/api/spaces`는 `401`을 반환해야 합니다. 약관과 개인정보 처리방침은 제품 로그인 전에도 열립니다.
5. 등록된 DEV 테스트 계정 두 개로 실제 메일을 받아 서로 다른 브라우저 프로필에서 로그인합니다. 자기 온라인 공간만 표시되는지, 공간 0개일 때 빈 목록이 나오는지, 웹의 두 탭에서 로그아웃이 반영되고 데스크탑 DEV의 세션이 유지되는지 확인합니다. 미등록 이메일 요청은 일반 안내를 표시하고 Supabase 계정이 생성되지 않아야 합니다. W2 확인에서는 DEV 가상 공간을 선택한 뒤 웹에서 바꾼 본문을 데스크탑에서 다시 읽고, 먼저 바뀐 레코드를 웹에서 저장할 때 충돌이 표시되는지 확인합니다.

[모노레포 설정](https://vercel.com/docs/monorepos) · [Build Output API](https://vercel.com/docs/build-output-api) · [Preview 보호](https://vercel.com/docs/deployment-protection)

공개 도메인 `work-journey-board.vercel.app`은 `web-service-v1-production` 브랜치의 검증된 Production 배포에 연결됩니다. 공개 사이트와 보호된 `web-service-v1` Preview는 기존 초대 전용 Supabase DEV 계정을 사용합니다. [Production 배포와 승격](production.md)

### W2 칸반 이동 배포 순서

1. 기존 [동기화 SQL 022](../poc/v2-migration/postgres/022-workspace-sync-retention.sql)가 반영된 Supabase DEV에 DB 소유자로 [칸반 이동 마이그레이션](supabase/migrations/20261127230850_wjb_web_kanban_move.sql)을 적용합니다.
2. [게이트웨이 배포 스크립트](../poc/v2-gateway/edge/deploy.mjs)로 같은 DEV 프로젝트의 `wjb-gateway`를 갱신한 뒤, 상태 이동이 포함된 Vercel Preview를 배포합니다.
3. 등록된 DEV 계정의 가상 공간에서 사용자 섹션 → DONE → TODO로 옮깁니다. 데스크탑과 웹 양쪽에서 상태, 완료 시각, 세부 항목, 상태 이력을 확인합니다. 데스크탑에서 먼저 수정한 카드를 웹에서 옮기면 충돌이 표시되어야 합니다.

## 로컬 통합 테스트

로컬 폐기용 `wj_web_test` DB에 `anon`, `authenticated` 역할과 최소 `auth.users(id uuid primary key)`를 만듭니다. 테스트 계정 UUID `11111111-1111-4111-8111-111111111111`, `33333333-3333-4333-8333-333333333333`를 등록하고 마이그레이션을 적용합니다. 테스트 비밀번호를 설정한 `wj_web_app` 접속 URI를 `WJB_WEB_TEST_DATABASE_URL`로 제공한 뒤 아래 명령을 실행합니다. 인증과 게이트웨이는 가상 이메일·데이터로 시험합니다.

```sh
npm run build --prefix web
node --test web/w1.test.mjs
WJB_TEST_CHROMIUM=/usr/bin/chromium node --test web/w1.test.mjs
node --test poc/v2-migration/sync-rpc.test.mjs
```

DB에서의 이동 처리는 새 PostgreSQL 인스턴스에 폐기용 `wj_kanban_test` DB를 만든 뒤 `psql -d wj_kanban_test -f web/supabase/tests/kanban_move.sql`로 검증합니다. 테스트는 동기화 SQL 022와 칸반 이동 마이그레이션을 적용합니다.
