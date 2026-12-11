# CLAUDE.md — Work Journey Board

> 2026-10-22 설계 저장소 my-discussions(`topics/10 work-journal-board/impl-CLAUDE.md`)에서 작성한 초안을 옮겨왔다. **이후 설계·구현 문서는 이 저장소가 정본이며 my-discussions에는 동기화하지 않는다.**
> 보편 규칙(브랜치 안내·문서 동반 갱신·검증 방법론·UI 기본기·DB 안전 등)은 전역 `~/.claude/CLAUDE.md`(정본: my-discussions `topics/8 common-vibe-coding-rules/common-claude-rules.md`)를 따른다. **이 파일에는 이 프로젝트 고유 규칙만** 둔다.

## 1. 프로젝트 개요
- **Work Journey Board** — 요일 단위 주간 보드에 사용자 정의 업무별로 개조식 기록 → 주간 요약·정성적 경과 시각화·엑셀이 자동으로 나오는 개인 업무 일지.
- 대상: **회사 윈도우 PC** + **macOS**(1.6.0~, macos-spec — 하나의 원본·같은 판·같은 기능), per-user 설치(맥 = DMG로 응용 프로그램 폴더), **외부 통신 0**, 데이터 = 사용자가 고른 폴더의 SQLite 파일 1개.
- 스펙 원본(이 저장소 `docs/`):
  | 문서 | 내용 |
  |---|---|
  | `overview.md` | 요구사항·결정 이력·**10절 화면 구성**·**12절 인계 명세** |
  | `coaching-spec.md` | **앱 안 코칭(기능 둘러보기)**(`coaching-feature` → **`v1.53.0 Open Beta` main 반영 2026-11-25**): 마스킹 스포트라이트·단계별 투어 T0~T8·**늘 가상 예시 일지 화면 기준**(메모리·읽기 전용, 끝나면 내 일지 복귀)·첫 실행 환영 카드·기존 사용자 안 봤으면 업데이트 뒤 1회 새 기능 카드(플래그)·화면별 제안 칩·코칭 메뉴(레일 ?·F1)·이 PC 설정 저장·신기능 코칭 동반 규칙 — **2026-11-25 설계 확정**(D1~D13), **C1~C3 일괄 구현**(12절 — 레일 ?·`F1`·설정 › 업데이트·정보, T8은 예시 중 메인 창 패널, 자동 카드는 자동 시험 브라우저에서 쉼 `coach=1`) · **T9 업무노트·T10 업무 메모보드**(13절 — 예시 문서 별도 창 안 투어, 메인 창은 기다림) · **15절 온라인 공간에서 처음 1회 카드 반복 수정(1.55.2)** · 시안 `docs/mockups/coaching/` |
  | `improve-v30-spec.md` | 개선 v30(`improve-v30` → **`v1.58.0 Open Beta` main 반영 2026-12-09**): 그림 [이미지로 저장…] = PNG·JPG(내보내기 종류 `photo`, `.webp` 저장 없음, Rust `EXPORT_EXTS`에 `.jpg`·`.jpeg`)·크게 보기 아이콘 도구·우클릭 통일(`ui/common/contextMenuPolicy.ts` — `data-context-menu`/`data-context-trigger`, 메모 상자 `useBoxMenu`, 입력칸·고른 글만 시스템 메뉴), 구조 v20 유지 |
  | `improve-v29-spec.md` | 개선 v29(`improve-v29` → **`v1.57.0 Open Beta` main 반영 2026-12-09**): 그림 저장 규칙 `fitImage`(긴 변 1600 또는 짧은 변 1200 중 큰 쪽 — 1.57.1부터 3000만 화소·긴 변 30000·8MB 화질 단계, 그림 우클릭 = 상자 메뉴 원본 저장, 로컬·온라인 통일 — `fitForText` 폐지)·크게 보기 확대·축소·이동(`domain/imageView.ts`·`useImageZoom`), 구조 v20 유지 |
  | `improve-v28-spec.md` | 개선 v28(`improve-v28` → **`v1.56.0 Open Beta` main 반영 2026-12-02**): 업무 가져오기(마크다운 템플릿·.md 파일 열기·AI 지시문·원문 → 초안·미리보기·내 템플릿 `ui.taskTemplates` 이 PC·[되돌리기], `importTask` 한 batch, `Ctrl+Shift+I`)·Cabi.NET 업무노트 끌어서 순서(`ui.cabiNoteOrder`)·인사이트 경과 [내보내기](.md)·온라인 공간 파일 내보내기(`nativeExport`)·보안 알림 정리, 구조 v20 유지 · 시안 `docs/mockups/v28/` |
| `improve-v27-spec.md` | 개선 v27(`improve-v27` → **`v1.55.0 Open Beta` main 반영 2026-11-27**, 추천안 승인·구현): 업무일지 내보내기(이름·형식 토글 엑셀/마크다운·구역 구분선·연도 범위·업무 고르기 전체/1개/여러 개·마크다운 업무일지 `journalMarkdown.ts`)·메모보드 텍스트 상자 높이 = 글에 맞춤(너비 손잡이만, 예전 `frameH` 무시), 구조 v20 유지 · 시안 `docs/mockups/v27/` |
  | `improve-v26-spec.md` | 개선 v26(`improve-v26` → **`v1.54.0 Open Beta` main 반영 2026-11-26**, 요청 4건 추천안 + 줄 단추 통일 C안): 업무 ⋯ 시작일 바꾸기(가장 이른 구간 `start_date`, 오늘·종료일 이후 거절, 구조 v20 유지)·Cabi.NET 업무노트 손잡이를 다른 업무에 놓아 옮기기(열린 창이면 거절)·폴더·링크 줄 끝 🗑 삭제([등록 해제] 메뉴 제거)·⋯ ‘업무’에서 빼기, 코칭 T0 v2 |
  | `improve-v25-spec.md` | 개선 v25(`improve-v25` → **`v1.52.0 Open Beta` main 반영 2026-11-23**): S1 `exceljs`의 `uuid` 보안 알림 정리(`overrides` → 11.1.1)·S2~S3 보안 탭 정리·S4 메모보드 노트 바로가기(A 링크 카드형, 시안 `docs/mockups/v25/`)·S5 업무노트 블록 메뉴 바깥 클릭 닫기 |
  | `improve-v24-spec.md` | 개선 v24: 온라인 공간 외형·전환 문구·Cabinet 폴더 열기, 전체화면 로딩 A/B, 칸반 섹션 기간·카드 순서·마감 경고, Universe 본 항목 묶기, 주간 요약 엑셀 — `improve-v24` 추천안 확정(2026-11-20)·작업 브랜치 구현 · 시안 `docs/mockups/v24/` |
  | `improve-v20-spec.md` | 개선 v20: 업무노트 삭제 잠금(구조 v19)·삭제 최종 확인 창·노트 복제·끌기 손잡이 아이콘, 노트 표 전체 끌기·열 너비 ↔ 커서·행/열 이동 표시선, 새 판 확인 403 대응(ETag·오류 구분·`releases/latest` 대체 경로는 승인 필요) — 2026-11-09 승인(D1~D9 추천안, D8 대체 경로 포함) · 작업 브랜치 `improve-v20` 구현(10절, 검증용 `1.24.0-rc.1`, 구조 v19) → **`v1.24.0` main 반영(2026-11-09)** · 시안 `docs/mockups/v20/` |
  | `improve-v21-spec.md` | 개선 v21: **칸반 보드**(레일 주간 보드↔인사이트 사이·Alt+6, TODO/사용자 섹션/DONE, 카드 끌어 놓기 상태 변경·상태 이력·세부 자동 완료, 항목 추가 창, 일괄 완료, Cabi 끌기, 시작 화면 설정, 구조 v20) · 인사이트 타임라인 요일 묶음·실제 완료일 — 2026-11-12 승인(D5 기간 사용자 수정, 나머지 추천안) · 작업 브랜치 `improve-v21` 구현(14절 — Cabi.NET은 줄 → 카드 연결만, 검증용 `1.25.0-rc.1` → 기간 아이콘·단추 통일·섹션 무채색 `1.25.0-rc.2`, 구조 v20) → **`v1.30.0` main 반영(2026-11-12)** · 시안 `docs/mockups/v21/` |
  | `improve-v22-spec.md` | 개선 v22: 새 구조 일지는 열지 않고 "업데이트 필요" 화면(쓰기 0, 일지 없이 업데이트)·칸반 섹션 머리 끌기 순서·배치 모드(균등/자유)·[업무 추가] 통일·카드 추가 창(업무 띠·시작/마감·닫기)·완료 축하 모션·상단 한 줄 통일(제목 없음)·업무 거르기 전체/1개/여러 개·업무 타임라인 정렬(요일·완료일 열·기간 드롭다운) — 2026-11-12 최종 설계 확정(추천안 + 사용자 추가 5건) · 작업 브랜치 `improve-v22` 구현(14절, 검증용 `1.31.0-rc.1`, 구조 v20 유지) → **`v1.35.0` main 반영(2026-11-12)** · 시안 `docs/mockups/v22/` |
  | `improve-v23-spec.md` | 개선 v23: 칸반 열 순서 TODO·DONE 포함 자유·자유 배치 섹션 추가 자리(화면 밖 문제)·사용자 섹션 ★ 중요 목록 표시·상단 순서·오른쪽 끝 섹션 추가 단추 제거·축하 모션(놓은 지점·맨 위 레이어)·카드 추가 창(카드 N장 표시·설명 글/매주 반복 제거 → 카드 메뉴)·섹션 아이콘(Fluent Emoji Flat 36종) · 타임라인 요일 구분선 · 티저 모션(주간 보드·칸반)·모바일 이용 가이드 — 2026-11-13 승인(추천안 + 부연 설명 레이블 제거) · 작업 브랜치 `improve-v23` 구현(16절, 검증용 `1.36.0-rc.1`, 구조 v20 유지) → **`v1.40.0` main 반영(2026-11-13)** · 시안 `docs/mockups/v23/` |
  | `web-ux-review-phase1.md` | 웹 UX/UI 점검(2026-12-01, Phase 1 스크린샷 123장) — 개선 포인트 20개(P1~P3)·근거 화면·개선 묶음 U1~U5(추천 순서 U1→U5) |
  | `web-ui-audit-wjb-26121101.md` | 웹 UI 점검(2026-12-11, 메일 WJB-26121101, `web-service-v2` `91d27bf`) — 13화면 × 7폭 + 데스크톱 대조: 반응형 결함 A1~A10(768 터치 주간 격자 붕괴·1024 도구 줄 줄바꿈·중요 업무 탭 세로 글자 등)·데스크톱 대비 차이·버튼 규격 표·주간/일간 구조 판정·개선 묶음 R1~R4·결정 D1~D4(추천안) → **A1~A10·R1~R4 구현(6절, 웹 전용)** · 근거 `docs/mockups/web-ux-v1/wjb-26121101/` |
  | `web-design-layer.md` | **웹 디자인 레이어**(2026-12-01) — 데스크탑 토큰 고정 사본(`scripts/web-tokens.mjs status`·`pull`) → `web/public/web-design.css` 덮어쓰기·`--web-` 토큰 → 웹 화면 CSS, 웹 배치 변경 점검표, 채널 영향 보고 `scripts/channel-report.mjs`·경계 시험 · CLAUDE.md 4-9 |
  | `channel-sync-policy.md` | **데스크탑·웹 개선 동기화 정책**(2026-12-01 확정, D1~D6) — 채널 분류 C/S/D/W·설계 필수 항목·서버 계약 전진 호환·공유 코드 CI 둘 다·반영 전 점검표·공통 판 번호·릴리스 노트 `## 채널`(1.56.0~) · CLAUDE.md 4-9 |
  | `release-channel-spec.md` | **정식판·DEV 검증판 운영 정책**(2026-11-14 확정) — main 밖 빌드 = DEV(별도 앱 ID·설치·설정 폴더, 업데이트 꺼짐), DEV 일지만(표시 파일·화면/Rust 이중 가드), 설치마다 일지 선택(빈·샘플·정식 복제), DEV 배지·타이틀 띠 · CLAUDE.md 4-8 |
  | `security-audit-1126.md` | 보안 점검(2026-11-25, Cloudflare security-audit 스킬 standard, 기준 `4353022`) — 확정 2건(업무 보드 Markdown 내보내기 이미지 이름 경로 이탈·동기화 받기 행 규칙 누락, 둘 다 낮음)·실기 확인 3건(Cabinet 실행 파일 열기·UNC 자동 조회·`lastExportDir` UNC)·보강 권고, 앱 코드 변경 없음 |
  | `private-repo-plan.md` | 저장소 비공개 전환 점검(2026-11-13, 검토용) — 새 판 확인·내려받기·Pages·Actions 사용 시간 영향, 추천 A안 = 공개 배포 저장소 분리 + 다리 판, 결정 항목 P1~P8 |
  | `release-notes/v1.58.0.md` | v30 Open Beta — 그림 저장 PNG·JPG·크게 보기 아이콘 도구·우클릭 통일(메모 상자·⋯ 줄 = 자체 메뉴, 그 밖 시스템 메뉴 없음)·`minimatch` 보안 알림, 코칭 변경 없음, 구조 v20 유지, 이전 main 1.57.1은 `release/v1.57.1` 보존 |
  | `release-notes/v1.57.1.md` | main 패치 — 아주 긴 그림 저장 해상도(800만 화소 상한 → 3000만·짧은 변 1200 유지, 용량은 8MB 화질 단계·16383 초과 JPEG, 그림 한도 10MB·원본 50MB)·그림 우클릭 = 상자 메뉴(이미지로 저장… = 원본, improve-v29-spec 5절), 구조 v20 유지, 이전 main 1.57.0은 `release/v1.57.0` 보존 |
  | `release-notes/v1.57.0.md` | v29 Open Beta — 긴 그림(스크롤 캡처) 저장 해상도·그림 크게 보기 확대·축소·이동, 코칭 변경 없음, 구조 v20 유지, 이전 main 1.56.0은 `release/v1.56.0` 보존 |
  | `release-notes/v1.56.0.md` | v28 Open Beta — 업무 가져오기(마크다운 템플릿)·업무노트 순서 바꾸기·인사이트 경과 내보내기·온라인 공간 파일 내보내기·보안 알림 정리, 코칭 T0 판 3·T5 판 2, 구조 v20 유지, 이전 main 1.55.3은 `release/v1.55.3` 보존 |
