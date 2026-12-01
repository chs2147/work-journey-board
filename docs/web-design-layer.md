# 웹 디자인 레이어

2026-12-01 · `web-service-v1` · 데스크탑 `1.55.2 Open Beta` · 채널 정책 [channel-sync-policy.md](channel-sync-policy.md)

웹은 데스크탑 디자인(시그니처·라이트·다크 토큰 — 고정 사본, 업무 색, 글꼴, 공간 아이콘)을 계승합니다. 웹에서만 다르게 할 디자인과 배치는 `web/` 안의 레이어에서 바꾸고, 데스크탑 파일은 고치지 않습니다. 데스크탑은 `web/`의 어떤 파일도 불러오지 않으므로 이 규칙을 지키면 웹 디자인·배치 변경이 데스크탑에 닿지 않습니다.

## 1. 불러오는 순서

| 순서 | 주소 | 원본 | 소유 |
| --- | --- | --- | --- |
| 1 | `/assets/workspace-theme.css` | `web/public/desktop-tokens.css` = `src/shared/tokens.css`의 **고정 사본**(D7) | 데스크탑 계승(사본은 직접 고치지 않음) |
| 2 | `/assets/workspace-palette.css` | `src/shared/category-colors.json` | 데스크탑(읽기 전용 계승) |
| 3 | `/assets/web-design.css` | `web/public/web-design.css` | **웹 디자인 레이어** |
| 4 | `/assets/workspace.css` 등 | `web/public/*.css` | 웹 화면 |

순서는 `web/pages.mjs`가 고정하고 `web/design-boundary.test.mjs`가 검사합니다.

**데스크탑 토큰 고정 사본(D7, 2026-12-01 확정)**: 웹은 `src/shared/tokens.css`를 직접 읽지 않고 사본 `web/public/desktop-tokens.css`를 씁니다. 사본 맨 위 줄에 원본의 SHA-256이 있어, `node scripts/web-tokens.mjs status`와 `scripts/channel-report.mjs`가 데스크탑 토큰이 바뀌었는지 알려 줍니다. 데스크탑의 디자인 변경을 웹에 들일 때만 웹 작업으로 `node scripts/web-tokens.mjs pull`을 실행하고 웹 화면을 확인한 뒤 커밋합니다. 그래서 데스크탑 UX/UI 개선이 웹 화면을 바꾸지 않고, 웹 개선도 데스크탑을 바꾸지 않습니다.

## 2. 레이어에서 하는 일

- **데스크탑 토큰 덮어쓰기**: 같은 이름을 레이어에서 다시 정의합니다. 데스크탑 토큰은 테마마다 `:root[data-theme="…"]`로 정의돼 있으므로, 모든 테마에서 바꾸려면 `:root[data-theme]`로, 한 테마만 바꾸려면 그 테마 선택자로 씁니다.
- **웹 전용 토큰**: `--web-` 접두어. 컨트롤 높이 `--web-control-h`(36px, U1 B안 — 버튼·입력칸·날짜 이동·도구 아이콘·손잡이), `--web-touch-target`(= 컨트롤 높이), 레일 폭 `--web-rail-width`(64px)·`--web-rail-width-wide`(164px), 주 버튼 눌림 색 `--web-primary-hover`, 읽기 폭 `--web-read-width`(56rem, U4 — 요약·내보내기·공간 설정·더 보기·계정 화면 본문 최대 폭, 넓은 화면은 왼쪽 정렬). 시그니처 주 버튼 색(`--primary-bg` 등)은 레이어에서 덮어씁니다. 화면 폭 기준(~380px · ~599px · 600~1023px · 1024px~ · 1160px~, 2단 배치 기준 = 1024px)은 미디어 쿼리에 변수를 쓸 수 없어 레이어 주석에 적습니다.
- **웹 아이콘**: 데스크탑 `src/ui/common/icons.tsx`의 웹 사본 `web/web-icons.mjs`(고정 사본 원칙). `web/pages.mjs`가 인라인 SVG + `span.web-label`로 넣고, 좁은 화면에서 이름은 화면 읽기용으로 남깁니다.
- **업무 색**: 색 키 `c1`~`c8`은 온라인 데이터에 저장돼 두 채널이 함께 씁니다. 키와 순서는 바꾸지 않고, 웹에서 보이는 색조만 레이어에서 바꿀 수 있습니다.
- 브랜드(아이콘·워드마크)와 UI 강조 띠 직각 규칙·부연 설명 레이블 금지 등 CLAUDE.md의 UI 규칙은 웹에도 그대로 적용합니다.

