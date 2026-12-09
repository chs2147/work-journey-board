// 요일 머리(overview 10-1): 날짜·[오늘] 배지·연차/반차 배지·⋯ 메뉴(근무 상태, 직전 기록 전체 가져오기) — improve-1026-spec 1·3·7절.
// 오늘 머리는 포커스와 무관하게 늘 채운 파랑, 포커스 열은 위쪽 굵은 선으로 따로 보인다.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ColResizer } from "./ColResizer";
import { markShort, markText } from "../../domain/dayMark";
import { DayMarkOptions } from "./DayMarkOptions";
import { DAY_LABELS, type DateStr } from "../../domain/week";
import { STR } from "../../shared/strings";
import { previousDayFor, pullLabel, pullPreviousDay, setFocusDay, useBoard } from "./boardStore";
import styles from "./Board.module.css";

/** 메뉴를 연 직후 이만큼은 스크롤로 닫지 않는다(포커스 때문에 생긴 스크롤) */
const SCROLL_GRACE_MS = 300;

interface Props {
  day: DateStr;
  index: number;
  narrow: boolean;
}

export function DayHeader({ day, index, narrow }: Props) {
  const focusDay = useBoard((s) => s.focusDay);
  const today = useBoard((s) => s.today);
  const mark = useBoard((s) => s.dayMarks[day]) ?? null;
  const markInfo = useBoard((s) => s.dayMarkInfo[day]) ?? null;
  const [menuOpen, setMenuOpen] = useState(false);
  /** 메뉴를 열 때 찾은 직전 기록일 — undefined = 찾는 중 */
  const [prevDay, setPrevDay] = useState<DateStr | null | undefined>(undefined);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const isFocus = day === focusDay;
  const isToday = day === today;
  const [, m, d] = day.split("-");
  const dayName = `${DAY_LABELS[index]} ${Number(m)}/${Number(d)}`;

  useEffect(() => {
    if (!menuOpen) return;
    let alive = true;
    void previousDayFor(day)
      .then((p) => alive && setPrevDay(p))
      .catch(() => alive && setPrevDay(null));
    const close = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenuOpen(false);
      buttonRef.current?.focus();
    };
    // 화면 기준(fixed)으로 떠 있으므로 보드가 스크롤되거나 창 크기가 바뀌면 닫는다
    // 단, 막 연 직후의 스크롤은 무시 — 보드 아래 경계에 걸친 ⋯를 누르면 브라우저가 포커스를 보이게 하려고
    // 보드를 살짝 스크롤하는데(그 스크롤 이벤트는 메뉴가 열린 뒤 도착), 그걸로 방금 연 메뉴가 닫히지 않게(v1.7.1)
    const openedAt = performance.now();
    const dismiss = (e: Event) => {
      if (e.type === "scroll" && performance.now() - openedAt < SCROLL_GRACE_MS) return;
      if (!wrapRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      alive = false;
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [menuOpen, day]);

  // 메뉴 자리: 버튼 아래(오른쪽 끝 맞춤), 창 밖으로 나가면 안쪽으로. 열리면 지금 상태 항목에 포커스
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const button = buttonRef.current;
    if (!menuOpen || !menu || !button) return;
    const r = button.getBoundingClientRect();
    menu.style.top = `${r.bottom + 2}px`;
    menu.style.left = `${Math.max(8, Math.min(r.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - 8))}px`;
    menu.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [menuOpen]);

  /** 메뉴 안 ↑/↓로 항목 사이 이동 */
  const onMenuKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  };

  return (
    <div
      ref={wrapRef}
      data-context-menu
      className={[
        styles.colHeader,
        styles.dayHeader,
        index >= 5 ? styles.colWeekend : "",
        isFocus ? styles.colFocus : "",
        mark === "leave" ? styles.colLeave : "",
        mark === "holiday" ? styles.colHoliday : "",
        mark === "other" ? styles.colOther : "",
        isToday ? styles.colToday : "",
        narrow ? styles.colNarrow : "",
        menuOpen ? styles.menuOpen : "",
      ].join(" ")}
      data-testid={`day-${day}`}
      data-mark={mark ?? undefined}
    >
      <ColResizer col={index} label={DAY_LABELS[index]!} />
      <button type="button" className={styles.dayLabel} onClick={() => setFocusDay(day)}>
        {narrow ? (
          <>
            <span>{DAY_LABELS[index]}</span>
            <span className={styles.colNarrowDate}>{Number(d)}</span>
          </>
        ) : (
          <>
            <span className={styles.dayName}>{dayName}</span>
            {isToday && <span className={styles.todayBadge}>{STR.board.todaySuffix}</span>}
            {mark && (
              <span
                className={`${styles.markBadge} ${mark === "leave" ? styles.markLeave : ""} ${mark === "holiday" ? styles.markHoliday : ""} ${mark === "other" ? styles.markOther : ""}`}
                data-testid="day-mark"
                title={
                  markInfo?.source === "builtin"
                    ? STR.dayMenu.builtin(markInfo.label ?? "")
                    : markInfo?.source === "company"
                      ? STR.dayMenu.company(markInfo.label ?? "")
                      : markText(mark, markInfo?.label)
                }
              >
                {markShort(mark, markInfo?.label)}
              </span>
            )}
          </>
        )}
      </button>
      {!narrow && (
        <button
          ref={buttonRef}
          type="button"
          className={styles.dayMenuButton}
          aria-label={STR.dayMenu.open(dayName)}
          title={STR.dayMenu.open(dayName)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          data-testid={`day-menu-${day}`}
          data-context-trigger
          onClick={() => {
            setPrevDay(undefined);
            setMenuOpen((o) => !o);
          }}
        >
          ⋯
        </button>
      )}
      {menuOpen && (
        <div ref={menuRef} className={styles.menu} role="menu" aria-label={dayName} onKeyDown={onMenuKey}>
          <div className={styles.menuLabel}>{STR.dayMenu.status}</div>
          <DayMarkOptions
            day={day}
            onDone={() => {
              setMenuOpen(false);
              buttonRef.current?.focus();
            }}
          />
          <div className={styles.menuSep} role="separator" />
          <button
            type="button"
            role="menuitem"
            disabled={!prevDay}
            onClick={() => {
              setMenuOpen(false);
              void pullPreviousDay(day);
            }}
          >
            {prevDay === undefined
              ? STR.dayMenu.pullAllLoading
              : prevDay
                ? STR.dayMenu.pullAll(pullLabel(prevDay))
                : STR.dayMenu.pullAllNone}
            {prevDay && <span className={styles.menuKey}>{STR.dayMenu.pullAllKey}</span>}
          </button>
          {!isFocus && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                setFocusDay(day);
              }}
            >
              {STR.dayMenu.widen}
              <span className={styles.menuKey}>{STR.dayMenu.widenKey}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
