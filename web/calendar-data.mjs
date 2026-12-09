import { DAY_MARK_KINDS, LABEL_MAX, isDayMarkKind } from "../src/domain/dayMark";
import { COMPANY_DATE_RE, resolveHolidays } from "../src/domain/holidaysKr";

export { weekIdOf, weekStart, weeksOfIsoYear } from "../src/domain/week";

export { DAY_MARK_LABEL, LABEL_MAX, markText, markShort } from "../src/domain/dayMark";

export const leaveKinds = DAY_MARK_KINDS.filter((kind) => kind !== "holiday");

export function calendarPreferences(holiday) {
  return {
    krEnabled: holiday?.krEnabled !== false,
    off: Array.isArray(holiday?.off)
      ? holiday.off.filter((date) => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date))
      : [],
    company: Array.isArray(holiday?.company)
      ? holiday.company
          .filter((row) => typeof row?.date === "string" && COMPANY_DATE_RE.test(row.date))
          .map(({ date, name }) => ({ date, name: typeof name === "string" ? name.slice(0, LABEL_MAX) : "" }))
      : [],
  };
}

export function calendarMarks(from, to, holiday, savedMarks) {
  const marks = new Map(
    Object.entries(resolveHolidays(from, to, holiday ?? calendarPreferences())).map(
      ([date, { name, source }]) => [date, { date, kind: "holiday", label: name, source }],
    ),
  );
  for (const mark of savedMarks)
    if (mark?.date >= from && mark.date <= to && isDayMarkKind(mark.kind))
      marks.set(mark.date, { ...mark, source: "user" });
  return marks;
}
