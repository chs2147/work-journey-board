import test from "node:test";
import assert from "node:assert/strict";
import { createWorkspaceSyncRPC, checkSyncParams } from "./sync-rpc.mjs";
const WS = "11111111-1111-4111-8111-111111111111";
const OP = "55555555-5555-4555-8555-555555555555";
const principal = {
  userId: "22222222-2222-4222-8222-222222222222",
  sessionId: "33333333-3333-4333-8333-333333333333",
  role: "authenticated",
};
const DEV = "44444444-4444-4444-8444-444444444444";
function fake(status, body) {
  const seen = [];
  const t = async (url, init) => {
    seen.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response(JSON.stringify(body), { status });
  };
  return { t, seen };
}
const make = (t) =>
  createWorkspaceSyncRPC({
    projectRef: "vsphftnmfzfoufasjttd",
    serviceRoleKey: "eyJtest",
    fetchTransport: t,
  });
const change = { table: "entry_item", key: "a".repeat(64), baseRev: 0, value: { text: "가상" } };
const kanban = { workspaceId: WS, opId: OP, kanbanMove: { key: change.key, baseRev: 0, to: "done" } };
const transfer = {
  workspaceId: WS,
  opId: OP,
  entryTransfer: { key: change.key, baseRev: 0, head: "8", date: "2026-01-09", mode: "copy" },
};

