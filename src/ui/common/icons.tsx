// 단추 아이콘(improve-1026-spec 11-3): 외부 아이콘 글꼴·CDN 없이 인라인 SVG — 16px, currentColor, 선 1.5px.
// 이름·단축키는 아이콘을 쓰는 단추의 aria-label·title이 맡는다(아이콘 자체는 aria-hidden).
import type { ReactNode } from "react";

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const IconMinus = () => (
  <Svg>
    <path d="M3.5 8h9" />
  </Svg>
);

export const IconPlus = () => (
  <Svg>
    <path d="M8 3.5v9M3.5 8h9" />
  </Svg>
);

/** 화면에 맞춤: 네 모서리 */
export const IconFit = () => (
  <Svg>
    <path d="M2.5 5.5v-3h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3" />
  </Svg>
);

/** 원본 크기(100%): 1:1 */
export const IconActualSize = () => (
  <Svg>
    <path d="M4 5.5l1.5-1v7M11 5.5l1.5-1v7" />
    <circle cx="8.5" cy="7" r=".35" fill="currentColor" />
    <circle cx="8.5" cy="10" r=".35" fill="currentColor" />
  </Svg>
);

/** 닫기: X */
export const IconClose = () => (
  <Svg>
    <path d="M4 4l8 8M12 4l-8 8" />
  </Svg>
);

/** 텍스트 상자 추가: 상자 + T */
export const IconTextBox = () => (
  <Svg>
    <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
    <path d="M5.5 5.5h5M8 5.5v5" />
  </Svg>
);

/** 이미지 넣기: 액자 + 산 */
export const IconImage = () => (
  <Svg>
    <rect x="2" y="3" width="12" height="10" rx="1.5" />
    <circle cx="5.75" cy="6.25" r="1" />
    <path d="M2.5 11.5l3.5-3.5 2.5 2.5 2-2 3 3" />
  </Svg>
);

/** 크게 보기: 바깥으로 */
export const IconExpand = () => (
  <Svg>
    <path d="M9.5 2.5h4v4M13.5 2.5L9 7M6.5 13.5h-4v-4M2.5 13.5L7 9" />
  </Svg>
);

/** 열기(새 창·기본 앱으로) — 상자 밖으로 나가는 화살표. 최대화(⤢)와 구분(improve-v26-spec 5절) */
export const IconOpen = () => (
  <Svg>
    <path d="M7 3H3v10h10V9M9 2.5h4.5V7M13.5 2.5L7.5 8.5" />
  </Svg>
);

/** 더 보기(⋯) */
export const IconMore = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    {[3.5, 8, 12.5].map((x) => (
      <circle key={x} cx={x} cy="8" r="1.3" fill="currentColor" />
    ))}
  </svg>
);

/** 보드와 함께 보기: 안으로 */
export const IconShrink = () => (
  <Svg>
    <path d="M13.5 6.5h-4v-4M9.5 6.5L14 2M2.5 9.5h4v4M6.5 9.5L2 14" />
  </Svg>
);

export const IconChevronDown = () => (
  <Svg>
    <path d="M4 6l4 4 4-4" />
  </Svg>
);

export const IconChevronUp = () => (
  <Svg>
    <path d="M4 10l4-4 4 4" />
  </Svg>
);

/** 미니맵: 접힌 지도 */
export const IconMap = () => (
  <Svg>
    <path d="M2 4l4-1.5 4 1.5 4-1.5v9.5l-4 1.5-4-1.5-4 1.5z M6 2.5v9.5M10 4v9.5" />
  </Svg>
);

/** 링크 넣기: 사슬 */
/**
 * 중요 업무 처리 완료 뱃지(improve-1027v4-spec 2절): 초록 원 + 체크. 색은 --done/--on-done(라이트·다크),
 * 색만이 아니라 체크 모양으로 구분. 이름은 쓰는 쪽이 aria-label로 단다.
 */
export const IconDone = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" focusable="false">
    <circle cx="9" cy="9" r="8" fill="var(--done)" />
    <path
      d="M5.2 9.3 7.8 11.8 12.8 6.6"
      fill="none"
      stroke="var(--on-done)"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** 메모 보드 스냅샷(improve-1027v3-spec 1-2): 카메라 */
