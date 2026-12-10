# 데스크탑·웹 개선 동기화 정책

2026-12-01 확정(D1~D6 추천안 승인) · 2026-11-30 초안 · `web-service-v1` 기준 `3411232` · 데스크탑 `1.55.2 Open Beta` / 일지 v20

Work Journey Board는 데스크탑(Windows·macOS)과 웹, 두 채널로 제공합니다. 두 채널은 같은 온라인 공간과 서버 계약을 공유하고, 일부 도메인 코드를 함께 씁니다. 이 문서는 개선을 설계·구현·배포할 때 두 채널이 함께 정상 운영되도록 지킬 공통 규칙의 정본입니다. 요약은 `CLAUDE.md` 4-9절에 둡니다.

## 1. 현재 구조와 결합 지점

| 영역 | 위치 | 쓰는 채널 |
| --- | --- | --- |
| 도메인 규칙 | `src/domain/` — `week`·`items`·`categories`·`tags`·`kanban`·`important`·`dayMark`·`holidaysKr`·`aggregate`·`search`·`note`·`links`·`knowledgeCard`·`workspace` | **두 채널**(웹 빌드가 직접 묶음) |
| 내보내기 | `src/export/excel`·`journalMarkdown`·`filterWeeks`·`filename` | **두 채널** |
| 디자인·문구 자산 | `theme`·`palette`·`category-colors.json`·`sectionIcons`·`strings`, 글꼴·라이선스 | **두 채널** |
| 동기화·서버 명령 | `poc/v2-sync/hash-core.mjs`, `poc/v2-migration/*-command.mjs`·`sync-rpc.mjs`, `poc/v2-cloud/cloud-environment.mjs`, `src/data/migrations/` | **두 채널 + 서버** |
| 서버 SQL | `poc/v2-migration/postgres/`, `web/supabase/migrations/` | 서버(두 채널이 호출) |
| 데스크탑 화면·플랫폼 | `src/ui/`, `src/platform/`, `src-tauri/` | 데스크탑 |
| 웹 서버·화면 | `web/`(서버 렌더링 + `web/public/*.js`) | 웹 |

- **일지 구조 버전이 가장 강한 결합입니다.** 서버 쓰기 RPC 9개가 `sourceSchema = '20'`인 공간만 받아들이고, 웹도 `header.sourceSchema`를 확인합니다. 데스크탑이 일지 구조를 v21로 올리면 웹 쓰기와 서버 RPC가 함께 바뀌어야 합니다.
- 웹 화면은 데스크탑 React 화면을 재사용하지 않습니다. 같은 동작도 화면 코드는 채널마다 따로 구현합니다.

## 2. 개선 분류

모든 개선은 설계 단계에서 아래 중 하나로 분류합니다. 여럿에 해당하면 더 넓은 쪽으로 분류합니다.

| 분류 | 기준 | 예 |
| --- | --- | --- |
| **공통(C)** | 두 채널에서 같은 결과가 보여야 하는 기능, 또는 1절의 "두 채널" 파일을 바꾸는 변경 | 주간 요약 규칙, 엑셀 양식, 칸반 상태 규칙, 업무 색 팔레트 |
| **서버 계약(S)** | 온라인 레코드 필드·동기화 명령·서버 RPC·SQL·일지 구조 버전을 바꾸는 변경. 한 채널에서만 쓰더라도 S | 새 레코드 필드, 새 쓰기 RPC, 일지 v21 |
| **데스크탑 전용(D)** | `src/ui`·`src/platform`·`src-tauri`만 바뀌고 온라인 데이터 의미가 같은 변경 | 로컬 백업, Cabinet 폴더, 창 배치, 단축키 |
| **웹 전용(W)** | `web/`만 바뀌고 온라인 데이터 의미가 같은 변경 | 터치 조작, 반응형 배치, 웹 세션 |

- D·W라도 **온라인 공간에 저장되는 값을 새로 쓰거나 다르게 해석하면 S**입니다. 한 채널이 모르는 값을 지우거나 덮어쓰지 않아야 합니다(모르는 필드 원래 값 왕복).
- C로 분류하면 다른 채널을 **같은 판에 함께 반영**하는 것이 기본입니다. 함께 못 하면 "후속(판·기한)" 또는 "제외(이유)"를 설계 문서에 적고 [웹 v1 기능 범위](web-service-v1-feature-scope.md) 표를 고칩니다.