test("sync params: shapes and limits checked before any request", () => {
  assert.equal(checkSyncParams("pull", { workspaceId: WS, after: "0", limit: 1000 }), true);
  assert.equal(checkSyncParams("pull", { workspaceId: WS, after: 0, limit: 10 }), false);
  assert.equal(checkSyncParams("pull", { workspaceId: WS, after: "01", limit: 10 }), false);
  assert.equal(checkSyncParams("pull", { workspaceId: WS, after: "0", limit: 1001 }), false);
  assert.equal(checkSyncParams("push", { workspaceId: WS, opId: OP, changes: [change] }), true);
  assert.equal(checkSyncParams("push", kanban), true);
  assert.equal(checkSyncParams("push", { ...kanban, changes: [change] }), false);
  assert.equal(checkSyncParams("push", transfer), true);
  assert.equal(checkSyncParams("push", { ...transfer, changes: [change] }), false);
  const entryStructure = {
    key: change.key,
    baseRev: 0,
    head: "42",
    action: "place",
    target: { date: "2026-11-30", category: "a".repeat(64), anchor: null, after: false },
  };
  const structure = { workspaceId: WS, opId: OP, entryStructure };
  assert.equal(checkSyncParams("push", structure), true);
  assert.equal(
    checkSyncParams("push", { ...structure, entryStructure: { ...entryStructure, action: "delete" } }),
    false,
  );
  assert.equal(
    checkSyncParams("push", {
      ...structure,
      entryStructure: { ...entryStructure, target: { ...entryStructure.target, anchor: 1 } },
    }),
    false,
  );
  const categoryOrder = { key: change.key, before: null, head: "42" };
  const entryBulkState = { action: "complete", head: "42", keys: [change.key, "b".repeat(64)] };
  const bulk = { workspaceId: WS, opId: OP, entryBulkState };
  assert.equal(checkSyncParams("push", bulk), true);
  assert.equal(
    checkSyncParams("push", { ...bulk, entryBulkState: { ...entryBulkState, scope: "kanban" } }),
    true,
  );
  assert.equal(
    checkSyncParams("push", { ...bulk, entryBulkState: { ...entryBulkState, scope: "board" } }),
    false,
  );
  const kanbanManage = { action: "section-create", name: "검토", color: "violet", icon: "eyes", head: "42" };
  const manage = { workspaceId: WS, opId: OP, kanbanManage };
  assert.equal(checkSyncParams("push", manage), true);
  for (const invalid of [{ name: "TODO" }, { color: "red" }, { head: 42 }, { category: null }])
    assert.equal(
      checkSyncParams("push", { ...manage, kanbanManage: { ...kanbanManage, ...invalid } }),
      false,
    );
  for (const invalid of [
    { action: "delete" },
    { head: 42 },
    { keys: [] },
    { keys: [change.key, change.key] },
  ])
    assert.equal(
      checkSyncParams("push", { ...bulk, entryBulkState: { ...entryBulkState, ...invalid } }),
      false,
    );
  const order = { workspaceId: WS, opId: OP, categoryOrder };
  assert.equal(checkSyncParams("push", order), true);
  const categoryLifecycle = { key: change.key, action: "archive", date: "2026-11-30", head: "42" };
  const lifecycle = { workspaceId: WS, opId: OP, categoryLifecycle };
  assert.equal(checkSyncParams("push", lifecycle), true);
  for (const invalid of [{ action: "remove" }, { date: "2026/11/30" }, { head: 42 }, { name: "unsafe" }])
    assert.equal(
      checkSyncParams("push", { ...lifecycle, categoryLifecycle: { ...categoryLifecycle, ...invalid } }),
      false,
    );
  for (const invalid of [{ key: null }, { before: change.key }, { before: "short" }, { head: 42 }])
    assert.equal(
      checkSyncParams("push", { ...order, categoryOrder: { ...categoryOrder, ...invalid } }),
      false,
    );
  for (const tagManage of [
    { action: "create", head: "0", name: "신규" },
    { action: "rename", head: "1", key: change.key, name: "변경" },
    { action: "move", head: "2", key: change.key, direction: "down" },
    { action: "delete", head: "3", key: change.key },
  ]) {
    const payload = { workspaceId: WS, opId: OP, tagManage };
    assert.equal(checkSyncParams("push", payload), true);
    assert.equal(checkSyncParams("push", { ...payload, tagManage: { ...tagManage, head: 1 } }), false);
    assert.equal(checkSyncParams("push", { ...payload, tagManage: { ...tagManage, owner: DEV } }), false);
  }
  for (const invalid of [
    { head: 8 },
    { head: "08" },
    { date: "2026/01/09" },
    { mode: "update" },
    { key: "a" },
  ])
    assert.equal(
      checkSyncParams("push", { ...transfer, entryTransfer: { ...transfer.entryTransfer, ...invalid } }),
      false,
    );
  for (const invalid of [
    { key: "short" },
    { baseRev: -1 },
    { baseRev: "0" },
    { to: "" },
    { to: "x".repeat(65) },
    { children: [] },
  ])
    assert.equal(
      checkSyncParams("push", { ...kanban, kanbanMove: { ...kanban.kanbanMove, ...invalid } }),
      false,
    );
  assert.equal(
    checkSyncParams("push", {
      workspaceId: WS,
      opId: OP,
      changes: [{ ...change, value: null, baseRev: null }],
    }),
    true,
  );
  assert.equal(checkSyncParams("push", { workspaceId: WS, opId: OP, changes: [] }), false);
  assert.equal(
    checkSyncParams("push", { workspaceId: WS, opId: OP, changes: Array(501).fill(change) }),
    false,
  );
  assert.equal(
    checkSyncParams("push", { workspaceId: WS, opId: OP, changes: [{ ...change, table: "Bad" }] }),
    false,
  );
  assert.equal(
    checkSyncParams("push", { workspaceId: WS, opId: OP, changes: [{ ...change, baseRev: -1 }] }),
    false,
  );
  assert.equal(
    checkSyncParams("push", { workspaceId: WS, opId: OP, changes: [{ ...change, value: [1] }] }),
    false,
  );
  assert.equal(checkSyncParams("push", { workspaceId: WS, opId: OP, changes: [{ ...change, x: 1 }] }), false);
  const memoDelete = { table: "week_note", key: "b".repeat(64), baseRev: 0, objects: ["one", "two"] };
  assert.equal(checkSyncParams("push", { workspaceId: WS, opId: OP, memoDelete }), true);
  for (const bad of [
    { ...memoDelete, table: "entry_item" },
    { ...memoDelete, baseRev: -1 },
    { ...memoDelete, objects: [] },
    { ...memoDelete, objects: ["same", "same"] },
  ])
    assert.equal(checkSyncParams("push", { workspaceId: WS, opId: OP, memoDelete: bad }), false);
  assert.equal(
    checkSyncParams("asset_declare", { workspaceId: WS, objectId: OP, sha256: "b".repeat(64), bytes: 10 }),
    true,
  );
  assert.equal(
    checkSyncParams("asset_declare", { workspaceId: WS, objectId: OP, sha256: "b".repeat(64), bytes: 0 }),
    false,
  );
  assert.equal(checkSyncParams("drop", { workspaceId: WS }), false);
});

