import assert from "node:assert/strict";
import { test } from "node:test";
import { hash } from "../poc/v2-sync/hash-core.mjs";
import { knowledgePlan } from "./.vercel/generated/knowledge-plan-data.mjs";
import { mergeUniverseSpaces, originalLink } from "./.vercel/generated/universe-data.js";

const row = (table, ids, value) => ({ table, key: hash([table, ids]), rev: 0, value });
const category = row("category", ["a"], { id: "a", name: "운영", color: "c1" });
const entry = row("entry_item", ["root"], {
  id: "root",
  category_id: "a",
  date: "2026-12-07",
  depth: 0,
  seq: 1,
  text: "첫 원문",
});
const sources = [category, entry];
const merge = (rows, changes) => [
  ...new Map([...rows, ...changes].map((r) => [r.table + ":" + r.key, { ...r, rev: 1 }])).values(),
];
test("card sources retain their snapshot until the user explicitly refreshes it", () => {
  const options = knowledgePlan(sources, { action: "knowledge-options", query: "첫 원문" });
  const fields = { title: "카드", type: "guide", status: "draft" };
  const selected = [options.candidates[0].key];
  const args = { action: "knowledge-save", fields, selected, categories: ["a"], refresh: [] };
  const card = knowledgePlan(sources, args);
  const changed = { ...entry, value: { ...entry.value, text: "바뀐 원문" } };
  const current = merge([category, changed], card.changes);
  const edit = knowledgePlan(current, { ...args, card: card.cardKey });
  assert.equal(
    edit.changes.some(({ table }) => table === "knowledge_card_source"),
    false,
  );
  const refresh = knowledgePlan(current, { ...args, card: card.cardKey, refresh: selected });
  assert.equal(
    refresh.changes.find(({ table }) => table === "knowledge_card_source").value.excerpt,
    "바뀐 원문",
  );
  assert.equal(knowledgePlan(current, { ...args, card: card.cardKey, selected: [] }), null);
});

test("identical desktop record IDs in different spaces get distinct graph nodes and correct originals", () => {
  const graph = mergeUniverseSpaces(["one", "two"].map((id) => ({ id, name: id, records: sources })));
  const entries = [...graph.nodes.values()].filter(({ kind }) => kind === "entry");
  assert.equal(entries.length, 2);
  assert.notEqual(entries[0].key, entries[1].key);
  for (const entryNode of entries) {
    assert.match(
      originalLink(entryNode.spaceId, entryNode, "2026-12-07"),
      new RegExp("/app/" + entryNode.spaceId + "/day"),
    );
    assert.ok(originalLink(entryNode.spaceId, entryNode, "2026-12-07").includes("record=" + entry.key));
  }
});