## 3. 설계 문서의 필수 결정 항목

새 개선 설계 문서(`improve-vNN-spec.md` 등)의 결정 항목에 아래를 늘 넣습니다(코칭 동반 규칙과 같은 방식).

1. **채널 분류**: C / S / D / W 와 근거
2. **다른 채널 대응**: 동시 반영 / 후속(판·기한) / 제외(이유)
3. **서버 계약 영향**: 없음, 또는 새 필드·RPC·SQL과 직전 판 호환 방법
4. **공유 코드 영향**: 1절 "두 채널" 파일 변경 여부
5. **안내**: 데스크탑 코칭·이용 가이드, 웹 이용 가이드 각각 필요 여부

## 4. 서버 계약 규칙 (S)

- **전진 호환만**: 서버는 **직전에 배포한 데스크탑 판과 직전 웹 배포**를 계속 지원합니다. 필드는 추가만 하고, 이름 변경·삭제·의미 변경은 새 필드 추가 → 두 채널 전환 → 다음 판 이후 정리 순서로 합니다.
- **일지 구조 버전 올림**은 서버 RPC의 `sourceSchema` 허용 범위, 웹의 공간 열기 검사, 데스크탑 "업데이트 필요" 화면을 **같은 판에서 함께** 바꿉니다. 웹이 아직 모르는 구조의 공간은 읽기 전용으로 열거나 안내하고 쓰지 않습니다.
- **배포 순서**: 서버 SQL(개발 → 운영) → 웹 → 데스크탑 설치 파일. 되돌릴 때는 웹만 직전 배포로 돌리고, 이미 적용한 SQL·데이터는 되돌리지 않고 호환 상태로 둡니다.
- 서버 SQL은 기존 마이그레이션 파일을 고치지 않고 새 파일로 추가합니다. 각 SQL에는 `web/supabase/tests/`(또는 `poc/` 쪽) 시험을 함께 둡니다. 로컬 모델 영구 유지 원칙과 이미지 이중 저장 금지(CLAUDE.md 4절 앞부분)는 그대로 지킵니다.

## 5. 공유 코드 규칙 (C)

- 1절 "두 채널" 파일을 바꾸면 **CI `web`(데스크탑)과 `web-service`(웹) 작업이 둘 다 통과**해야 합니다.
- 공유 규칙은 한 곳에만 둡니다. 웹에 같은 규칙을 다시 구현하지 않고 `src/domain`·`src/export`를 가져다 씁니다. 웹에서 새 규칙이 필요하면 먼저 `src/domain`에 순수 함수로 넣고 두 채널이 함께 씁니다(CLAUDE.md 4-4 단일 출처).
- 공유 파일에는 UI·저장소·플랫폼 의존을 넣지 않습니다(웹 빌드가 esbuild로 직접 묶음).

## 5-1. UX/UI 개선은 채널별 디자인 리소스만 (2026-12-01 사용자 지시)

웹 또는 데스크탑의 UX/UI를 개선할 때는 그 채널의 디자인 리소스만 고치고, 다른 채널 화면이 바뀌지 않게 합니다.

| 채널 | 고칠 수 있는 디자인 리소스 |
| --- | --- |
| 웹 | `web/public/web-design.css`(웹 디자인 레이어), `web/public/*.css`·`*.js`, `web/pages.mjs` |
| 데스크탑 | `src/ui/**`(화면 컴포넌트·CSS 모듈), `src/shared/tokens.css`(웹은 고정 사본이라 바뀌지 않음, D7) |
| 공통(두 채널 함께 확인) | 업무 색 `src/shared/category-colors.json`·`palette.ts`, 공간 아이콘 `src/ui/common/workspaceIcons.tsx`·`WorkspaceMark.module.css`, 칸반 섹션 아이콘 `src/shared/sectionIcons.ts`, 글꼴, `src/shared/strings.ts` — 데이터 의미(색·아이콘 키)나 브랜드에 해당하므로 바꾸면 C로 분류 |

