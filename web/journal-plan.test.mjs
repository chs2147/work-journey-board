import assert from "node:assert/strict";
import { test } from "node:test";
import { hash } from "../poc/v2-sync/hash-core.mjs";
import { journalPlan } from "./.vercel/generated/journal-plan-data.mjs";

const row = (table, ids, value) => ({ table, key: hash([table, ids]), rev: 0, value });
const category = row("category", ["a"], { id: "a", name: "운영", sort_order: 1 });
const period = row("category_period", ["p"], {
  id: "p",
  category_id: "a",
  start_date: "2026-12-01",
  end_date: null,
});
const entry = (id, seq, depth, text, rest = {}) =>
  row("entry_item", [id], {
    id,
    category_id: "a",
    date: "2026-12-07",
    text,
    seq,
    depth,
    ...rest,
  });
const root = entry("root", 1, 0, "운영 점검");
const child = entry("child", 2, 1, "로그 확인");
const done = entry("done", 3, 0, "완료 기록", { flag_done_at: "2026-12-07T01:00:00Z" });
const initial = [category, period, root, child, done];
const activeRows = (before, plan) => [
  ...new Map(
    [...before, ...plan.changes.map((change) => ({ ...change, rev: (change.baseRev ?? 0) + 1 }))].map((r) => [
      r.table + ":" + r.key,
      r,
    ]),
  ).values(),
];

test("repeat creation preserves the group and materializes each week once", () => {
  const created = journalPlan(initial, {
    action: "repeat-create",
    source: root.key,
    date: "2026-12-07",
    important: true,
  });
  assert.deepEqual(
    created.preview.map(({ text }) => text),
    ["운영 점검", "로그 확인"],
  );
  const withRule = activeRows(initial, created);
  const apply = (rows) => journalPlan(rows, { action: "repeat-apply", date: "2026-12-14" });
  const generated = apply(withRule);
  const entries = generated.changes.filter(({ table }) => table === "entry_item").map(({ value }) => value);
  assert.deepEqual(
    entries.map(({ date, flagged, depth }) => [date, flagged, depth]),
    [
      ["2026-12-14", 1, 0],
      ["2026-12-14", 0, 1],
    ],
  );
  assert.equal(apply(activeRows(withRule, generated)).changes.length, 0);
  const rule = created.changes.find(({ table }) => table === "recurrence").value.id;
  const edit = journalPlan(withRule, {
    action: "repeat-update",
    date: "2026-12-14",
    rule,
    day: 2,
    end: "",
    text: "다음 주부터 바뀐 문구",
    important: false,
  });
  assert.equal(
    edit.changes.find(({ table }) => table === "recurrence_line").value.text,
    "다음 주부터 바뀐 문구",
  );
  const removed = journalPlan(activeRows(withRule, generated), {
    action: "repeat-delete",
    date: "2026-12-14",
    rule,
  });
  assert.equal(removed.changes.find(({ table }) => table === "recurrence").value, null);
  assert.ok(
    removed.changes
      .filter(({ table }) => table === "entry_item")
      .every(({ value }) => value.recurrence_id === null),
  );
});

test("carry keeps hierarchy, skips completed roots and preserves record links", () => {
  const source = [
    ...initial,
    row("note_entry_link", ["2026-W50", "box", "child"], {
      note_week_id: "2026-W50",
      box_id: "box",
      entry_id: "child",
    }),
  ];
  const load = (rows) => journalPlan(rows, { action: "carry", date: "2026-12-08" });
  const plan = load(source);
  assert.deepEqual(
    plan.preview.map(({ text, depth }) => [text, depth]),
    [
      ["운영 점검", 0],
      ["로그 확인", 1],
    ],
  );
  assert.equal(plan.changes.filter(({ table }) => table === "note_entry_link").length, 1);
  assert.equal(load(activeRows(source, plan)).changes.length, 0);
});

test("desktop template syntax retains source text, tag and URL on the online workspace", () => {
  const text =
    "# 업무: 웹 점검\n태그: 배포\n## 할 일\n- 수정\n  - 검증\n## 원문\n원본 메일\n## 링크\n[문서](https://example.test/doc)";
  const plan = journalPlan(initial, { action: "template-import", date: "2026-12-07", text });
  assert.ok(plan);
  assert.deepEqual(
    plan.preview.map(({ text }) => text),
    ["수정", "검증"],
  );
  for (const table of ["category_period", "category_tag", "cabinet_link", "cabi_note"])
    assert.ok(plan.changes.some((change) => change.table === table));
  const saved = journalPlan(initial, { action: "template-save", date: "2026-12-07", name: "점검", text });
  const opts = journalPlan(activeRows(initial, saved), { action: "options", date: "2026-12-07" });
  assert.equal(opts.templates[0].body, text);
});