export const IconCamera = () => (
  <Svg>
    <path d="M2 5.25h2.5l1.2-2h4.6l1.2 2H14v7.5H2z" />
    <circle cx="8" cy="9" r="2.25" />
  </Svg>
);

/** 관계선 보기(note-relation-spec 1-2): 두 상자를 잇는 꺾은선 */
export const IconRelation = () => (
  <Svg>
    <rect x="1.75" y="2.25" width="5" height="4" rx="1" />
    <rect x="9.25" y="9.75" width="5" height="4" rx="1" />
    <path d="M6.75 4.25h2a2 2 0 0 1 2 2v3.5" />
  </Svg>
);

export const IconLink = () => (
  <Svg>
    <path d="M6.75 9.25a2.5 2.5 0 0 0 3.54 0l2.12-2.12a2.5 2.5 0 0 0-3.54-3.54l-.7.7" />
    <path d="M9.25 6.75a2.5 2.5 0 0 0-3.54 0L3.6 8.87a2.5 2.5 0 0 0 3.54 3.54l.7-.7" />
  </Svg>
);

/** 행 삭제: 휴지통(improve-1026v2-spec 1-1) */
export const IconTrash = () => (
  <Svg>
    <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />
  </Svg>
);

export const IconSuspend = () => (
  <Svg>
    <circle cx="8" cy="8" r="5.5" />
    <path d="M4.1 11.9l7.8-7.8" />
  </Svg>
);

/** 주간 뷰: 달력 + 요일 칸(improve-1026v2-spec 9절) */
export const IconWeekView = () => (
  <Svg>
    <rect x="1.75" y="2.75" width="12.5" height="11.5" rx="1.75" />
    <path d="M1.75 6.25h12.5M4.75 8.5v3.5M7 8.5v3.5M9.25 8.5v3.5M11.5 8.5v3.5" />
  </Svg>
);

/** 오늘 뷰: 한 장짜리 일력 + 그 날 날짜 숫자(10절) — 숫자는 본문 글꼴 */
export const IconDayView = ({ day }: { day: number }) => (
  <Svg>
    <rect x="2.75" y="2.75" width="10.5" height="11.5" rx="1.75" />
    <path d="M2.75 6.25h10.5M5.75 1.5v2.5M10.25 1.5v2.5" />
    <text
      x="8"
      y="12.9"
      textAnchor="middle"
      fontSize={day >= 10 ? 6.4 : 7}
      fontWeight="700"
      fill="currentColor"
      stroke="none"
      fontFamily="inherit"
    >
      {day}
    </text>
  </Svg>
);

/** 업무연계 메모 만들기·배지: 메모 종이(improve-1026v2-spec 4·6-2절) */
export const IconNote = () => (
  <Svg>
    <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" />
    <path d="M5 6h6M5 8.5h4" />
  </Svg>
);

/** 연결 해제: 끊긴 사슬(7절) */
export const IconUnlink = () => (
  <Svg>
    <path d="M6.5 9.5l3-3M4.6 8.4l-1 1a2.5 2.5 0 0 0 3.5 3.5l1-1M11.4 7.6l1-1a2.5 2.5 0 0 0-3.5-3.5l-1 1M2.5 2.5l11 11" />
  </Svg>
);

/** 항목 메뉴: 매주 반복(improve-1103v9-spec N1) */
export const IconRepeat = () => (
  <Svg>
    <path d="M12.5 6.5A4.75 4.75 0 0 0 3.6 5.2M3.5 9.5a4.75 4.75 0 0 0 8.9 1.3" />
    <path d="M3.25 2.75v2.75H6M12.75 13.25V10.5H10" />
  </Svg>
);

/** 항목 메뉴: 시작 시각 */
export const IconClock = () => (
  <Svg>
    <circle cx="8" cy="8" r="5.75" />
    <path d="M8 5v3.25l2.25 1.5" />
  </Svg>
);

/** 항목 메뉴: 다른 날로 옮기기 */
export const IconMoveDate = () => (
  <Svg>
    <rect x="1.75" y="2.75" width="12.5" height="11.5" rx="1.75" />
    <path d="M1.75 6.25h12.5M6 10.25h4.25M8.75 8.5l1.75 1.75L8.75 12" />
  </Svg>
);

