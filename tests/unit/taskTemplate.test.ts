// 업무 단위 가져오기 템플릿(improve-v28-spec 4절) — 읽기·초안·형식 고정
import { describe, it, expect } from "vitest";
import {
  blankTaskTemplate,
  draftFromRaw,
  formatTaskTemplate,
  parseLooseDate,
  parseTaskTemplate,
  taskTemplatePrompt,
  validTaskTemplates,
} from "../../src/domain/taskTemplate";

const TODAY = "2026-12-02";
const SAMPLE = `[업무] 가상 협력사 점검 지원
시작일: 2026-12-03
마감일: 2026-12-12
중요: 아니오
태그: #보안 #협력사

[할 일]
- 점검 체크리스트 받기 (마감 12/05)
  - 담당자 연락처 확인
- 현장 점검 일정 잡기 ★
- 결과 보고서 초안
담당: 가상 담당자

[원문]
안녕하세요, 가상 점검 안내입니다.

둘째 문단.

[링크]
- 점검 안내 https://intra.example.local/security/2026
그냥 글
`;

describe("parseTaskTemplate", () => {
  it("머리·할 일·원문·링크를 읽고 마감·★ 규칙을 적용한다", () => {
    const r = parseTaskTemplate(SAMPLE, TODAY);
    expect(r.kind).toBe("template");
    expect(r.problem).toBeNull();
    const p = r.plan!;
    expect(p).toMatchObject({
      name: "가상 협력사 점검 지원",
      startDate: "2026-12-03",
      dueDate: "2026-12-12",
      important: false,
      tags: ["보안", "협력사"],
      original: "안녕하세요, 가상 점검 안내입니다.\n\n둘째 문단.",
      links: [{ title: "점검 안내", url: "https://intra.example.local/security/2026" }],
    });
    expect(p.items).toEqual([
      { text: "점검 체크리스트 받기", depth: 0, dueDate: "2026-12-05", flagged: true },
      { text: "담당자 연락처 확인", depth: 1, dueDate: null, flagged: false },
      { text: "현장 점검 일정 잡기", depth: 0, dueDate: "2026-12-12", flagged: true },
      { text: "결과 보고서 초안", depth: 0, dueDate: "2026-12-12", flagged: true },
    ]);
    expect(r.warnings).toEqual(["넣지 않는 줄: “담당: 가상 담당자”", "넣지 않는 줄: “그냥 글”"]);
  });
  it("빈 글·원문·이름 없음", () => {
    expect(parseTaskTemplate("  \n", TODAY).kind).toBe("empty");
    expect(parseTaskTemplate("제목: 가상 요청\n- 할 일", TODAY).kind).toBe("raw");
    const r = parseTaskTemplate("[업무]\n[할 일]\n- 가상", TODAY);
    expect(r.problem).toBe("업무 이름(# 업무: …)을 적어 주세요");
    expect(r.plan!.startDate).toBe(TODAY);
  });
  it("중요: 예 = 본 항목 전체 ★, 50줄 넘으면 자름", () => {
    const many = Array.from({ length: 55 }, (_, i) => `- 가상 할 일 ${i + 1}`).join("\n");
    const r = parseTaskTemplate(`[업무] 가상\n중요: 예\n[할 일]\n${many}`, TODAY);
    expect(r.plan!.items).toHaveLength(50);
    expect(r.plan!.items.every((x) => x.flagged)).toBe(true);
    expect(r.warnings[0]).toContain("50줄까지");
  });
  it("템플릿 → 글 → 다시 읽기 왕복", () => {
    const p = parseTaskTemplate(SAMPLE, TODAY).plan!;
    const again = parseTaskTemplate(formatTaskTemplate(p), TODAY).plan!;
    expect(again).toEqual({ ...p });
  });
});

const MD = `# 업무: 가상 협력사 점검 지원

- 시작일: 2026-12-03
- 마감일: 2026-12-12
- **태그**: #보안 #협력사

## 할 일

- [ ] 점검 체크리스트 받기 (마감 12/05)
  - [ ] 담당자 연락처 확인
- [x] 현장 점검 일정 잡기 ★
- [ ] 결과 보고서 초안

## 원문

안녕하세요, 가상 점검 안내입니다.

둘째 문단.

## 링크

- [점검 안내](https://intra.example.local/security/2026)
`;