| `release-notes/v1.55.3.md` | main 패치 — 업무노트·업무 메모보드 그림 `bytes`를 base64 채움 글자를 빼지 않고 적어 온라인 동기화가 `ASSET_ENCODING`으로 멈추던 문제(`domain/assetBytes.ts`·일지 열 때 `data/assetBytesRepair.ts` 바로잡기, v2-design 91 7절), 구조 v20 유지, 이전 main 1.55.2는 `release/v1.55.2` 보존 |
  | `release-notes/v1.55.2.md` | main 패치 — 온라인 공간을 연 채로는 이 PC 설정을 메모리에만 읽고 써서 코칭 처음 1회 안내가 실행마다 뜨던 문제(`onlinePlatform` `DEVICE_CONFIG_KEYS` → 이 PC `config.json`, 테마·축하·Universe 보기 포함)·설정 읽기 실패 시 플래그 덮어쓰기 방지, 구조 v20 유지, 이전 main 1.55.1은 `release/v1.55.1` 보존 |
  | `release-notes/v1.55.1.md` | main 패치 — 글 상자 손잡이 8개 되살림(옆면 = 너비만, 위·아래·모서리로 정한 높이만 `heightSet`, ⋯ 높이를 글에 맞춤)·예전 고정 높이로 관계선이 뜨던 문제(`measureBox`·`boxFrameH`), 내보내기 진행 막대·잠금·취소, 구조 v20 유지, 이전 main 1.55.0은 `release/v1.55.0` 보존 |
  | `release-notes/v1.55.0.md` | v27 Open Beta — 업무일지 내보내기(엑셀·마크다운 형식·연도·업무 고르기·구역 구분선)·메모 글 상자 높이 = 글(너비 손잡이만), 코칭 T0·T2 문구, 구조 v20 유지, 이전 main 1.54.1은 `release/v1.54.1` 보존 |
  | `release-notes/v1.54.1.md` | main 패치 — 온라인 공간을 연 채로는 새 판 확인이 늘 "최신"(온라인 플랫폼 `updateCheck` = null, Preview 흔적) → 정식 경로(`update.rs`) 연결·설치 직전 변경 보내기, 구조 v20 유지, 이전 main 1.54.0은 `release/v1.54.0` 보존 |
  | `release-notes/v1.54.0.md` | v26 Open Beta — 업무 시작일 바꾸기·Cabi.NET 업무노트 옮기기·‘업무’에서 빼기·줄 끝 단추 통일(C안)·열기 아이콘, 코칭 T0 판 2, 구조 v20 유지, 이전 main 1.53.3은 `release/v1.53.3` 보존 |
  | `release-notes/v1.53.3.md` | main 패치 — 기능 둘러보기 처음 1회 카드가 실행마다 뜨던 문제(`parseConfig`가 `coaching`을 버림 → `parseCoachingFlags`), 구조 v20 유지, 이전 main 1.53.2는 `release/v1.53.2` 보존 |
  | `release-notes/v1.53.2.md` | main 패치 — 보안 점검 확정 2건(Markdown 내보내기 이미지 이름 `..` 경로 이탈 차단·동기화 받기에서 Cabinet 폴더 경로·백업·AI 설정 덮지 않음), 구조 v20 유지, 이전 main 1.53.1은 `release/v1.53.1` 보존 |
  | `release-notes/v1.53.1.md` | main 패치 — 라이브러리 22종(Tiptap 3.35·Three.js 0.187·sql.js 1.17 등)·액션 8종 판올림(Node 20 경고 해소)·소개 사이트 배포 만들기/배포 분리, 구조 v20 유지, 이전 main 1.53.0은 `release/v1.53.0` 보존 |
  | `release-notes/v1.53.0.md` | 기능 둘러보기(앱 안 코칭) Open Beta — 투어 T0~T10·예시 화면·처음 1회 안내·`## 코칭` 절 첫 판, 구조 v20 유지, 이전 main 1.52.1은 `release/v1.52.1` 보존 |
  | `release-notes/v1.52.1.md` | main 직접 패치 — 1.52.0 배포 뒤 CodeQL 2건(Markdown 가져오기 HTML → 글자 한 글자씩 읽기 #11·V2 시안 장면 허용 목록 #4), 구조 v20 유지, 이전 main 1.52.0은 `release/v1.52.0` 보존 |
  | `release-notes/v1.52.0.md` | v25 Open Beta — 메모보드 노트 바로가기·업무노트 블록 메뉴(표 칸 `/`·바깥 클릭 닫기)·보안 알림 정리, 구조 v20 유지, 이전 main 1.51.0은 `release/v1.51.0` 보존 |
  | `release-notes/v1.40.1.md` | main 직접 패치 — 앱 닫기 안내("저장하고 종료하는 중…"·10초 늦어짐 안내)·안전장치(45초 창 닫기·Rust 60초 `exit_guard`, 저장 실패면 창 유지), 구조 v20 유지 |
  | `release-notes/v1.40.0.md` | v23 정식판 — 칸반 섹션 순서·아이콘·중요 목록 사용자 섹션 ★·카드 추가 창·카드 ⋯ 매주 반복·축하 모션 위치·타임라인 구분선·티저 모션, 구조 v20 유지, 이전 main 1.35.0은 `release/v1.35.0` 보존 |
  | `release-notes/v1.35.0.md` | v22 정식판 — 호환되지 않는 일지 차단·칸반 다듬기(섹션 순서·배치 모드·카드 추가 창·완료 축하)·타임라인 정렬, 구조 v20 유지, 이전 main 1.30.0은 `release/v1.30.0` 보존 |
  | `release-notes/v1.30.0.md` | v21 정식판 — 칸반 보드·타임라인 요일 묶음·실제 완료일, 구조 v20, 이전 main 1.24.3은 `release/v1.24.3` 보존 |
  | `release-notes/v1.24.3.md` | main 직접 패치 — 메모 보드 크게 보기에서 왼쪽 도구 팔레트가 레일 자리로 붙던 문제(`.dockExpanded` 기준 상자 `position: relative`), DB19 유지 |
  | `release-notes/v1.24.2.md` | main 직접 패치 — 메모 사진 크게 보기를 `<dialog>.showModal()` 최상위 레이어로(뒤 화면 inert·전역 단축키 차단)·데일리 뷰 [전체 가져오기] 단추 제거, DB19 유지 |
  | `release-notes/v1.24.1.md` | main 직접 패치 — 업무노트 들여쓴 목록의 블록 이끌이 문장 맨 앞 고정·데일리 뷰 [기록 있는 업무만] 깔때기 스위치(설정 `ui.todayHideEmpty`)·"완료 묶음 N개 제외" 표기 제거, DB19 유지 |
  | `release-notes/v1.23.3.md` | main CI 회귀 수정 — 빠른 표 생성/크기 조절/행열 이동의 undo 경계 분리, DB18 유지 |
  | `release-notes/v1.23.2.md` | main 직접 패치 — Cabi.NET 목록 정렬·표 열 너비/행열 이동·메뉴 스크롤·바깥 클릭, DB18 유지 |
  | `release-notes/v1.23.1.md` | main 직접 패치 — 주간/데일리 업무 이름의 업무 메모보드 바로가기·생성/삭제 표시 갱신, DB18 유지 |
  | `improve-v19-spec.md` | v19 A/C 모노그램 자동 모션·재생/정지, Universe 복귀 버튼 제거, PDF 실제 렌더링 수정·보드 내보내기 팝업. improve-v19 구현 후 1.23.0 정식 main 반영 승인 / DB18 유지 |
  | `improve-v18-spec.md` | v18 C안 접이식 세로 팔레트 승인, 표/계층 번호·자유 프레임·Universe 배경. improve-v18 RC 검증 후 1.22.0 정식 main 반영 승인 / DB18 |
  | `improve-v17-spec.md` | v17 추천안 구현 승인 — `improve-v17`, Live Widget 세 종류·타임라인 세 표현·노트 이끌이/선택 서식·공통 저장 표시·삭제 보호, 1.21.0 정식 main 반영 승인 / DB v17 |
  | `cabinet-v2-spec.md` | Cabi.NET 개편 — 추천 A 조합 승인, `cabinet-v2` 브랜치, 1.20.0 정식 main 반영 승인 / DB v16, 업무 노트·업무 보드·원본 참조·주간 메모 연동·양방향 객체 복제 |
  | `data-spec.md` | 주차 규칙·스키마 SQL·활성/무기록 규칙·삭제·백업·저장소 인터페이스 |
  | `output-spec.md` | 자동 집계 포맷·엑셀 2시트·내보내기·AI 지시문 |
  | `viz-spec.md` | 4개 시각화·업무 색 팔레트 |
  | `splash-spec.md` | 시작 스플래시 창(창 2개 흐름·최소 표시 시간·안전장치·시안) |
  | `important-repeat-spec.md` | 중요 표시(B안)·중요 업무 패널·매주 반복(R1)·왼쪽 메뉴 레일(M1) 상세 설계 |
  | `weekly-note-spec.md` | 주간 메모(요일 메모 → 주 1개 자유 메모: 자유 배치 상자·리치 서식·이미지) 상세 설계 — 2026-10-25 확정(시안 A·메모 도크), 구현 N1~N3 |
  | `improve-1026-spec.md` | 2026-10-26 개선 11건(연차 표시·빈 메모 상자·직전 기록 가져오기·태그/필터·오늘 강조·오늘 뷰·링크·링크 카드·메모 줌) 상세 설계 — 2026-10-26 확정(메모 보드 단추 아이콘 통일 포함), 구현 U1(v0.2.5)~U4(v0.2.8) 완료 |
  | `improve-1026v2-spec.md` | 2026-10-26 개선 v2 10건(행 삭제·묶음 삭제·행 끌어서 옮기기·업무연계 메모·중요 목록 업무명 묶기·보기 아이콘) 상세 설계 — 2026-10-26 추천안 확정, 구현 V1(v0.2.9)·V2(v0.2.10)·V3(v0.2.11) 완료 |
  | `m3-s1-spec.md` | I-M3 S1 인사이트 화면 틀 + 경과 타임라인 상세 설계(들어가기·상단 바·필터·업무 목록·주 행·접기·구간·★/↻/링크/연차/연결 메모 표시·검색·이동·경과 복사·좁은 창·키보드·저장소 조회) — 2026-10-26 확정(경과 지도 추가), 구현 `v0.2.12` |
  | `m3-s2-spec.md` | I-M3 S2 활동 개요 탭 + 활동 히트맵 상세 설계(탭 줄·업무 다중 선택·차트별 범위·12주 일/연간 주 히트맵·모든 업무 행·툴팁·이동·키보드·표로 보기) — 2026-10-26 확정(추천안 14건), 구현 `v0.2.13` |
  | `note-relation-spec.md` | 메모 보드 관계선(상자끼리 둥근 모서리 꺾은선으로 잇기·고치기·해제, 연결점 끌기·`L` 키, 선 도구 막대, 상자 ⋯ 관계선 목록, [관계선 보기]) 상세 설계 — 2026-10-27 확정(#5 꺾은선, 나머지 추천안), 구현 `v0.2.14` |
  | `multi-link-spec.md` | 메모 상자 하나를 여러 업무 항목에 연결(여러 줄 타이틀 띠·줄마다 ✂·끌어 놓기는 "더하기"·행을 상자에·⋯ 항목 고르기·5개 이상 접기, `ref` → `refs`) 상세 설계 — 2026-10-27 확정(추천안 9건), 구현 `v0.2.15` |
  | `improve-1027v3-spec.md` | 2026-10-27 개선 v3 7건(메모 보드 스냅샷 PNG·엑셀 포함, 상자를 항목에 끌 때 제자리·꼬리표, 행을 판 빈 곳/상자에 놓기 다듬기, 배경색 칩 버그, 릴리스 노트 규칙, 중요 업무 날짜 띠, 연결점 4방향) 상세 설계 — 2026-10-27 추천안 확정, 구현 W1(`v0.2.16`, #2~#7)·W2(`v0.2.17`, #1 스냅샷) |
  | `improve-1027v4-spec.md` | 2026-10-27 개선 v4(새 판 확인·설치 — 외부 통신 0 유지 A안 추천/인터넷 B안, 중요 업무 완료 뱃지·메모 상자 ✓, 완료 기록 영구 보관, 보고 있는 주의 완료만) 상세 설계 — 2026-10-27 확정(#1 = B안·실행 시 1번 + 설정 단추, 나머지 추천안), 구현 X1(`v0.2.18`, #2~#4)·X2(`v0.2.19`, #1) |
  | `improve-1027v5-spec.md` | 2026-10-27 디자인 개선 v5(설정 = 레일 맨 아래 ⚙ + 보드 자리 전체 화면·분류 5개, 눈에 띄는 저장됨 알약, 가져오기 단계 표시·진행 순서 상자·AI 지시문 코드 블록, 테마 시스템/라이트/다크) 상세 설계 — 2026-10-27 확정(추천안 + 가져오기 묶음 제목 글상자), 구현 Y1·Y2 함께 `v0.2.20` |
  | `renewal/` | T1 티저 사이트(`site/` → GitHub Pages, 2026-10-27 배포) · T2 디자인 리뉴얼 v1(`design-style-spec.md` 정본 — Warm Beige·고운돋움 시그니처 테마, `design-renewal-v1.md` 기록) — 구현 `v0.3.0` |
  | `optimize-1031-plan.md` | 정식 릴리스 준비 1 — 최적화 점검(데이터 로딩·주 전환 조회, 백업·복구 빈틈, 1년치 일지 메모리 증가 측정: 원인 = 메모 이미지 `data:` 그리기) 개선 상세 계획 O1~O6 — 2026-11-01 추천안 확정(이미지 = canvas 표시 크기, 주기 백업 2시간, 복원 규칙 확장, 보조 백업 위치 기본 꺼짐, 메모리 검사 CI main만), O1~O6 구현(6절 기록) · `v0.3.0` 보존 브랜치 `pre-0.3.0` |
  | `release-phase2-spec.md` | 정식 릴리스 준비 2 — 시그니처 기본값(첫 설치)·테마 순서·설치 프로그램 스플래시·정식 판/오프라인판 배포·README·티저 사이트(핵심 기능 3개)·개인 브랜드 적용 상세 설계 — 2026-11-01 추천안 확정·구현(브랜드 키트 sanbonjini v2.0.0, 만든 이 표시 M1/H1, 10절 기록) — 구현 `v1.0.0` · 시그니처 스크린샷 `docs/screenshots/` |
  | `improve-1101-spec.md` | 2026-11-01 릴리스 후 개선 8건(진단 정보 여백, 패널 폭 자유 조절, 데일리 뷰 이름·날짜 띠·메모 크게 보기, 가져오기 미리보기 숫자 칸, 메모 글 링크 ↗, 업데이트·정보·오픈소스 라이선스, 새 판 안내 띠) 상세 설계·시안(`docs/mockups/1101/`) — 2026-11-01 추천안 승인·구현(11절 기록) — 구현 `v1.1.0` · 데일리 뷰 날짜 이동 다듬기(12절) `v1.1.1` |
  | `features-1102-spec.md` | 신규 기능 6건(F1 검색 · F2 휴일 설정 · F3 국내 공휴일 자동(앱 안 표, 통신 없음 추천) · F4 메모 보드 마크다운 내보내기 · F5 Cabinet 폴더 탐색기 · F6 빠른 이용 가이드 HTML·PDF) 항목별 상세 설계·시안(`docs/mockups/1102/`) — F1 구현 `v1.2.0` · F2~F6 구현 `v1.3.0`(F5 끌어 놓기 A안 회사 PC 확인 대기, F6 이용 가이드 `docs/guide/` → `site/guide/`) |
  | `improve-1102-spec.md` | 2026-11-02 개선(Cabinet 별도 창·전체/진행 중 업무 목록·줄 끌어 업무 연결·순서·크롬 주소 아이콘 놓기·탐색기 폴더 안으로·업무 이름 옆 🗄, 스플래시 `버전 X.Y.Z`) — 추천안 자동 승인·구현 `v1.4.0` · 시안 `docs/mockups/1102b/` |
  | `improve-1102v7-spec.md` | 2026-11-02 개선 v7(주간 뷰 열 폭·Cabinet 폴더 놓기 이유·바로 가기·줄 탐색기 단추·폴더 확인·경로 다시 지정·폴더 창 새로 고침·업무 목록 폭·메모 사각형 다중 선택·끌기 손잡이) — 추천안 자동 승인·구현 `v1.5.0` · 시안 `docs/mockups/1102v7/` |
  | `macos-spec.md` | macOS 판 배포 상세 설계(하나의 원본·같은 판 — 윈도우 전용 코드 점검 W1~W15, 앱 메뉴·안전 종료, 문구 맥 표기 변환, 동기화 폴더 감지, Cabinet 끌어 놓기, DMG 업데이트 교체, 워크플로 재구성, 위험 R1~R14, 실행 계획 M0~M4) — 2026-11-02 추천안 승인(D1~D8, 실기 = MacBook Pro M4 Pro)·구현 `v1.6.0`(9절 기록) |
  | `improve-1103v8-spec.md` | 2026-11-03 개선 v8(항목 시작 시각 15분 단위·구조 v10, 다른 날로 옮기기 — 세부 항목 함께·★ 패널 반영, 첫 실행 업무 이름이 버려지던 버그·맥 한글 Enter, 메모 상자 ⋯ 단추 잘 보이게) — 승인(D1 = 시작 시각, 사용자 수정)·구현 `v1.7.0`(9절 기록) · 시안 `docs/mockups/1103v8/` |
  | `improve-1103v9-spec.md` | 2026-11-03 개선 v9(항목 도구 겹침 정리 — 시안 A ⋯ 모으기 · B 떠 있는 막대 · C 왼쪽 손잡이 메뉴, 시작 시각 00~23시, 중요 업무 "오늘" 묶음 배경) — 2026-11-03 승인(D1 = C안 + 손잡이 더 크게, 나머지 추천안)·구현 `v1.7.1`(9절 기록) · 시안 `docs/mockups/1103v9/` |
  | `multi-board-spec.md` | 구조 개편 1 — 멀티 보드 = **워크스페이스**(회사·개인… 공간마다 폴더·일지 파일 1개, 마이그레이션 없음) 상세 설계 — 2026-11-03 승인(D1~D11 추천안 + 모노그램 아이콘 28개·색 따로), 레일 맨 위 공간 단추·`Ctrl+Alt+1~9/0`·4단계 만들기·설정 › 워크스페이스·업데이트 전 백업 전체·Rust 내보내기 검사 전체 폴더 — 구현 `v1.8.0`(13절, 검증용 rc.2 실기 확인 완료 — rc.1 목록 사라짐 버그 수정 기록 포함) · **14절 1.8.0 결함 = 전환 때 메모 이미지 유실 원인·무결성 점검·수정 `v1.8.1`**(일지를 바꿀 때 화면 저장소 `detachAll`, 메모 저장·정리는 문서를 읽어 온 일지에만) · 시안 `docs/mockups/1103mb/` · 다음 = Universe 설계 |
  | `universe-spec.md` | 구조 개편 2 — **Universe**(지식 네트워크·세컨드 브레인) 상세 설계 — 사용자 첨부 "세컨드 브레인" 명세(`universe/second-brain-ref/`, 원본 보관) 분석(받을 것·고칠 것·미룰 것) + 원 요청(옵시디언형 전체 연결망·년월일 시간 브라우징·태그·멀티 보드) 보강, 명칭 후보(Universe·지식 지도 등, 지식 카드·근거 묶음), 지도 시안 A 은하 · B 시간의 강 · C 초점 탐색(추천 C 기본 + A 전환 + 시간 막대), 노드·관계 출처, 직접 연결·지식 카드·근거 묶음, 여러 공간 읽기 전용, 단계 UV1~UV4 — 2026-11-03 승인(D1~D10 추천안) · 작업 브랜치 **`universe-model`** · UV1 지도 보기 구현(13절, 검증용 `1.9.0-rc.1` → v1.8.1 전환 무결성 수정을 합친 `1.9.0-rc.2`) · UV2 직접 연결 구현(14절, 구조 v11 `universe_relation`, 검증용 `1.10.0-rc.1`) · UV3 지식 카드·UV4 근거 묶음 구현(15절, 구조 v12 `knowledge_card*`, 검증용 `1.12.0-rc.1`) → **`v1.12.0` main 반영(2026-11-04)** · 시안 `docs/mockups/1103un/` |
  | `improve-1104v10-spec.md` | 2026-11-04 개선 v10(업무 항목 마감일 — 꼬리표 `⏳ D-n`·`Alt+U`·마감일 고르기, 정하면 ★ 함께, 중요 업무 패널 맨 위 "마감일이 있는 업무" 묶음·마감 임박순, 구조 v13) — 2026-11-04 승인(D1~D9 추천안) · 작업 브랜치 `improve-v10` 구현(9절, 검증용 `1.13.0-rc.1` — 꼬리표는 항목 오른쪽 아래) → **`v1.13.0` main 반영(2026-11-04)** · 시안 `docs/mockups/1104v10/` |
  | `improve-1104v11-spec.md` | 개선 v11: 상단 아이콘·업무/태그 팝업, 마감일 컬러칩, 메모 글자색 팔레트, Markdown 텍스트/링크 드롭 — 승인·구현 `design-renewal-v2` → **`v1.14.0` main 반영(2026-11-04)**, 검증 기록 9절 · 시안/실제 화면 `docs/mockups/1104v11/` |
  | `universe-renewal-v2-spec.md` | Universe 개편 A안: 독립 다크 지도·다이나믹 3D/정적 2D·줌 전환·접이식 필터/상세 — 2026-11-05 승인, 작업 브랜치 `universe-renewal-v2` 구현 |
  | `improve-1105v12-spec.md` | 개선 v12: 항목별 모노그램 완료/취소·본문 취소선·완료 묶음 가져오기 제외·여백·직각 글자색 A안. 일반 완료의 원래 중요 표시 보존을 위한 구조 v14, `improve-v12` RC2 검증 → **`v1.16.0` main 반영(2026-11-05)** |
  | `improve-1105v13-spec.md` | 개선 v13: 백업 생성 앱/실제 구조 버전·이력/복원 호환성·기간/용량 보관·정리 미리보기. 2026-11-05 A안 승인, `improve-v13` RC1 검증 → `v1.17.0` main 반영, 일지 구조 v14 유지 |
  | `improve-1106v14-spec.md` | 개선 v14: 객체 본문 그룹 이동·선택 외곽, 업무 타임라인/활동 아이콘·위계·구분선·유동 폭 — A안 승인, `improve-v14` RC1 → `v1.18.0` main 반영 |
  | `improve-1106v16-spec.md` | 개선 v16: 날짜 복제·공유 메모/Cabinet 연결·이전 내역 연결 가져오기·인사이트 열 너비·동일 폭 기록 일수·유동 날짜 격자. A안 승인, `improve-v16` RC2 검증 후 **1.19.0 main 반영 승인**·구조 v15 |
  | `features/` | 현재 Feature List 정본·고정 ID·도입/개선/제거 이력·제품/배포 프로필·버전 스냅샷·검토용 Excel. `scripts/features/generate.mjs build`/`check`, v1.18.1부터 앱 버전/기능 변경과 함께 갱신 |
  | `guide/` | **빠른 이용 가이드 원본**(장면별 `NN-이름.md` 14 + 부록 · `map.md` 기능 ↔ 장면 대응표·기준 판·갱신일) → `node scripts/guide/guide.mjs build`·`pdf`·`shots`가 소개 사이트 `site/guide/`(HTML·PDF·스크린샷) 생성, CI `guide.mjs check` |
  | `brand-spec.md` | 앱 아이콘(노트·책갈피, 작은 판)·워드마크(그로테스크 + 손글씨 Journey, SVG 도형) — 생성 도구 `scripts/brand/` |
  | `wireframes/` | 주간 보드·첫 실행/연간 보기·인사이트·스플래시 와이어프레임(svg)·스플래시 창 화면(png) |
  | `samples/*.xlsx` | 엑셀 내보내기 양식 샘플 · 기존 일지 가져오기 양식 샘플(가상 데이터) |
  | `project-plan.md` | 마일스톤 I-M0~M5·관문 G1/G2 |
  | `i-m1-plan.md` · `i-m2-plan.md` · `i-m3-plan.md` | 마일스톤별 세션 계획(I-M1 완료, I-M2 주간 요약·엑셀, I-M3 기존 일지 가져오기 + 시각화) |
  | `m1-check.md` · `g2-log.md` | 회사 PC 확인표(I-M1 v0.1.0 · I-M2 v0.2.0 7-2절 · 메모 7-3 · 가져오기 7-4 · 개선 U1 7-5 · U2 7-6 · U3 7-7 · U4 7-8 · V1 7-9 · V2 7-10 · V3 7-11 · M3-S1 7-12 · M3-S2 7-13 · 관계선 7-14 · 다중 연결 7-15 · 개선 v3 W1 7-16 · 스냅샷 7-17 · 완료 뱃지 7-18 · 새 판 설치 7-19 · 설정·테마 7-20 · 가져오기 다듬기 7-21 · 시그니처 테마 7-22 · 최적화·복원 7-23 · 정식 릴리스 준비 7-24 · 릴리스 후 개선 7-25 · 검색 7-26 · 휴일 7-27 · 마크다운 7-28 · Cabinet 7-29 · Cabinet 다듬기 7-30 · v7 개선 7-31 · macOS 첫 판 7-32 · v8 개선 7-33 · v9 개선 7-34 · 워크스페이스 7-35 · 전환 무결성 7-36 · Universe UV1 7-37 · UV2 직접 연결 7-38 · UV3 지식 카드 7-39 · UV4 근거 묶음 7-40 · v10 마감일 7-41 · v20 업무노트·표·새 판 확인 7-43 · v21 칸반 보드 7-44 · v22 호환 차단·칸반 다듬기 7-45 · v23 칸반 순서·아이콘 7-46 · 기능 둘러보기 7-57 · 온라인 새 판 확인·코칭 안내 7-58) · ◆G2 실사용 마찰 기록 양식 |
- **스펙과 다르게 구현해야 하면** 먼저 사용자에게 묻고, 확정되면 같은 작업 안에서 `docs/` 스펙도 함께 갱신한다(스펙이 정본).

## 2. 기술 스택
| 영역 | 선택 |
|---|---|
| 껍데기 | **Tauri v2**, 윈도우 = NSIS **per-user**(`bundle.windows.nsis.installMode = "currentUser"`), WebView2 `embedBootstrapper`(예비: `offlineInstaller` 수동 빌드) · 맥 = 유니버설 DMG(`tauri.macos.conf.json`, 애드혹 서명, macOS 13+, `Info.plist` 한국어·폴더 접근 이유) |
| 화면 | React 18 + Vite + TypeScript(strict) |
| 상태 | Zustand(화면 상태) — 영속 데이터는 항상 저장소 경유 |
| 스타일 | CSS Modules + `src/shared/tokens.css` 디자인 토큰(라이트/다크) |
| 저장 | SQLite. 실앱 `tauri-plugin-sql` / 개발·테스트 **sql.js(SQLite WASM)** — **같은 스키마·마이그레이션 SQL** |
| 날짜 | date-fns(ISO 주차 함수) — 주차 계산은 `src/domain/week.ts` 한 곳 |
| 엑셀 | ExcelJS |
| 차트 | 직접 SVG + d3-scale/d3-array |
| Tauri 플러그인 | sql · dialog(폴더 선택·저장) · fs(저장 폴더 범위만) · clipboard-manager · single-instance · opener(폴더 열기) · window-state |
| 테스트 | Vitest(+Testing Library), Playwright(브라우저 모드 E2E·스크린샷 — Chromium 기준 + WebKit 보험) |
| 품질 | ESLint + Prettier, `tsc --noEmit` |
| CI | GitHub Actions: `ci.yml`(ubuntu: lint·typecheck·test·e2e + 웹 서비스 `web-service`: `web/` 빌드·게이트웨이 SQL·동기화 RPC·`web/w1.test.mjs`, 폐기용 Postgres 서비스 + macos: Rust `cargo test`) / `build-desktop.yml`(windows-latest NSIS · macos-latest 유니버설 DMG 나란히 → main은 **둘 다 성공해야** `v<버전>` 릴리스 한 번에 생성·갱신, `SHA256SUMS.txt` 합침 — 0.x는 사전 릴리스, 1.0.0 이상 정식 판은 정식 릴리스, 윈도우 오프라인 설치판은 요청할 때만 수동 실행) · `build-preview.yml`(v2-design 전용 Connected Preview 검증 설치 파일 — 산출물만, 릴리스 권한 없음, docs/v2-design/78) |

## 3. 디렉토리 구조
```
src/
  domain/     week.ts · categories.ts(활성 계산) · nudge.ts(무기록 판정) · aggregate.ts(자동 집계) · insights.ts
              → 순수 함수만. UI·저장소·플랫폼 import 금지
  data/       driver.ts(SqlDriver) · drivers/tauriSql.ts · drivers/sqlJs.ts · repository.ts · migrations/0001_init.sql …
  export/     excel.ts · filename.ts · importTemplate.ts(가져오기 양식)
  import/     readTable.ts(가져올 엑셀·CSV·붙여넣은 글 읽기 — 읽기만)
  platform/   index.ts(인터페이스) · tauri.ts · browser.ts · fakeFs.ts(브라우저 모드 가짜 폴더)   ← 폴더 선택·설정·백업 파일·OneDrive 감지
  ui/         board/ · summary/ · insights/ · settings/ · first-run/ · common/
  shared/     strings.ts(UI 문자열 SSOT) · tokens.css · palette.ts(c1~c8)
src-tauri/    얇은 껍데기: 플러그인 등록·설정·CSP + 최소 명령(db_batch.rs 트랜잭션, files.rs 파일·설정). 업무 로직 금지
tests/        unit/ · e2e/
fixtures/     sample-*.json — 가상 업무 기록만
```

## 4. 이 프로젝트 고유 규칙

### 로컬 모델 영구 유지·온라인 사본 이관 원칙 (2026-11-10 사용자 지시)
- **로컬 전용 모델은 사용자가 명시적으로 포기하기 전까지 영구 유지한다.** V2/온라인 출시를 이유로 폐기·유지보수 종료·로그인 강제·자동 온라인 전환하지 않는다. 온라인 기능을 위해 전환하지 않은 기존 워크스페이스의 DB/이미지/백업 구조를 변경하지 않는다.
- 온라인 마이그레이션은 원본을 보존하고 **별도 ID·위치의 새 온라인 워크스페이스를 복제 생성**한다. 원본 로컬 DB의 이미지 행/파일/백업/설정은 추출·업로드 성공 후에도 삭제하거나 온라인 형식으로 덮어쓰지 않는다. 실패/취소와 무관하게 원본은 계속 사용할 수 있어야 한다.
- **이번 ‘이미지 중복 저장 방지’의 핵심은 온라인 DB와 Blob 간 이중 저장 금지다.** 온라인용 DB/문서 JSON/outbox/inbox/change log/conflict/snapshot에는 이미지 binary/base64/data URL을 저장하지 않고 ID/hash/권한/크기/Blob 참조만 저장한다. 본문/썸네일 모두 대상이다. 로컬 원본 보존과 온라인 공간의 DB 밖 오프라인 파일/캐시는 이 규칙에 위배되지 않는다.
- 이미지끼리 해시가 같을 때 Blob 실물을 공유하는 dedup는 별도 최적화다. 이를 DB/Blob 이중 저장 금지의 대체 구현으로 보고하지 않는다. 예전 BLOB 포함 보존/모형 DB는 최종 온라인 DB로 배포/업로드하지 않는다.
- 온라인 설치물은 RC를 포함해 기존 로컬판이 조회하는 GitHub Releases 피드에 게시하지 않는다. 별도 앱 식별자만으로 고정 config 폴더/업데이트 피드가 분리되지 않으므로 실제 설정/설치/업데이트 경계를 검증한다. 후보 프로필/릴리스 경로 미확정 상태에서는 온라인판 게시를 비활성으로 유지한다.
- 새 온라인 사본에서만 이미지 분리·참조 변환·Blob 업로드/전체 검증 후 활성화한다. 확인되지 않은 이미지/참조는 생략하지 않고 중단한다. 기존 로컬 DB migration 수정 금지. 상세 정본은 `docs/v2-design/56-local-permanence-copy-migration.md`다.

### 4-1. 외부 통신 0 (제품의 존재 이유)
- 앱 코드에서 외부 호스트로 가는 `fetch`·XHR·WebSocket·이미지/폰트 CDN 로드를 **넣지 않는다**. 본문 글꼴은 **Pretendard Variable**(SIL OFL 1.1) — npm `pretendard`(버전 고정)의 공식 woff2를 **수정 없이** 번들한다(`src/shared/fonts.css`, 라이선스 `public/licenses/`). OFL 예약 글꼴 이름 조항 때문에 글자 잘라내기 등 파일 수정 금지. 기본 글자 크기 14px(`--fs-md`). **시그니처 테마만** 고운돋움 Regular(SIL OFL 1.1, `src/shared/fonts/GowunDodum-Regular.woff2` 한글 전체 · 라이선스 `public/licenses/GowunDodum-OFL-1.1.txt`, 굵기 400 하나 → `--fw-bold: 400` + `font-synthesis: none`) — 라이트·다크는 Pretendard(design-renewal-v1 3절 A안, 2026-10-28 사용자 확정).
- Tauri CSP: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src ipc: http://ipc.localhost; img-src 'self' data:; style-src 'self' 'unsafe-inline'`(`wasm-unsafe-eval` = 온라인 공간 이 기기 사본 sql.js, G-D9 2026-11-20 — 외부 주소 아님). 외부 도메인을 CSP에 추가하는 변경은 **사용자 승인 필수**.
- 자동 업데이트 플러그인(tauri updater)·텔레메트리·오류 리포팅 SDK·분석 도구 금지.
- **새 판 확인·설치 예외(v0.2.19, 2026-10-27 사용자 승인, improve-1027v4-spec 1절 B안)**: 인터넷에 나가는 곳은 Rust `src-tauri/src/update.rs` **하나** — GitHub Releases(이 저장소)의 판 목록·설치 파일·`SHA256SUMS.txt`만, **앱을 켤 때 1번 + 설정 [업데이트 확인]** 때만. 판 목록이 한도 초과(403/429)일 때만 같은 저장소 `https://github.com/chs2147/work-journey-board/releases/latest`의 이동 주소(Location)에서 판 번호만 읽는다(2026-11-09 사용자 승인, improve-v20-spec 6-2 D8 — 리디렉션 따라가지 않음, 설치는 SHA256 확인 그대로). 판 목록은 ETag 캐시(`updates/releases-cache.json`)로 묻는다. 받은 설치 파일은 SHA256 확인 → 일지 자동 백업(`_pre-update`) → 실행(맥은 DMG를 열어 앱 번들 교체 — 4-3 앱 번들 예외, 1.6.0). 웹 화면 CSP(`connect-src`)는 그대로, 기록·메모 등 사용자 데이터는 보내지 않는다. 주소·시점을 넓히려면 사용자 승인.
- **온라인 기능 예외(G-9, 2026-11-20 사용자 승인, docs/v2-design/97·98·103·104)**: 정식판에 온라인 공간(선택 기능)이 들어간다. 나가는 곳은 Rust `online.rs`·`migration.rs`·`space_sync.rs`가 **운영 프로젝트(`hutqsfftioxtredcjhsy`) 인증·`wjb-gateway` 경로만**(서버 표 `online.rs` `server_for` — 정식판 = 운영, DEV·Preview = 개발, 섞이지 않음), **사용자가 로그인한 뒤에만**. 로그인하지 않으면 지금처럼 아무것도 보내지 않는다. 웹 화면 CSP `connect-src`는 그대로. 주소·시점을 넓히려면 사용자 승인.
- **링크 열기(v0.2.8, 2026-10-26 사용자 확정, improve-1026-spec 9·13절)**: 기록·메모 속 http/https 주소는 `Ctrl+클릭`·↗로 **OS 기본 브라우저에 넘길 뿐** 앱은 접속하지 않는다 — `Platform.openUrl` → Rust `open_url`(files.rs, http/https만 재검사 + cargo test). 링크 카드는 사용자가 쓴 제목·메모만(사이트 미리보기 B안은 하지 않음). 이 규칙을 넓히려면 사용자 승인.
- 새 의존성 추가 시 런타임 네트워크 호출 여부를 확인하고 PR/커밋 설명에 적는다.
- **홍보 문구(2026-11-02 사용자 지시)**: README·소개 사이트·공유 미리보기 그림·릴리스 소개 등에서 기능·특징을 강조할 때 "외부 통신 0"을 **내세우지 않는다**(구현 규칙은 그대로 지킨다). 개인정보 안내에서 사실을 짧게 적는 것은 괜찮다.
- AI API 모드(③)는 M4 이후 별도 승인 단계에서만 다룬다(그 전까지 코드 경로 없음). 클립보드 다리는 네트워크를 쓰지 않는다.

### UI 강조 띠 규칙 (2026-11-05 사용자 지시)
- **모든 띠 디자인에 둥근 모서리 금지**. 세로 레일·가로 색상선·선택/중요/날짜 강조 배경 띠·색상칩의 표시선은 모서리와 접점 모두 직각으로 만든다. 강조 면의 오른쪽 곡률 유지 예외도 폐지한다.
- 버튼/컨테이너의 둥근 외곽이 띠를 휘게 자르지 않게 한다. 일반 버튼·배지·색 점·차트 곡선은 띠와 구분한다. 기존 UI 적용 범위·구현 기록은 `docs/improve-1105v12-spec.md`(승인·작업 브랜치 구현).

### 한국어 답변 (2026-11-13 사용자 지시, 공통 규칙 8절)
- 결과 보고·진행 안내·질문은 **한국어로만** 쓴다 — 영어 문장 금지. 코드·명령·파일 경로·식별자·제품/도구 이름·원문 오류 메시지만 원문 표기, 설명은 한국어로. 존댓말.

### 부연 설명 레이블 금지 (2026-11-13 사용자 지시, 공통 규칙)
- 사용자가 따로 요청하지 않는 한 기능 옆에 그 기능을 풀어 설명하는 부연 설명 레이블(예: "정하면 ★ 함께", "15분 단위", "이름에 맞춰 추천", "ⓘ 한 줄 = …")을 붙이지 않는다. 기능 이름·값·상태 표시(예: "카드 2", "카드 3장 추가")는 설명 레이블이 아니다. 필요한 설명은 툴팁(`title`)·이용 가이드·릴리스 노트로.

### 신기능 코칭 동반 (2026-11-25 사용자 지시, 정본 `docs/coaching-spec.md` 8절)
- 새 기능을 설계할 때 **코칭(앱 안 기능 둘러보기) 필요 여부**를 설계 문서의 결정 항목에 늘 넣는다 — "코칭: T4에 1단계 추가" 또는 "필요 없음 — 이유".
- 필요하다고 판단하면 **기능이 확정된 뒤 단계**(승인·구현 후, main 반영 전)에서 같은 작업 브랜치에 코칭 콘텐츠를 구현한다: 투어 단계 추가 또는 새 투어, 투어 콘텐츠 판 올림(코칭 메뉴 "새 단계" 표시), 대상 표식, 시험 갱신.
- 판올림 릴리스 노트에 코칭 변경(바뀐 투어 또는 "변경 없음")을 적는다(형식은 coaching-spec D10 확정을 따른다).

### 새 텍스트 영역 정렬 규칙 (2026-11-06 사용자 지시)
- 새 안내·상태·오류 등 텍스트 표시 영역은 기존 화면의 제목/본문/설정 행 기준선과 좌우 여백을 먼저 확인하고 같은 디자인 토큰·공용 컨테이너로 맞춘다. 카드 안에 여백 없는 텍스트 블록을 직접 추가하지 않는다.
- 설정 카드의 추가 안내는 `SettingsCard.CardMessage`를 사용한다. 제목·설정 행·메시지는 `--settings-card-inset`을 공유한다. 기본 안내뿐 아니라 조건부 경고·처리 이력도 같은 외곽 기준선을 지킨다.
- 넓은/좁은 화면과 테마별로 줄바꿈·수평 넘침·정렬을 실제 화면에서 확인한다.

### 4-2. 실제 업무 기록 금지
- 저장소·테스트·스크린샷·이슈·커밋 메시지에 **실제 업무 내용을 넣지 않는다**. 테스트·시연은 `fixtures/`의 가상 샘플만.
- `.gitignore`에 `*.db`, `*.db-journal`, `backups/`, `exports/`, `*.xlsx`(`fixtures/`·`docs/samples/`는 예외로 명시) 포함.

### 4-3. 데이터 파일 안전
- 영속 데이터 접근은 **`JournalRepository` → `SqlDriver`** 경로만. UI·domain에서 SQL 직접 실행 금지.
- 사용자 폴더의 파일을 지우는 코드는 **`src/data/backup.ts`의 가드 함수 1곳뿐**이며, data-spec 7-2절의 일일·월간 패턴과 앱이 만든 임시 사본(`*.db.tmp`)만 삭제한다. 실앱에서는 Rust `fs_remove_backup`·`fs_rename_backup`(src-tauri/src/files.rs)이 같은 패턴을 **한 번 더** 검사한다 — 두 곳의 규칙을 함께 바꾸고, 패턴 외 파일 보존 테스트(TS 단위·Rust `cargo test`)를 반드시 통과.
- 사용자 폴더에 쓰는 동작은 `Platform`(src/platform/) 인터페이스로만 한다. 덮어쓰기는 백업 사본 이름 바꾸기와 설정 파일 쓰기뿐이고, 일지 파일·다른 파일은 덮어쓰지 않는다(옮기기는 대상에 일지가 있으면 실패).
- **내보내기 파일 예외(2026-10-24 사용자 확정, i-m2-plan 6절 #5)**: 엑셀(`.xlsx`)은 **사용자가 저장 대화상자에서 고른 경로**에만 쓰고, 같은 이름이 있으면 윈도우 대화상자의 덮어쓰기 확인을 따른다. 확장자 `.xlsx` 외, 저장 폴더의 일지 파일, `backups\` 안은 거부 — Rust 쓰기 명령에서도 한 번 더 검사한다.
  - **주간 메모 이미지 저장(2026-10-25 사용자 확정, weekly-note-spec 11절 #3)**: 메모 이미지 상자의 [이미지로 저장…]도 같은 규칙으로 `.png`·`.jpg`·`.jpeg`를 허용한다(improve-v30, 2026-12-09 사용자 지시 — 스냅샷은 `.png`·`.webp`)(저장 대화상자에서 고른 경로만, 일지 파일·`backups\` 거부, Rust 재검사). 메모 이미지 자체는 일지 파일 안(`note_asset`)에 저장하고 사용자 폴더에 따로 두지 않는다. 구현: `Platform.writeExport`(src/platform) + Rust `export_write`의 `EXPORT_EXTS`(v0.2.2).
  - **메모 보드 스냅샷(2026-10-27 사용자 확정, improve-1027v3-spec 1절)**: [PNG 그림으로 저장…]도 같은 길(`.png`·`.webp`, 새 Rust 명령 없음). 그림은 `src/export/noteSnapshot.ts`가 메모 문서로 직접 그린다(화면 캡처·외부 글꼴 없음). [그림으로 복사]는 `navigator.clipboard.write`(네트워크 없음)(v0.2.17).
  - **Universe 근거 묶음(2026-11-04, universe-spec 15절 UV4)**: [Markdown으로 저장…]은 저장 대화상자에서 고른 경로의 `.md` 하나만(메모 보드 마크다운과 같은 `exportPathProblem` + Rust `export_write` 재검사, 새 Rust 명령 없음). 사내 AI에 접속·전송하지 않는다 — 클립보드·파일까지.
  - **메모 보드 마크다운(2026-11-01 사용자 승인, features-1102-spec F4)**: [마크다운으로 내보내기…]는 저장 대화상자에서 고른 경로에 `.md` 하나 + 같은 이름 `<문서 이름>_images` 폴더(없으면 한 단계만 만듦) 안 원본 이미지(`.png`·`.webp`·`.jpg`·`.jpeg`·`.gif` — 이 폴더 안에서만)를 쓴다. 일지 파일·`backups\` 거부, Rust `export_write`의 `EXPORT_EXTS`·`MD_IMAGE_EXTS` 재검사 + `cargo test`. 변환은 `src/export/noteMarkdown.ts`(순수 함수·골든 테스트).
- **Cabinet 폴더 읽기·열기(2026-11-01 사용자 승인, features-1102-spec F5)**: 사용자가 등록한 작업 폴더(일지 `cabinet_item`)와 그 하위만 **목록 읽기(이름·종류·크기·수정 시각)·OS 기본 앱으로 열기·탐색기에서 보기**. 파일 내용을 읽지 않고(끌어 놓은 `.lnk` 바로 가기는 대상 경로만 읽음 — `cabinet_resolve_shortcut`), **지우기·이름 바꾸기·옮기기·복사 없음**. Rust `src-tauri/src/cabinet.rs`가 메인 창이 알려 준 등록 폴더 목록으로 매번 재검사(상대 경로·`..` 거부 → 정규화 후 접두어 비교, `cargo test`). 폴더 창·Cabinet 창은 별도 OS 창(`folder-*`·`cabinet`, `capabilities/folder.json`·`cabinet.json` — DB·네트워크 권한 없음, Cabinet 창의 등록·고치기는 메인 창 저장소에 허용 목록 메서드로만 부탁). 끌어 놓은 폴더 경로는 메인 창·Cabinet 창 WebView2 `postMessageWithAdditionalObjects` 다리(A안, 창마다 한 번)로만 받는다. 링크 항목은 링크 열기 규칙(4-1) 그대로 — 제목은 끌어 놓을 때 브라우저가 준 것만, 앱이 사이트에 접속해 읽지 않음. 범위를 넓히려면 사용자 승인.
- **맥 앱 번들 교체(v1.6.0, 2026-11-02 사용자 승인, macos-spec 3-5 D7)**: 맥 업데이트는 받은 DMG를 읽기 전용으로 열어 지금 실행 중인 `…/X.app`을 바꾼다 — 옆에 `X.app.new`로 복사 → 지금 것을 `X.app.old`로 → `.new`를 원래 이름으로 → `.old` 지움. 지울 수 있는 것은 **지금 번들 바로 옆의 `X.app.new`·`X.app.old` 둘뿐**(Rust `update.rs` `removable_leftover` + `cargo test`), 앱 이동 보호(임시 위치)·디스크 이미지 안 실행은 거부, 쓸 권한이 없으면 DMG를 Finder로 열어 주고 사용자가 직접 바꾼다. 사용자 폴더·일지는 건드리지 않는다.
- **Cabinet 맥 끌어 놓기(v1.6.0, macos-spec 3-4)**: 맥(WKWebView)은 놓은 File에 경로가 없어, 놓은 직후 끌기 붙임판(`NSPasteboardNameDrag`)의 **파일 경로만** 읽는다(`cabinet_drag_paths` — 놓은 이름과 같은 것만, Finder 가상본은 대상 경로로). 파일 내용은 읽지 않는다. Tauri 기본 끌어 놓기(`dragDropEnabled`)는 맥에서 화면 안 끌기까지 막아 쓰지 않는다.
- **기존 일지 가져오기(v0.2.4, i-m3-plan 3-9)**: 가져올 파일·붙여넣은 글은 **읽기만**(웹 표준 파일 선택, 새 Rust 명령 없음). 쓰기 직전 `_pre-import` 자동 백업 → `JournalRepository.applyImport` 한 batch. 덮어쓰기는 일지 안의 행을 바꾸는 것(사용자 폴더 파일 삭제 아님)이며 되돌리기 자료(`import_batch.undo_json`)를 함께 남긴다.
- **백업에서 복원(v0.4.0, 2026-11-01 사용자 승인, optimize-1031-plan O5)**: 일지 파일을 바꾸는 유일한 예외. 일지가 닫힌 상태에서 ① 지금 일지를 `backups\work-journey_<시각>_before-restore.db`로 **옮겨 보존** ② 고른 백업을 일지 이름으로 **새 파일 복사**(②가 실패하면 ① 되돌림). 지우는 파일은 없다. TS `restoreFromBackup`(session.ts, 이름 규칙 `backup.ts` `isRestorableName`·`isBeforeRestoreName`) + Rust `restore_journal`(files.rs, 이름·경로 재검사 + `cargo test`) — 두 곳의 규칙을 함께 바꾼다.
- **보조 백업 위치(v0.4.0, optimize-1031-plan B6)**: 이 PC 설정 `config.json` `backupMirror`(기본 없음) 폴더에 일일 사본 쓰기·롤링(최근 3개) — 지우는 것은 그 폴더의 일일 패턴 파일뿐(같은 `removeGuarded`·Rust 가드). 저장 폴더·`backups\`는 고를 수 없다.
- **워크스페이스(v1.8.0, 2026-11-03 사용자 승인, multi-board-spec)**: 공간마다 폴더·일지 파일 1개(데이터 = 공간마다 파일 1개). 목록은 이 PC `config.json` `workspaces[]`(정본 이름·색·아이콘은 각 일지 `settings.workspace`), 지금 연 공간 = `dataDir`. 새 공간 = 고른 폴더를 만들고(없으면 한 단계) 새 일지 생성. [목록에서 빼기]는 **설정 목록에서만** — 폴더·일지 파일은 지우지 않는다. 다른 공간 일지는 업데이트 전 백업 때만 잠깐 열어 그 폴더 `backups`에 `_pre-update` 사본을 쓴다. Rust `export_write`는 등록된 모든 공간의 `backups`를 거부한다(`cargo test`).
- 여러 문장을 묶는 쓰기는 **`SqlDriver.batch`로만** 한다. `BEGIN`/`COMMIT`을 `execute`로 따로 보내지 않는다(실앱 연결 풀 문제, data-spec 8-1).
- 스키마 변경 = 새 마이그레이션 파일(전진 전용) + **마이그레이션 직전 자동 백업** + fixture DB 왕복 테스트. 기존 마이그레이션 파일 수정 금지.
- `PRAGMA journal_mode=DELETE` 유지(WAL 금지 — 데이터 = 파일 1개 원칙).

### 4-4. 도메인 규칙의 단일 출처
- 주차: `domain/week.ts`만. SQL `strftime('%W')` 금지.
- 카테고리 활성·무기록 판정·자동 집계 포맷은 각 domain 모듈만 — 엑셀·시각화·패널이 같은 함수를 재사용.
- 자동 집계는 output-spec 2-2절 샘플과 **문자 단위 골든 테스트**로 고정.

### 4-5. 얇은 Tauri 껍데기
- 기능의 80~90%는 **브라우저 모드(`npm run dev`, sql.js + 샘플 시드)** 에서 개발·테스트한다(클라우드 리눅스 세션 전제).
- 플랫폼 차이는 `src/platform/`의 인터페이스 뒤로만. Rust 코드는 플러그인 등록·설정 위주, 커맨드가 필요하면 최소한으로.
- **하나의 원본, 두 플랫폼(macos-spec, 2026-11-02 사용자 지시)**: 기능은 한 번 구현해 윈도우·맥이 같은 판·같은 기능으로 나간다(플랫폼별 브랜치·판 번호 없음). 윈도우·맥 차이는 **네 곳에만** 둔다 — ① `src/platform/`(TS) ② `src-tauri/src/`의 `#[cfg(windows)]`·`#[cfg(target_os = "macos")]` ③ `tauri.macos.conf.json`·`Info.plist` ④ 문구 표기 `src/shared/platformText.ts`(문구는 `strings.ts` 한 벌 = 윈도우 표기, 맥에서 `⌘`·`⌥`·Finder로 자동 변환 — 단위 테스트가 변환 뒤 윈도우 표기가 남지 않는지 본다). 화면 코드에서 OS로 동작을 가르지 않는다(예외: 맥 ⌥ 단축키 조합 판정 `ui/board/helpers.ts` 한 곳). 브라우저 모드 `?os=mac` = 맥 표기.
- **실기 확인 항목**(마일스톤마다): 윈도우 = 회사 PC(설치·실행, 폴더 선택 대화상자, OneDrive 경로 감지, 파일 저장·백업, WebView2 화면, 엑셀 열기) · 맥 = 사용자 MacBook Pro M4 Pro(설치·첫 실행 안내, 한글 입력·⌥ 단축키, Cabinet 끌어 놓기, 메뉴·⌘Q 종료, DMG 업데이트) — `m1-check.md` 7-32.

### 4-6. 입력 UX 우선
- 매일 기록이 **2분 이내**여야 한다(◆G2). 키보드만으로 오늘 칸 기록이 끝나야 하며, 입력 지연·포커스 이탈·저장 실패는 최우선 버그.
- 단축키 표(`docs/overview.md` 10-3절)를 바꾸면 화면 도움말과 그 표를 함께 갱신.

### 4-7. 일지 전환 무결성 (재발 방지, v1.8.1 — multi-board-spec 14절)
> 1.8.0 결함: 공간을 바꾼 직후 메모 정리가 "이전 공간의 문서"로 "새 공간의 이미지"를 지웠다. 화면 저장소가 이전 일지 상태를 든 채 새 일지에 쓰면 데이터가 사라진다. 아래는 워크스페이스·Universe 등 **일지가 둘 이상 오가는 모든 기능**에 적용한다.
- **일지를 바꾸는 길은 한 순서만**: `flushPending` → `finishNote` → (종료 백업) → `detachAll()` → 이전 드라이버 닫기 → `activate`. 공간 전환·저장 위치 바꾸기·옮기기·복원·파손 화면·Universe [그 공간에서 열기] 모두 `appController`의 이 길을 쓴다 — 새 길을 만들지 말고 `switchWorkspace`·`closeCurrent`를 재사용한다.
- **모듈 상태를 두는 화면 저장소는 `detachX()` 필수**: 일지에서 읽은 데이터·예약 저장 타이머·실행 취소 기록·캐시·구독을 가진 저장소(`boardStore`·`summaryStore`·`noteStore`·`insightsStore`·`universeStore`·새 저장소)는 그것을 모두 비우는 `detachX()`를 만들고 `appController.detachAll()`에 등록한다(appController를 가져다 쓰는 저장소는 `onDetach(detachX)`로 등록 — 가져오기 고리 없이). 끊긴 동안(`repo === null`)에는 예약 저장을 받지 않는다.
- **쓰기·지우기는 읽어 온 그 일지에만**: 데이터를 읽을 때 저장소를 함께 기억하고(`noteStore`의 `docRepo` 패턴), 저장·정리는 그 저장소로 한다. `await` 뒤에는 저장소가 그대로인지 확인하고 아니면 결과를 버린다. 지우는 동작(`pruneNoteAssets`처럼 "목록에 없는 것을 지움")은 **같은 일지에서 읽은 목록** 기준으로만 계산한다.
- **다른 공간 읽기는 읽기 전용 임시 저장소로만**: Universe 등은 다른 일지를 열어 읽고 바로 닫는다. 화면 저장소의 `repo`에 연결하지 않고, 그 일지에 쓰지 않는다.
- **시험**: 일지 데이터를 다루는 기능을 더하거나 바꾸면 `tests/e2e/workspace-integrity.spec.ts`에 "넣기 → 공간 오가기(3번 이상) → 그대로" 시나리오를 더한다. 화면만이 아니라 저장소 개수(`__wjbApp`)도 확인한다. 확인표에도 전환 무결성 항목을 둔다(`m1-check.md` 7-36 형식).

### 4-8. 정식판·DEV 검증판 운영 정책 (2026-11-14 사용자 확정, 정본 `docs/release-channel-spec.md`)
- **정식판 = `main` 빌드만.** 1.50.0 Open Beta부터 기본 Work Journey Board 앱에서 로컬 일지와 운영 서버의 온라인 공간을 연다. 작업 브랜치의 실기 검증은 `build-desktop.yml`이 만드는 **DEV 검증판** 하나로 로컬 일지와 개발 서버의 온라인 공간을 확인한다(`--features dev-channel` + `src-tauri/tauri.dev.conf.json`, 앱 ID `com.chs2147.workjourneyboard.dev`·이름 "Work Journey Board DEV"·실행 파일 `work-journey-board-dev`·설정 폴더 `WorkJourneyBoardDev`). Connected Preview는 V2 개발 이력에 해당한다(V2 78문서).
- 비공식 판은 **정식판과 별도의 앱으로 설치·제거**되고, 정식판의 설정(`WorkJourneyBoard\config.json`)·일지를 **읽지도 쓰지도 않는다**. 업데이트 확인 꺼짐, 릴리스·기존 업데이트 피드에 올리지 않음(Actions 산출물만). 환경변수가 필요하면 `WJB_DEV_*`·`WJB_PREVIEW_*` 전용 이름만.
- DEV는 **DEV 일지만**: DEV가 만든·복제한 폴더의 표시 파일 `.wjb-dev-journal`. 정식 일지(표시 없음)는 화면(`openJournalAt` 첫 단계)과 Rust(`dev_guard.rs` — `db_batch`·백업·복원·내보내기)에서 이중으로 거절한다. 설치(판)마다 일지를 묻는다 — 빈 일지(기본)·가상 샘플·정식 일지 복제(원본 읽기만).
- 비공식 판은 상단 타이틀 줄 주황 띠 + **DEV** 배지(`html[data-channel="dev"]`), **설치·실행 아이콘도 정식판과 다르게**(주황 바탕 + DEV 띠, `src-tauri/icons-dev/`, 2026-11-15 사용자 지시 — 앱 안 그림은 그대로 가능). 정식판 앱 ID·설정 폴더는 이 정책 전과 같아야 한다. 정식판 명령 목록 = 예전 로컬 명령 + 온라인 명령(G-9, 2026-11-20 — docs/v2-design/98 4절), 화면은 로그인 전 설정 › 계정·[온라인 로그인…]만 더해짐(`appProfile`·`devChannel` 단위 시험, Rust `profile.rs` 시험이 고정).
- 이 정책을 바꾸거나 정식판 동작에 영향을 주는 변경은 사용자 승인. 새 비공식 판 종류를 만들 때도 같은 조건(별도 앱·설정·일지)을 먼저 갖춘다.

### 4-9. 데스크탑·웹 개선 동기화 (2026-12-01 사용자 확정, 정본 `docs/channel-sync-policy.md`)
- 개선마다 설계 결정 항목에 **채널 분류**(공통 C / 서버 계약 S / 데스크탑 전용 D / 웹 전용 W)·다른 채널 대응(동시 / 후속(판·기한) / 제외(이유))·서버 계약 영향·공유 코드 영향·안내(데스크탑 코칭·가이드, 웹 가이드)를 넣는다. 온라인에 저장되는 값을 새로 쓰거나 다르게 해석하면 한 채널만 쓰더라도 S.
- 공통 개선은 **같은 판 동시 반영**이 기본, 후속은 다음 부 판(minor)까지·설계 문서와 `web-service-v1-feature-scope.md`에 기록(D3). **일지 구조를 올리는 판은 서버 RPC(`sourceSchema`)·웹·데스크탑을 같은 판에** 반영한다(D6).
- 서버 계약은 전진 호환만(직전 데스크탑 판·직전 웹 배포 지원, 필드 추가만). 배포 순서 = 서버 SQL(개발 → 운영) → 웹 → 데스크탑, 되돌리기는 웹만.
- 웹이 가져다 쓰는 공유 코드(`src/domain`·`src/export`·`src/shared` 자산·`poc/v2-sync`·`poc/v2-migration` 명령 등, 목록은 정본 1절)를 바꾸면 CI `web`과 `web-service`가 둘 다 통과해야 한다. 같은 규칙을 웹에 다시 구현하지 않는다.
- 판 번호는 두 채널 공통 semver 하나, 웹만 바뀌어도 패치 판을 올린다(D2). 릴리스 노트 **`## 채널`** 절(항목별 공통·데스크탑·웹) — 1.56.0부터 `release-notes.mjs check`가 막는다.
- **UX/UI 개선은 채널별 디자인 리소스만**(2026-12-01 사용자 지시, 정본 5-1절): 웹 개선은 `web/` 디자인 리소스만, 데스크탑 개선은 `src/ui/**`·데스크탑 토큰만 고치고 상대 채널 화면이 바뀌지 않게 한다. 업무 색·공간/섹션 아이콘·글꼴·`strings.ts`는 공통(C). 웹은 데스크탑 토큰을 **고정 사본** `web/public/desktop-tokens.css`로 계승한다(D7 2026-12-01 확정) — 데스크탑 토큰 변경은 웹 작업으로 `node scripts/web-tokens.mjs pull`할 때만 웹에 반영. 데스크탑 UX/UI 작업은 `channel-report --desktop-only`.
- **웹 디자인·배치는 웹 디자인 레이어에서만**(2026-12-01 사용자 지시, `docs/web-design-layer.md`): 데스크탑 디자인(토큰 고정 사본·팔레트·글꼴·공간 아이콘)을 계승하고, 웹에서만 다르게 할 값은 `web/public/web-design.css`(데스크탑 토큰 덮어쓰기·`--web-` 토큰)와 웹 CSS·`web/pages.mjs`에서 바꾼다. 데스크탑 공유 파일을 고치지 않는다. 확인 = `node scripts/channel-report.mjs <기준> --web-only`(웹 빌드가 만든 공유 목록 대조) + `web/design-boundary.test.mjs` + 전후 화면 비교.
- 웹 정식 공개 전에 `web/`을 `main`에 합친다(D1). 그 전까지 데스크탑 판이 main에 들어갈 때마다 `web-service-v1`이 main을 병합하고 `web-service` CI를 통과시킨다. 공개 웹은 정식 공개 때 Supabase 운영으로 전환하고 그전까지 개발 서버 Open Beta(D4). 웹 장면은 공통 가이드 원본 `docs/guide/`에 추가, 웹 코칭은 후속(D5).

## 5. 명령
```bash
npm run dev          # 브라우저 모드(sql.js, 가상 샘플 시드) — 클라우드 세션 기본
npm run tauri dev    # 실앱 모드(윈도우·맥 로컬 전용)
npm test             # Vitest
npm run e2e          # Playwright(브라우저 모드) — Chromium + WebKit
npm run e2e:chromium # WebKit을 받을 수 없는 클라우드 세션용(두 엔진은 CI에서)
npm run perf:mem     # 주 전환 메모리·조회 수 측정(가상 1년치 일지 ?sample=year[-img], optimize-1031-plan O1) — CI는 main만
npm run lint && npm run typecheck
```

## 6. 버전·Git
- **판 꼬리표(2026-11-20 사용자 결정)**: `package.json` `releaseLabel`(예: `"Open Beta"`)이 있으면 앱 판 표시(`__APP_VERSION_LABEL__` — 스플래시·설정 정보·진단·업데이트 화면)와 릴리스 제목·본문에 `1.50.0 Open Beta`처럼 붙는다. `version`·태그·설치 파일 이름에는 넣지 않는다(예전 판 새 판 확인이 숫자 세 개만 읽음). 1.50.x = Open Beta, 충분히 운영·개선한 뒤 2.0.0에서 뗀다.
- 버전 정본 = `package.json` `version`, **semver**(`1.0.0`) — Tauri·NSIS가 semver를 요구하므로 공통 규칙의 소수 4자리 관례 대신 semver를 쓴다. `tauri.conf.json`은 `"version": "../package.json"`으로 참조.
- 판올림은 `main` 병합 시점에 사용자에게 묻는다(현재 버전 + 추천 버전 제시). 확정 시 같은 커밋에서 README **Version History** 기록 + **릴리스 노트 `docs/release-notes/v<버전>.md`**(공통 규칙 3-6, 틀·검사는 improve-1027v3-spec 5절 — CI `release-notes.mjs check`가 누락을 막고, main 빌드가 이 파일로 릴리스 본문을 만든다).
- **이용 가이드 동반 갱신(features-1102-spec F6)**: 화면·동작이 바뀌는 작업은 같은 작업 안에서 `docs/guide/map.md` 대응표로 해당 장면 글을 고치고, 화면이 바뀌면 `npm run dev`를 띄운 채 `node scripts/guide/guide.mjs shots` → `build` → `pdf`로 `site/guide/`를 다시 만들어 함께 커밋한다(기준 판·갱신일은 `map.md`). 판올림 릴리스 노트에는 **`## 가이드`** 절(바뀐 장면 또는 "변경 없음") — 1.3.0부터 `release-notes.mjs check`가 막고, CI `guide.mjs check`가 대응표·그림·HTML·PDF가 원본과 맞는지 본다.
- Git: **기본 정책(커밋·푸시·머지 전 사용자 확인)** — 코드·설정·워크플로 변경에 적용.
- **예외(2026-10-23 사용자 지시)**: `docs/`·`README.md`·`CLAUDE.md` 등 **문서만 바뀌는 변경**은 확인 없이 `main`에 바로 커밋·푸시한다. 코드가 함께 바뀌면 기본 정책을 따른다.
- 릴리스 = `main` 빌드가 `package.json` 버전으로 `v<버전>` 릴리스·태그를 **워크플로가 직접** 만든다(세션에서 태그 푸시가 막혀 있음). "운영 반영" = 회사 PC에 설치 파일 설치.
- **빌드·배포 기본(2026-11-04 사용자 지시)**: 별도 언급이 없으면 **Windows 기본판(`embed`) + macOS 유니버설 DMG를 매번 함께** 만든다. 현재 작업 브랜치 `design-renewal-v2`도 설치 파일 자동 빌드 대상이다.
- **작업 브랜치 운영 복귀(2026-11-21 사용자 지시)**: V2 온라인 작업이 1.50.0 Open Beta로 main에 들어갔으므로 **`v2-design`·`v2-g-stage`에서는 더 이상 개발·빌드하지 않는다**(기록 보존용 브랜치로만 둔다). 이후 개선은 예전처럼 **그때의 최신 `main`(최신 판)에서 새 브랜치**(`improve-v25`·`improve-v26`…, 패치는 `hotfix-<판>`)를 만들어 진행하고, 그 브랜치의 DEV 검증판(작업 브랜치 빌드)으로 실기한 뒤 판올림과 함께 main에 반영한다.
- **오프라인 설치판(`webview=offline` 수동 실행)은 사용자가 따로 요구할 때만 만든다**(2026-10-23 사용자 지시, 2026-11-01 재확인 — 정식 판 자동 포함 예외는 폐지). main에서 수동 실행하면 그 판 릴리스에 오프라인판을 더한다. 기본 설치 파일 빌드(푸시 시 자동)는 그대로다.
  - 정식 판(`1.0.0` 이상, 꼬리표 없음)의 main 빌드는 릴리스를 사전 릴리스가 아닌 **정식(Latest)** 으로 표시한다(`scripts/release-notes.mjs formal`이 판정, release-phase2-spec 4절). 0.x·-rc 판은 사전 릴리스.

### Feature List 동반 갱신 (v15)
- 기능 추가·변경·제거·이름 변경과 판올림은 `docs/features/README.md` 규칙으로 고정 ID·버전·근거를 갱신하고 현재 스냅샷·Markdown·Excel을 함께 생성한다.
- 앱·제품·파생 프로필·DB·문서 형식 버전을 혼동하지 않는다. 현재 생성 도구는 기준 제품과 세 배포 프로필용이다. 독립 파생 제품은 상위 고정 스냅샷·자체 도입 버전·차이표·생성 연결을 먼저 정의한다.
- `node scripts/features/generate.mjs build` → `check`가 CI에서 검사된다. 검토자의 Excel 사본을 덮어쓰지 않는다. 과거 버전 스냅샷은 유지한다.
- **배포마다 필수(2026-11-09 사용자 지시, 공통 규칙 3-7)**: 검증판(rc)·패치·정식판 등 **모든 업데이트 배포**의 판올림 커밋에 Feature List 갱신(변경 이력·`catalogVersion`·제품 `currentVersion`·DB 구조·근거·스냅샷·Excel)을 함께 넣는다. 기능 변화가 없는 판도 판 번호·스냅샷은 맞춘다.
- **순서**: README·`VERSION_HISTORY.md`·릴리스 노트·가이드 등 다른 문서를 **모두 고친 뒤 맨 마지막에** `build` → `check`. 그 뒤 원본·생성물을 손대지 않는다(prettier 등 형식 정리 포함 — 했으면 다시 `build` → `check`). `docs/**`만 바뀌면 CI가 돌지 않으므로(`paths-ignore`) 로컬 `check` 통과 후 올린다. (1.24.0에서 Excel이 README 최종 수정보다 먼저 생성돼 main CI가 실패한 일이 계기)

## 7. 마일스톤 (project-plan.md)
I-M0 설치 검증(◆G1) → I-M1 핵심 기록(◆G2 2주 실사용) → I-M2 집계·엑셀 → I-M3 시각화 → I-M4 AI 클립보드 다리 → I-M5 안정화·v1.0.0

### Cabi.NET 구현 규칙 (2026-11-06 승인)
- 업무 소유자 = category.id, 날짜별 entry_item 아님. 보드는 업무당 1개, 노트는 여러 개. 주차 ID로 위장해 저장하지 않는다.
- 노트/보드 창은 DB를 직접 열지 않고 메인 허용 RPC로 저장한다. epoch/revision, 닫기/공간 전환 전 flush 확인을 유지한다.
- 원본 연결 카드와 독립 사본을 구분한다. 객체 복제 시 이미지 소유 자산·객체 ID를 새로 만들고 선택 그룹 내부 관계선만 복제한다.
- **노트 PDF 내보내기 예외**: 승인된 Cabi.NET 요구에 따라 저장 대화상자로 고른 `.pdf`에만 `Platform.writeExport` → Rust `export_write`로 저장한다. 일지/등록된 공간의 backups 경로는 기존 가드를 유지한다. 글꼴/라이브러리는 번들하고 실행 중 외부 통신은 하지 않는다.
- 신규 런타임 의존성 `pdf-lib`·`@pdf-lib/fontkit`·`@tiptap/extension-table`은 로컬 문서 처리만 사용하며 네트워크 기능/자동 전송을 넣지 않는다.


### README 소개·버전 이력 운영 규칙 (2026-11-07 사용자 지시)
- README Version History에는 정식/RC를 포함해 최신순 **최근 5개 버전 항목만** 표시한다. 최신 버전의 `### v<버전> (날짜) — 요약` 제목은 릴리스 검사와 호환되게 유지한다.
- 전체 이력의 정본은 루트 `VERSION_HISTORY.md`다. 새 버전 기록은 정본에 먼저 추가하고 README의 최근 5개를 같은 내용으로 맞춘다. 밀려난 버전은 정본에 보존하며 README에서 삭제해도 전체 이력을 삭제하지 않는다.
- README 이력 앞뒤에 **더 보기 — 전체 버전 히스토리** 링크를 제공한다. 기존 루트 기준 문서/이미지 링크를 유지한다.
- 핵심 기능 소개와 주요 기능 화면은 현행 정식판의 주간/데일리 기록·요약·인사이트·메모 보드·Universe·Cabi.NET·Live Widget·온라인 워크스페이스를 반영한다. 온라인 기능은 README·티저·가이드에서 사용자가 선택하는 동기화로 안내한다. 화면은 가상 샘플을 사용하고 기능 변경 시 설명·링크를 함께 검토한다.
- 문서 정리만 요청된 경우 Markdown 파일만 수정한다. CI/설치판/사이트 워크플로 설정이나 앱 버전·소스를 불필요하게 바꾸지 않는다. 현재 CI의 `paths-ignore`와 설치판/사이트의 `paths` 조건을 확인해 진행 중 검사를 취소하는 새 실행을 유발하지 않는다.
