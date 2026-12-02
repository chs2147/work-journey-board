// 인사이트 업무 경과 마크다운(improve-v28-spec 3절) — 모양 고정
import { describe, it, expect } from "vitest";
import { timelineFileName, timelineMarkdown, type TimelineRow } from "../../src/domain/insights";

const item = (
  o: Partial<{
    id: string;
    date: string;
    depth: 0 | 1;
    text: string;
    doneAt: string | null;
    memos: string[];
  }>,
) => ({
  id: o.id ?? "i",
  date: o.date ?? "2026-10-13",
  depth: o.depth ?? 0,
  text: o.text ?? "",
  flagged: false,
  doneAt: o.doneAt ?? null,
  repeat: false,
  startTime: null,
  memos: o.memos ?? [],
});

describe("timelineMarkdown", () => {
  it("주 ##·날짜 ###·세부 들여쓰기·메모 인용·빈 구간·구분", () => {
    const rows = [
      { kind: "boundary", month: "2026-10", type: "start", date: "2026-10-05" },
      { kind: "gap", month: "2026-10", fromWeek: "2026-W41", toWeek: "2026-W41", count: 1 },
      {
        kind: "week",
        weekId: "2026-W42",
        start: "2026-10-12",
        end: "2026-10-18",
        items: [
          item({ id: "a", text: "가상 배포 준비\n둘째 줄", memos: ["가상 메모"] }),
          item({ id: "b", depth: 1, text: "세부 확인", doneAt: "2026-10-13T01:00:00Z" }),
          item({ id: "c", date: "2026-10-14", text: "가상 회의" }),
        ],
      },
    ] as unknown as TimelineRow[];
    const out = timelineMarkdown(rows, {
      name: "가상 업무",
      span: { fromWeek: "2026-W41", toWeek: "2026-W42" },
      startDate: "2026-10-05",
      endDate: null,
      exportedOn: "2026-10-22",
    });
    expect(out.split("\n").slice(0, 2)).toEqual(["# 업무 경과 — 가상 업무", ""]);
    expect(out.split("\n")[3]).toBe("- 상태: 2026-10-05 시작 · 진행 중");
    expect(out.split("\n").slice(4).join("\n")).toBe(
      [
        "- 내보낸 날: 2026-10-22",
        "",
        "**▶ 시작 2026-10-05**",
        "",
        "*(2026-W41 기록 없음)*",
        "",
        "---",
        "",
        "## 2026-W42 (10/12~10/18)",
        "",
        "### (화) 10/13",
        "",
        "- 가상 배포 준비",
        "  둘째 줄",
        "  > [메모] 가상 메모",
        "  - 세부 확인 ✓",
        "",
        "### (수) 10/14",
        "",
        "- 가상 회의",
        "",
      ].join("\n"),
    );
    expect(out.split("\n")[2]).toMatch(/^- 기간: 2026-W41 ~ 2026-W42 \(기록한 주 1 · 항목 \d+\)$/);
  });
  it("파일 이름 — 못 쓰는 글자 빼기", () => {
    expect(timelineFileName("가상/업무:A", { fromWeek: "2026-W40", toWeek: "2026-W43" })).toBe(
      "업무경과_가상업무A_2026-W40~W43.md",
    );
    expect(timelineFileName("??", { fromWeek: "2026-W43", toWeek: "2026-W43" })).toBe(
      "업무경과_업무_2026-W43.md",
    );
  });
});