- 웹 개선은 `node scripts/channel-report.mjs <기준> --web-only`가 통과해야 합니다(공유·데스크탑·서버 변경 0).
- 데스크탑 개선은 같은 보고에서 웹 전용 변경이 0이어야 하고, 공유 목록(웹 빌드가 만든 `desktop-inputs.json`)에 든 파일을 바꾸면 웹 화면도 확인합니다.
- **D7(2026-12-01 확정 — 고정 사본)**: 웹은 데스크탑 토큰을 고정 사본 `web/public/desktop-tokens.css`로 계승합니다(맨 위 줄에 원본 SHA-256). 데스크탑에서 `tokens.css`를 바꿔도 웹 화면은 그대로이고, `scripts/channel-report.mjs`·`node scripts/web-tokens.mjs status`가 차이를 보고합니다. 데스크탑 변경을 웹에 들이려면 웹 작업(W)으로 `node scripts/web-tokens.mjs pull` → 웹 화면 확인 → 커밋합니다.

## 6. 반영 전 점검표

판올림·배포 전에 분류별로 확인합니다.

| 점검 | C | S | D | W |
| --- | :---: | :---: | :---: | :---: |
| CI `web`(lint·typecheck·단위·e2e) 통과 | ● | ● | ● | ○ |
| CI `web-service`(웹 빌드·SQL·동기화·웹 통합 시험) 통과 | ● | ● | ○ | ● |
| 교차 왕복: 데스크탑 작성 → 웹 표시·수정 → 데스크탑 표시, 반대 방향(가상 공간) | ● | ● | | ● |
| 직전 판 호환: 직전 데스크탑 판으로 같은 공간 열기·쓰기 | | ● | | |
| 일지 전환 무결성 시험(CLAUDE.md 4-7) | ● | ● | ● | |
| 데스크탑 DEV 검증판 실기(CLAUDE.md 4-8) | ● | ● | ● | |
| 웹 Preview 실기(휴대폰·폴드·PC 폭) | ● | ● | | ● |
| 데스크탑 이용 가이드·코칭 / 웹 이용 가이드 | ● | ● | ● | ● |
| Feature List 채널 표시·기능 범위 표 갱신 | ● | ● | ● | ● |

● 필수 · ○ 자동으로 함께 돎(실패하면 막음) · 빈칸 해당 없음

## 7. 버전·릴리스 노트

- 판 번호는 `package.json` `version` 하나를 두 채널이 함께 씁니다. 웹 `/healthz`와 설정 정보에 같은 판이 나옵니다.
- 릴리스 노트(`docs/release-notes/v<버전>.md`)에 **`## 채널`** 절을 둡니다. 항목마다 공통 / 데스크탑 / 웹을 표시하고, 한 채널에서 후속인 항목은 "웹 후속(v…)"처럼 적습니다. **1.56.0부터** CI `release-notes.mjs check`가 이 절이 없으면 막습니다.
- 웹만 바뀐 배포도 패치 판 번호를 올립니다(D2). 데스크탑 설치 파일은 같은 판으로 다시 빌드되지만, 바뀐 것이 없으면 릴리스 노트에 "데스크탑 변경 없음"으로 적습니다.

## 8. 브랜치·환경

- 정본은 하나의 저장소입니다. 웹 정식 공개 전에 `web/`을 `main`에 합칩니다(D1). 그 전까지는 **데스크탑 판이 `main`에 반영될 때마다 `web-service-v1`이 `main`을 병합하고 CI `web-service`를 통과**시킵니다(가능하면 당일).
- 개선 브랜치는 지금처럼 최신 `main`에서 만듭니다(`improve-vNN`·`hotfix-<판>`). 웹 코드가 `main`에 들어간 뒤에는 한 브랜치에서 두 채널을 함께 고칩니다.
- 환경 짝: 데스크탑 DEV 검증판 ↔ 웹 Preview ↔ Supabase 개발 / 데스크탑 정식판 ↔ 웹 운영 ↔ Supabase 운영. 섞어 쓰지 않습니다. 현재 공개 웹(`work-journey-board.vercel.app`)은 Supabase 개발 프로젝트를 쓰는 Open Beta입니다. 웹 정식 공개 때 운영으로 전환합니다(D4).

## 8-1. 반영 워크플로 (2026-12-02)