test("Universe relation commands validate endpoints, edit revisions and restore shape", () => {
  const from = { kind: "entry", id: "fixture-record", week: null };
  const to = { kind: "note", id: "box-1", week: "2026-W13" };
  const create = { action: "create", from, to, type: "supports", note: "근거" };
  const edit = { action: "update", key: change.key, baseRev: 0, type: "related", note: "", swap: true };
  const restore = { action: "restore", key: change.key, baseRev: 3 };
  const check = (universeRelation) =>
    checkSyncParams("push", { workspaceId: WS, opId: OP, universeRelation });
  for (const command of [create, edit, restore, { ...restore, action: "delete" }])
    assert.equal(check(command), true);
  for (const invalid of [
    { ...create, to: from },
    { ...create, to: { ...to, week: null } },
    { ...create, from: { ...from, kind: "card" } },
    { ...create, note: "가".repeat(201) },
    { ...edit, swap: "true" },
    { ...restore, baseRev: -1 },
    { ...restore, note: "" },
  ])
    assert.equal(check(invalid), false);
});

test("sync sends verified principal (never from the body) and maps server codes", async () => {
  const ok = fake(200, { applied: true, records: [], head: "1" });
  const p = { workspaceId: WS, opId: OP, changes: [change] };
  assert.deepEqual(await make(ok.t).call("push", p, principal, DEV), {
    applied: true,
    records: [],
    head: "1",
  });
  assert.equal(ok.seen[0].url, "https://vsphftnmfzfoufasjttd.supabase.co/rest/v1/rpc/wjb_v2_workspace_sync");
  assert.deepEqual(ok.seen[0].body.p_request, {
    action: "push",
    params: p,
    userId: principal.userId,
    sessionId: principal.sessionId,
    deviceId: DEV,
  });
  await make(ok.t).call("push", kanban, principal, DEV);
  assert.deepEqual(ok.seen[1].body.p_request, { ...ok.seen[0].body.p_request, params: kanban });
  for (const [code, status] of [
    ["SYNC_NOT_FOUND", 404],
    ["SYNC_ACCESS_DENIED", 403],
    ["SYNC_INVALID_CHANGE", 400],
    ["SYNC_INLINE_IMAGE", 409],
    ["SYNC_ASSET_NOT_READY", 409],
  ]) {
    const f = fake(400, { code: "P0001", message: code });
    await assert.rejects(
      make(f.t).call("push", p, principal, DEV),
      (e) => e.code === code && e.status === status,
    );
  }
  const odd = fake(500, { message: "secret detail" });
  await assert.rejects(make(odd.t).call("push", p, principal, DEV), (e) => e.code === "SYNC_UNAVAILABLE");
  const duplicateTag = fake(409, { code: "23505", message: 'duplicate key violates "wjb_sync_tag_name"' });
  await assert.rejects(
    make(duplicateTag.t).call("push", p, principal, DEV),
    (e) => e.code === "SYNC_TAG_NAME_EXISTS" && e.status === 409,
  );
  await assert.rejects(
    make(ok.t).call("push", p, { ...principal, role: "anon" }, DEV),
    (e) => e.code === "INVALID_RPC",
  );
  await assert.rejects(
    make(ok.t).call("push", { ...p, changes: [] }, principal, DEV),
    (e) => e.code === "INVALID_RPC",
  );
  // G-3: 허용 목록(개발·운영) 밖은 거절, 운영은 받음
  assert.throws(() =>
    createWorkspaceSyncRPC({
      projectRef: "abcdefghijklmnopqrst",
      serviceRoleKey: "eyJ",
      fetchTransport: ok.t,
    }),
  );
  assert.ok(
    createWorkspaceSyncRPC({
      projectRef: "hutqsfftioxtredcjhsy",
      serviceRoleKey: "eyJ",
      fetchTransport: ok.t,
    }),
  );
});