describe("마크다운 템플릿", () => {
  const expected = () => parseTaskTemplate(SAMPLE, TODAY).plan!;
  it("마크다운 형식 = 예전 평문 형식과 같은 계획", () => {
    const r = parseTaskTemplate(MD, TODAY);
    expect(r.problem).toBeNull();
    expect(r.warnings).toEqual([]);
    expect(r.plan).toEqual(expected());
  });
  it("코드 블록 울타리(```markdown)는 무시", () => {
    expect(parseTaskTemplate("```markdown\n" + MD + "```\n", TODAY).plan).toEqual(expected());
  });
  it("줄바꿈이 모두 빠진 한 줄 글도 표식 앞에서 줄을 되살려 읽는다", () => {
    const flat =
      "# 업무: 가상 협력사 점검 지원 - 시작일: 2026-12-03 - 마감일: 2026-12-12 ## 할 일 - [ ] 점검 체크리스트 받기 (마감 12/05) - [ ] 현장 점검 일정 잡기 ★ ## 원문 안녕하세요, 가상 점검 안내입니다. ## 링크 - [점검 안내](https://intra.example.local/security/2026)";
    const r = parseTaskTemplate(flat, TODAY);
    expect(r.problem).toBeNull();
    expect(r.plan).toMatchObject({
      name: "가상 협력사 점검 지원",
      startDate: "2026-12-03",
      dueDate: "2026-12-12",
      original: "안녕하세요, 가상 점검 안내입니다.",
      links: [{ title: "점검 안내", url: "https://intra.example.local/security/2026" }],
    });
    expect(r.plan!.items.map((i) => [i.text, i.dueDate])).toEqual([
      ["점검 체크리스트 받기", "2026-12-05"],
      ["현장 점검 일정 잡기", "2026-12-12"],
    ]);
    const old = "[업무] 가상 업무 시작일: 2026-12-03 [할 일] - 가상 하나 - 가상 둘";
    expect(parseTaskTemplate(old, TODAY).plan!.items.map((i) => i.text)).toEqual(["가상 하나", "가상 둘"]);
  });
  it("빈 마크다운 템플릿은 이름 없음 문제", () => {
    const r = parseTaskTemplate(blankTaskTemplate(TODAY), TODAY);
    expect(r.kind).toBe("template");
    expect(r.problem).not.toBeNull();
  });
});

describe("원문 → 초안", () => {
  it("제목 줄·글머리표·날짜·주소", () => {
    const raw = `제목: [요청] 가상 협력사 점검 협조
보낸 사람: 가상 보안팀

1. 점검 체크리스트 회신 (12/5까지)
2. 현장 점검 일정 협의
3. 결과 보고서 제출 – 12월 12일까지

안내: https://intra.example.local/security/2026`;
    const p = draftFromRaw(raw, TODAY);
    expect(p.name).toBe("[요청] 가상 협력사 점검 협조");
    expect(p.items).toEqual([
      { text: "점검 체크리스트 회신", depth: 0, dueDate: "2026-12-05", flagged: true },
      { text: "현장 점검 일정 협의", depth: 0, dueDate: null, flagged: false },
      { text: "결과 보고서 제출", depth: 0, dueDate: "2026-12-12", flagged: true },
    ]);
    expect(p.links).toEqual([
      {
        title: "https://intra.example.local/security/2026",
        url: "https://intra.example.local/security/2026",
      },
    ]);
    expect(p.original).toBe(raw);
    const r = parseTaskTemplate(formatTaskTemplate(p), TODAY);
    expect(r.problem).toBeNull();
    expect(r.plan!.items.map((i) => i.dueDate)).toEqual(["2026-12-05", null, "2026-12-12"]);
  });
});

describe("도움 함수", () => {
  it("날짜 읽기 — 해 넘김", () => {
    expect(parseLooseDate("1/5", "2026-12-02")).toBe("2027-01-05");
    expect(parseLooseDate("2026.12.5", TODAY)).toBe("2026-12-05");
    expect(parseLooseDate("2/30", TODAY)).toBeNull();
  });
  it("빈 템플릿·지시문·내 템플릿 검사", () => {
    expect(parseTaskTemplate(blankTaskTemplate(TODAY), TODAY).problem).not.toBeNull();
    expect(taskTemplatePrompt(TODAY)).toContain("# 업무: ");
    expect(taskTemplatePrompt(TODAY)).toContain("```markdown");
    expect(
      validTaskTemplates([
        { id: "a", name: " 출장 ", body: "x" },
        { id: "a", name: "겹침", body: "y" },
        { id: "b", name: "", body: "z" },
        "x",
      ]),
    ).toEqual([{ id: "a", name: "출장", body: "x" }]);
  });
});