| 고치는 곳 | 작업 브랜치 | 푸시하면 자동으로 도는 것 | 공개·배포 |
| --- | --- | --- | --- |
| 웹만(`web/`) | `web-service-v1` | CI(`web`·`web-service`), Vercel Preview | CI 통과 → `web-service-v1-production`에 반영 → **Web production promote**(`.github/workflows/web-promote.yml`)가 확인 후 자동 승격([web/production.md](../web/production.md) "자동 승격") |
| 데스크탑만(`src/ui/**` 등) | 최신 `main`에서 `improve-vNN`·`hotfix-<판>` | CI + Build desktop installers(DEV 검증판 산출물) | DEV 검증판 실기 → 판올림과 함께 `main` 병합 → `main` 빌드가 정식 릴리스 `v<버전>` |
| 공통(`src/domain`·`src/export`·`src/shared` 등, 1절 목록) | 데스크탑 작업 브랜치 | CI `web`·`web-service` 둘 다 통과 필수 + 데스크탑 빌드 | `main` 반영 뒤 아래 "main → 웹" 순서로 웹에도 반영 |
| 서버 계약(S) | 해당 작업 브랜치 | CI(SQL·RPC 시험) | 서버 SQL(개발 → 운영) → 웹 → 데스크탑. 서버 적용은 사용자 승인 뒤 별도로(4절) |

**main → 웹 동기화**: 데스크탑 판이 `main`에 들어가면 `web-service-v1`이 `main`을 병합 → `node scripts/channel-report.mjs <병합 전 커밋>`으로 웹 빌드에 들어가는 공유 파일 변경 확인 → 웹 빌드·웹 통합 시험·CI(`web-service` 포함) 통과 → 필요하면 공개 브랜치 반영(자동 승격).

**웹 작업 브랜치(`web-service-v1`·`web-service-v2`)의 데스크탑 빌드**: Build desktop installers가 두 브랜치도 대상으로 하므로, `main` 병합처럼 데스크탑 파일(`src/**`·`src-tauri/**`·`package.json` 등)이 바뀐 푸시는 DEV 검증판을 자동으로 만듭니다. 웹만 바뀐 푸시에는 돌지 않으며, 필요하면 수동 실행(workflow_dispatch, `webview=embed`)합니다. 릴리스는 지금처럼 `main`에서만 만듭니다.

**확인 지점**: 코드·워크플로 변경의 커밋·푸시, `main` 병합·판올림, 공개 브랜치(`web-service-v1-production`) 반영은 사용자 확인 후 진행합니다. 문서만 바뀌는 변경은 확인 없이 올립니다(CLAUDE.md 6절). 공개 반영이 확인에서 실패하면 승격하지 않으며, 되돌리기는 Vercel에서 이전 배포를 다시 승격합니다.

## 9. 결정 항목 (2026-12-01 추천안 확정)

| ID | 결정 | 확정안 | 검토했던 대안 |
| --- | --- | --- | --- |
| D1 | 웹 코드의 위치 | **웹 v1 정식 공개 전에 `web/`을 `main`에 합치고 한 브랜치·한 CI로 운영** | 별도 브랜치를 유지하고 8절 병합 규칙만 적용 |
| D2 | 판 번호 | **두 채널 공통 semver 하나. 웹만 바뀌어도 패치 판 올림** | 웹은 같은 판에 배포 번호(`1.56.0+web.3`)만 덧붙임 |
| D3 | C 개선의 다른 채널 후속 허용 | **같은 판 동시 반영이 기본. 후속은 다음 부 판(minor)까지, 설계 문서와 기능 범위 표에 기록** | 기한 없이 후속 허용 |
| D4 | 공개 웹의 서버 | **웹 정식 공개 시 Supabase 운영으로 전환. 그 전까지 공개 주소는 개발 서버 Open Beta로 표시 유지** | 운영 전환을 지금 진행 |
| D5 | 웹 안내 | **웹 이용 가이드는 채널 공통 원본(`docs/guide/`)에 웹 장면을 추가. 웹 코칭은 후속** | 웹 전용 가이드를 따로 관리 |
| D6 | 일지 구조 올림 | **구조 버전을 올리는 판은 서버·웹·데스크탑 동시 반영을 필수로** | 웹은 새 구조 공간을 읽기 전용으로 두고 후속 반영 |
