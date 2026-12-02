// 업무노트 끌어서 순서 바꾸기(improve-v28-spec 2절)
import { describe, it, expect } from "vitest";
import { freshRepo } from "./helpers";
import { reorderNoteSlots, sortByNoteOrder } from "../../src/domain/cabinet";
import { mergeSettings, DEFAULT_SETTINGS, validNoteOrder } from "../../src/data/settings";

const content = { type: "doc", content: [{ type: "paragraph" }] };
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe("업무노트 순서 — 순수 함수", () => {
  it("저장된 순서에 없는 노트는 맨 위(들어온 순서 그대로), 나머지는 저장된 순서", () => {
    const notes = [{ id: "n" }, { id: "a" }, { id: "b" }, { id: "c" }];
    expect(ids(sortByNoteOrder(notes, ["c", "a", "b", "gone"]))).toEqual(["n", "c", "a", "b"]);
    expect(ids(sortByNoteOrder(notes, []))).toEqual(["n", "a", "b", "c"]);
  });
  it("보이는 노트 자리만 다시 채우고 숨은 노트는 제자리", () => {
    const full = ["a", "x", "b", "y", "c"];
    expect(reorderNoteSlots(full, ["a", "b", "c"], "c", { beforeId: "a" })).toEqual([
      "c",
      "x",
      "a",
      "y",
      "b",
    ]);
    expect(reorderNoteSlots(full, ["a", "b", "c"], "a", { afterId: "c" })).toEqual(["b", "x", "c", "y", "a"]);
    expect(reorderNoteSlots(full, ["a", "b"], "z", { beforeId: "a" })).toEqual(full);
  });
  it("설정 검사 — 글자 id만·겹침 제거, 통째로 바꿈", () => {
    expect(validNoteOrder(["a", 1, "a", "", "b"])).toEqual(["a", "b"]);
    expect(validNoteOrder("x")).toEqual([]);
    const s = mergeSettings(mergeSettings(DEFAULT_SETTINGS, { ui: { cabiNoteOrder: ["a", "b", "c"] } }), {
      ui: { cabiNoteOrder: ["b"] },
    });
    expect(s.ui.cabiNoteOrder).toEqual(["b"]);
  });
});

describe("업무노트 순서 — 저장소", () => {
  it("끌어 놓은 순서가 저장되고, 업무 거르기·새 노트에도 유지된다", async () => {
    const { repo, db } = await freshRepo();
    const a = await repo.createCategory("가상 업무 A", "2026-W43"),
      b = await repo.createCategory("가상 업무 B", "2026-W43");
    const n1 = await repo.cabi.createNote(a.id, "하나", content),
      n2 = await repo.cabi.createNote(b.id, "둘", content),
      n3 = await repo.cabi.createNote(a.id, "셋", content);
    const before = ids(await repo.cabi.listNotes());
    expect(before).toHaveLength(3);
    // 업무 A만 보이는 화면에서 맨 아래 노트를 맨 위로
    const visibleA = ids(await repo.cabi.listNotes(a.id));
    const last = visibleA[visibleA.length - 1]!;
    await repo.cabi.reorderNotes(last, { beforeId: visibleA[0] }, visibleA);
    const afterA = ids(await repo.cabi.listNotes(a.id));
    expect(afterA[0]).toBe(last);
    expect(afterA).toHaveLength(2);
    // 업무 B 노트는 전체 목록에서 제자리
    const all = ids(await repo.cabi.listNotes());
    expect(all.indexOf(n2.id)).toBe(before.indexOf(n2.id));
    // 새 노트는 맨 위
    const n4 = await repo.cabi.createNote(a.id, "넷", content);
    expect(ids(await repo.cabi.listNotes(a.id))[0]).toBe(n4.id);
    expect(new Set(ids(await repo.cabi.listNotes()))).toEqual(new Set([n1.id, n2.id, n3.id, n4.id]));
    // 지운 노트는 순서에서 자연히 빠짐(목록에 없음)
    await repo.cabi.removeNote(n1.id, (await repo.cabi.note(n1.id)).revision);
    expect(ids(await repo.cabi.listNotes())).not.toContain(n1.id);
    await db.close();
  });
});