import { freshRepo } from "./helpers";

describe("importTask 저장소", () => {
  const plan = () => parseTaskTemplate(SAMPLE.replace("2026-12-03", "2026-10-21"), TODAY).plan!;
  it("새 업무·태그·할 일·노트·링크를 만들고 되돌리면 전부 사라진다", async () => {
    const { repo, db } = await freshRepo();
    const before = await db.select<{ n: number }>("SELECT COUNT(*) AS n FROM tag");
    const r = await repo.importTask(plan(), { mode: "existing" });
    expect(r.created).toBe(true);
    const { categories } = await repo.listCategories();
    expect(categories.map((c) => c.name)).toContain("가상 협력사 점검 지원");
    const week = await repo.getWeek("2026-W43");
    const items = Object.values(week.items)
      .flat()
      .filter((i) => i.categoryId === r.categoryId);
    expect(items.map((i) => [i.text, i.depth, i.flagged, i.dueDate])).toEqual([
      ["점검 체크리스트 받기", 0, true, "2026-12-05"],
      ["담당자 연락처 확인", 1, false, null],
      ["현장 점검 일정 잡기", 0, true, "2026-12-12"],
      ["결과 보고서 초안", 0, true, "2026-12-12"],
    ]);
    expect(items.every((i) => i.date === "2026-10-21")).toBe(true);
    const notes = await repo.cabi.listNotes(r.categoryId);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.title).toBe("가상 협력사 점검 지원 10/21");
    expect((await repo.cabi.note(notes[0]!.id)).content.content).toHaveLength(3);
    const cab = await repo.listCabinet();
    expect(cab.items.filter((i) => i.kind === "link").map((i) => i.title)).toEqual(["점검 안내"]);
    expect(cab.links.some((l) => l.categoryId === r.categoryId)).toBe(true);
    expect((await repo.listTags()).map((t) => t.name)).toEqual(expect.arrayContaining(["보안", "협력사"]));

    await repo.undoImportTask(r);
    expect((await repo.listCategories()).categories.map((c) => c.id)).not.toContain(r.categoryId);
    expect(await repo.cabi.listNotes()).toHaveLength(0);
    expect((await repo.listCabinet()).items).toHaveLength(0);
    expect(await db.select("SELECT COUNT(*) AS n FROM tag")).toEqual(before);
    expect(await db.select("SELECT * FROM entry_item WHERE category_id = ?", [r.categoryId])).toEqual([]);
    await db.close();
  });
  it("진행 중인 같은 이름 업무 = 그 업무에 더하기(있는 항목 뒤) · 새 업무로면 이름 (2)", async () => {
    const { repo, db } = await freshRepo();
    const c = await repo.createCategory("가상 협력사 점검 지원", "2026-W43");
    await repo.saveCell("2026-10-21", c.id, [{ id: "keep-1", depth: 0, text: "있던 기록" }]);
    const r = await repo.importTask({ ...plan(), original: "", links: [], tags: [] }, { mode: "existing" });
    expect(r.created).toBe(false);
    expect(r.categoryId).toBe(c.id);
    const cell = Object.values((await repo.getWeek("2026-W43")).items)
      .flat()
      .filter((i) => i.categoryId === c.id);
    expect(cell[0]!.text).toBe("있던 기록");
    expect(cell).toHaveLength(5);
    await repo.undoImportTask(r);
    const after = Object.values((await repo.getWeek("2026-W43")).items)
      .flat()
      .filter((i) => i.categoryId === c.id);
    expect(after.map((i) => i.text)).toEqual(["있던 기록"]);
    expect((await repo.listCategories()).categories.map((x) => x.id)).toContain(c.id);

    const r2 = await repo.importTask({ ...plan(), original: "" }, { mode: "new" });
    expect(r2.categoryName).toBe("가상 협력사 점검 지원 (2)");
    await db.close();
  });
});