export const IconCategoryAdd = () => (
  <Svg>
    <rect x="2" y="2" width="12" height="12" rx="2" />
    <path d="M8 5v6M5 8h6" />
  </Svg>
);
export const IconSummaryDoc = () => (
  <Svg>
    <path d="M3 1.75h8l2 2V14H3Z" />
    <path d="M5.5 5h5M5.5 8h5M5.5 11h3" />
  </Svg>
);
export const IconExportFile = () => (
  <Svg>
    <path d="M8 1.5v8M5 6.5l3 3 3-3M2 10v4h12v-4" />
  </Svg>
);

/** Universe: cube / plane / target / orbital galaxy / list. */
export const IconSpace3d = () => (
  <Svg>
    <path d="M8 1.5l5.5 3v7L8 14.5l-5.5-3v-7zM2.5 4.5L8 8l5.5-3.5M8 8v6.5M8 1.5v4" />
  </Svg>
);
export const IconSpace2d = () => (
  <Svg>
    <rect x="2.5" y="2.5" width="11" height="11" rx="1" />
    <path d="M5.5 10.5h5M5.5 10.5v-5" />
  </Svg>
);
export const IconFocus = () => (
  <Svg>
    <circle cx="8" cy="8" r="4" />
    <circle cx="8" cy="8" r="1" />
    <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2" />
  </Svg>
);
export const IconGalaxy = () => (
  <Svg>
    <ellipse cx="8" cy="8" rx="6.5" ry="2.7" transform="rotate(-35 8 8)" />
    <ellipse cx="8" cy="8" rx="6.5" ry="2.7" transform="rotate(35 8 8)" />
    <circle cx="8" cy="8" r="1" />
  </Svg>
);
export const IconList = () => (
  <Svg>
    <path d="M6 4h7M6 8h7M6 12h7M2.5 4H3M2.5 8H3M2.5 12H3" />
  </Svg>
);

export const IconCompleteItem = () => (
  <Svg>
    <rect x="2" y="2" width="12" height="12" rx="2" />
    <path d="M4.5 8l2.5 2.5 4.5-5" />
  </Svg>
);
export const IconUndoComplete = () => (
  <Svg>
    <path d="M6 3L2 7l4 4M2 7h7a4 4 0 0 1 0 8" />
  </Svg>
);

export const IconBackup = () => (
  <Svg>
    <path d="M3 2.5h8l2 2v9H3zM5 2.5v4h5v-4M5 13.5v-5h6v5" />
  </Svg>
);
export const IconBackupHistory = () => (
  <Svg>
    <path d="M2 7a6 6 0 1 1 1 6M2 3v4h4M8 4.5V8l2 1.5" />
  </Svg>
);
export const IconTune = () => (
  <Svg>
    <path d="M2 4h12M2 8h12M2 12h12M5 2v4M11 6v4M6 10v4" />
  </Svg>
);

export const IconMoveGroup = () => (
  <Svg>
    <path d="M8 1.5v13M1.5 8h13M5.5 4 8 1.5 10.5 4M5.5 12 8 14.5 10.5 12M4 5.5 1.5 8 4 10.5M12 5.5 14.5 8 12 10.5" />
  </Svg>
);
export const IconTimeline = () => (
  <Svg>
    <path d="M3 2v12M7 4h6M7 8h6M7 12h6" />
    <circle cx="3" cy="4" r="1" />
    <circle cx="3" cy="8" r="1" />
  </Svg>
);
export const IconActivity = () => (
  <Svg>
    <path d="M2 14h12M4 10V7M8 10V2M12 10V5" />
  </Svg>
);
export const IconTable = () => (
  <Svg>
    <rect x="2" y="2" width="12" height="12" />
    <path d="M2 6h12M2 10h12M6 2v12M10 2v12" />
  </Svg>
);
export const IconChevronRight = () => (
  <Svg>
    <path d="m6 3 5 5-5 5" />
  </Svg>
);

export const IconCopyItem = () => (
  <Svg>
    <path d="M4 10H2V2h8v2" />
    <rect x="6" y="6" width="8" height="8" />
  </Svg>
);