## 3. 웹 배치(레이아웃) 변경 점검

웹은 화면 구조가 데스크탑과 따로 있습니다(`web/pages.mjs`가 HTML을, `web/public/*.js`·`*.css`가 동작과 배치를 맡음). 아래 항목만 지키면 배치를 크게 바꿔도 데스크탑에 영향이 없습니다.

| 점검 | 데스크탑 영향이 생기는 경우 | 웹에서 할 일 |
| --- | --- | --- |
| 공통 요소 규칙 | 토큰 파일의 `*`·`html`·`body`·`button` 기본 규칙을 바꾸고 싶을 때 `src/shared/tokens.css`를 고치면 데스크탑 화면이 바뀜(웹은 사본이라 그대로) | 웹 레이어·웹 CSS에서 덮어씀 |
| 공간 아이콘 | `src/ui/common/workspaceIcons.tsx`·`WorkspaceMark.module.css`를 고치면 데스크탑 아이콘이 바뀜 | 크기·배치는 웹 CSS에서 조정 |
| 문구 | `src/shared/strings.ts`를 고치면 데스크탑 문구가 바뀜 | 웹 문구는 `web/pages.mjs`·`web/public/*.js`에 둠 |
| 저장되는 배치 값 | 공간에 저장되는 값(업무 순서, 칸반 섹션 순서·아이콘, 태그 순서)의 의미를 바꾸거나, 데스크탑 전용 배치 값(칸반 자유 배치 좌표, 메모 캔버스 상자 위치·크기)을 덮어쓰면 데스크탑 화면이 바뀜 → 서버 계약(S) | 웹 전용 배치 상태(카드 직접 순서, 섹션 기간, 필터, 마지막 화면)는 브라우저에만 저장. 모르는 필드는 원래 값 그대로 왕복 |
| 내보내기 파일 모양 | `src/export/*`를 고치면 데스크탑 엑셀·마크다운도 바뀜 → 공통(C) | 웹의 내보내기 화면 배치만 웹에서 바꿈 |
| 도메인 규칙 | 배치를 바꾸려고 `src/domain/*` 규칙을 고치면 데스크탑 동작도 바뀜 → 공통(C) | 화면용 가공은 `web/*-data.mjs`에서 |

## 4. 데스크탑이 영향받지 않았다는 확인

1. **채널 영향 보고**: `npm run build --prefix web` 뒤 `node scripts/channel-report.mjs <기준>`. 웹 빌드가 실제로 묶거나 읽는 데스크탑 파일 목록(`web/.vercel/generated/desktop-inputs.json`, 지금 86개)과 바뀐 파일을 대조해 웹 전용 / 공유 / 서버 / 데스크탑으로 나눕니다. 웹 디자인·배치 작업은 `--web-only`로 실행해 공유·서버·데스크탑 변경이 하나라도 있으면 실패시킵니다. CI `web-service`가 `origin/main` 기준 보고를 출력합니다.
2. **경계 시험** `web/design-boundary.test.mjs`(CI `web-service`): 불러오는 순서, 데스크탑 토큰을 웹 빌드가 쓰지 않음, 데스크탑 코드·`index.html`·`vite.config.ts`·Tauri 설정이 `web/`을 참조하지 않음, 공유 목록의 범위, 분류 규칙.
3. **화면 비교**: 바꾸기 전후 같은 장면을 찍어 비교합니다. 기준 화면은 [Phase 1 스크린샷](mockups/web-service-v1/phase1/README.md) 123장입니다. 데스크탑은 CI `web`(lint·단위·e2e)이 그대로 통과해야 합니다.

### 레이어 도입 검증(2026-12-01)

- 레이어를 넣으면서 웹 화면 CSS의 별칭 3개(`--ink`·`--muted`·`--accent-dark`)를 레이어로 옮기고, 터치 크기 29곳과 레일 폭 2곳을 토큰으로 바꿨습니다. 값은 같습니다.
- 웹 통합 시험의 Chromium 시나리오가 여는 화면 185장을 적용 전(2회)·후에 찍어 비교했습니다. 174장은 픽셀까지 같았고, 나머지 11장은 찍은 시점 차이(카드 추가 창이 열리는 순간, 화면의 시각 표시, 입력칸 초점 테두리)로 레이어와 무관함을 확인했습니다. 같은 화면을 두 번 찍어도 16장이 시점 차이로 달라집니다.
- 채널 영향 보고(이 변경만): 웹 전용 7개 + 도구 1개, 데스크탑 영향 없음.