/** 끌기 손잡이 — 점 6개(2×3). 앱의 모든 "끌어 옮기기·원본 연결" 손잡이가 같은 그림(improve-v20-spec 4절 D5) */
export const IconGrip = ({ width = 10, height = 16 }: { width?: number; height?: number }) => (
  <svg width={width} height={height} viewBox="0 0 10 16" aria-hidden="true">
    {[2.5, 7.5].flatMap((x) =>
      [3, 8, 13].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" fill="currentColor" />),
    )}
  </svg>
);
/** 끌어 "복제"하는 손잡이 — 같은 6점 + 작은 + (끌면 복사본이 생김) */
export const IconGripCopy = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    {[2.5, 7.5].flatMap((x) =>
      [3, 8, 13].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" fill="currentColor" />),
    )}
    <path d="M12.5 1.5v5M10 4h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
  </svg>
);
/** 자물쇠(삭제 잠금) — 잠김/풀림 */
export const IconLock = ({ open = false }: { open?: boolean }) => (
  <Svg>
    <rect x="3" y="7" width="10" height="7" fill={open ? "none" : "currentColor"} />
    <path d={open ? "M5.5 7V4.5a2.5 2.5 0 0 1 4.9-.7" : "M5.5 7V4.5a2.5 2.5 0 0 1 5 0V7"} />
  </Svg>
);

/** 데일리 뷰 [기록 있는 업무만](1.24.1) — 깔때기 */
export const IconFilterRecorded = () => (
  <Svg>
    <path d="M2.5 3h11l-4.2 5v4.5l-2.6 1.2V8z" />
  </Svg>
);

/** 칸반 기간 필터(improve-v21-spec 2절 · 시안 period-icons A안): 달력 안 표시로 구분 — 오늘 ■ · 이번 주 ━ · 최근 n주 숫자 · 전체 ∞ · 지정일 [ ] */
const PeriodCal = ({ children }: { children?: ReactNode }) => (
  <Svg>
    <rect x="2" y="2.75" width="12" height="11.5" rx="1.5" />
    <path d="M2 6h12M5.25 1.5v2.25M10.75 1.5v2.25" />
    {children}
  </Svg>
);
const periodNum = (t: string) => (
  <text
    x="8"
    y="12.6"
    textAnchor="middle"
    fontSize={t.length > 1 ? 5.4 : 6}
    fontWeight={700}
    fill="currentColor"
    stroke="none"
    fontFamily="system-ui, sans-serif"
  >
    {t}
  </text>
);
export const IconPeriod = ({ kind }: { kind: string }) => {
  switch (kind) {
    case "today":
      return (
        <PeriodCal>
          <rect x="6.6" y="8.3" width="2.8" height="2.8" fill="currentColor" stroke="none" />
        </PeriodCal>
      );
    case "week":
      return (
        <PeriodCal>
          <path d="M4.25 10.1h7.5" strokeWidth="2.2" strokeLinecap="butt" />
        </PeriodCal>
      );
    case "2w":
      return <PeriodCal>{periodNum("2")}</PeriodCal>;
    case "4w":
      return <PeriodCal>{periodNum("4")}</PeriodCal>;
    case "12w":
      return <PeriodCal>{periodNum("12")}</PeriodCal>;
    case "all":
      return (
        <Svg>
          <path d="M8 8C6.6 6.1 5.3 5.2 4.1 5.2a2.8 2.8 0 0 0 0 5.6C5.3 10.8 6.6 9.9 8 8Zm0 0c1.4 1.9 2.7 2.8 3.9 2.8a2.8 2.8 0 0 0 0-5.6C10.7 5.2 9.4 6.1 8 8Z" />
        </Svg>
      );
    default:
      return (
        <PeriodCal>
          <path d="M5 8.6v3.2h1.2M5 8.6h1.2M11 8.6v3.2H9.8M11 8.6H9.8" />
        </PeriodCal>
      );
  }
};
/** 칸반: 업무 항목 추가(목록 + 더하기) · 섹션 추가(열 + 더하기) */
export const IconItemAdd = () => (
  <Svg>
    <path d="M2.5 4h6.5M2.5 8h6.5M2.5 12h4M12 9v5M9.5 11.5h5" />
  </Svg>
);
export const IconSectionAdd = () => (
  <Svg>
    <path d="M2 2.5h3.5v11H2ZM7.25 2.5h3.5v6h-3.5ZM13.25 10v4.5M11 12.25h4.5" />
  </Svg>
);
