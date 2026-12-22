/* global Buffer, Response, URL, fetch, process, document, getComputedStyle, navigator, structuredClone, DataTransfer, ClipboardEvent, window */
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { test } from "node:test";
import { chromium } from "@playwright/test";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { hash } from "../poc/v2-sync/hash-core.mjs";
import { fingerprint } from "../src/domain/knowledgeCard.ts";
import { CLOUD_TARGETS } from "../poc/v2-cloud/cloud-environment.mjs";
import { deleteAt, indentAt, moveItem, moveRows, outdentAt } from "../src/domain/items.ts";
import { connectWebDatabase, createSessionStore } from "./session-store.mjs";
import { createDevUpstream } from "./upstream.mjs";
import { createWebHandler } from "./server.mjs";
import { bulkCandidates } from "./public/entry-bulk.js";

const email = "invited@example.invalid";
const secondEmail = "second@example.invalid";
const secondId = "33333333-3333-4333-8333-333333333333";
const absent = "unlisted@example.invalid";
const accountId = "11111111-1111-4111-8111-111111111111";
const accounts = new Map([
  [email, accountId],
  [secondEmail, secondId],
]);
const spaceId = "22222222-2222-4222-8222-222222222222";
const emptySpaceId = "44444444-4444-4444-8444-444444444444";
const code = "01234567";
const manifest = "a".repeat(64);
const itemKey = "b".repeat(64);
const categoryKey = "c".repeat(64);
const categoryBKey = hash(["category", ["category-b"]]);
const tagBKey = hash(["tag", ["tag-b"]]);
const categoryBTagKey = hash(["category_tag", ["category-b", "tag-b"]]);
const seededTag = { id: "tag-b", name: "분기[점검]", sort_order: 1 };
const categoryFixture = {
  id: "category-a",
  name: "프로젝트",
  color: "c1",
  sort_order: 0,
  nudge_snoozed_until: "2027-01-01",
  created_at: "2026-01-01T00:00:00.000Z",
};
const otherCategory = { id: "category-b", name: "운영", color: "c2", sort_order: 1 };
const emptyCategoryKey = hash(["category", ["category-empty"]]);
const lifecycleRecords = [
  {
    table: "category",
    key: emptyCategoryKey,
    value: { id: "category-empty", name: "검증용 빈 업무", color: "c3", sort_order: 2 },
  },
  ...["category-a", "category-b", "category-empty"].map((id) => ({
    table: "category_period",
    key: hash(["category_period", ["period-" + id]]),
    value: { id: "period-" + id, category_id: id, start_date: "2026-01-01", end_date: null },
  })),
];
const appearanceKey = hash(["app_meta", ["settings"]]);
const initialAppearance = { name: "검증 일지", color: "c4", icon: "briefcase", updatedAt: 1 };
const initialPreferences = { workspace: initialAppearance, nudgeWeeks: 7 };
const initialSettings = {
  table: "app_meta",
  key: appearanceKey,
  value: { key: "settings", value: JSON.stringify(initialPreferences) },
};
const sectionKey = "d".repeat(64);
const summaryWeek = "2026-W01";
const summaryRecordKey = (weekId) => hash(["weekly_summary", [weekId]]);
const summaryKey = summaryRecordKey(summaryWeek);
const oldSummary = {
  week_id: summaryWeek,
  edited_text: "보관된 요약",
  edited_basis_hash: "a".repeat(64),
  ai_text: "보관된 AI 초안",
  ai_basis_hash: "c".repeat(64),
  ai_saved_at: "2026-01-01T00:00:00.000Z",
};
const noteKey = "5".repeat(64);
const folderKey = "6".repeat(64);
const documentKey = "7".repeat(64);
const linkKey = "8".repeat(64);
const imageObject = "ca6ee111-caa0-4ec5-bca8-4165bac6ebf0";
const maxImageObject = "ca6ee111-caa0-4ec5-bca8-4165bac6ebf1";
const imageId = "adb71211-caa0-4ec5-bca8-4165bac6ebf0";
const imageBytes = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6fQAAAAASUVORK5CYII=",
  "base64",
);
const maxImageBytes = 10 * 1024 * 1024;
const imageRecord = (key, id, objectId, bytes, mime = "image/png") => ({
  table: "note_asset",
  key: key.repeat(64),
  value: { id, week_id: "2026-W01", bytes, mime, dataRef: { objectId, bytes, sha256: "c".repeat(64) } },
});
const pmDoc = (text) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const richNote = {
  type: "doc",
  content: [
    ...pmDoc("업무노트 본문").content,
    { type: "image", attrs: { asset: "fixture-cabi-asset", alt: "보존할 이미지" } },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "검토 결과" }] },
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "굵고 파란 글자",
          marks: [{ type: "bold" }, { type: "textColor", attrs: { color: "blue" } }],
        },
        { type: "hardBreak" },
        { type: "text", text: "기울임", marks: [{ type: "italic" }] },
      ],
    },
    { type: "horizontalRule" },
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            { type: "tableHeader", attrs: { colwidth: [140] }, content: pmDoc("머리글").content },
            { type: "tableCell", attrs: { colwidth: [110] }, content: pmDoc("편집할 칸").content },
          ],
        },
      ],
    },
    {
      type: "orderedList",
      attrs: { start: 3 },
      content: [{ type: "listItem", content: pmDoc("번호 항목").content }],
    },
  ],
};
const libraryRows = [
  {
    table: "week_note",
    key: noteKey,
    value: {
      week_id: "2026-W01",
      doc: JSON.stringify({
        v: 1,
        edges: [{ id: "memo-edge", from: "text-box", to: "link-box", dir: "one", label: "검토 근거" }],
        boxes: [
          { id: "image-box", kind: "image", x: 0, y: 70, caption: "검토 화면 캡처", asset: imageId },
          { id: "text-box", kind: "text", x: 0, y: 20, bg: "yellow", content: pmDoc("주간 검토 메모") },
          {
            id: "link-box",
            kind: "link",
            x: 0,
            y: 140,
            title: "검토 문서",
            url: "https://example.invalid/notes",
          },
        ],
      }),
    },
  },
  imageRecord("a", imageId, imageObject, imageBytes.length),
  imageRecord("b", "boundary", maxImageObject, maxImageBytes),
  imageRecord("c", "empty", maxImageObject, 0),
  imageRecord("d", "oversize", maxImageObject, maxImageBytes + 1),
  imageRecord("e", "vector", imageObject, imageBytes.length, "image/svg+xml"),
  {
    table: "cabinet_item",
    key: folderKey,
    value: {
      id: "cab-folder",
      title: "검토 자료 폴더",
      kind: "folder",
      target: "C:\\fixture-private\\notes",
      sort_order: 0,
    },
  },
  {
    table: "cabinet_item",
    key: linkKey,
    value: { id: "cab-link", title: "검토 링크", kind: "link", target: "javascript:alert(1)", sort_order: 1 },
  },
  {
    table: "cabi_note",
    key: documentKey,
    value: {
      id: "cabi-doc",
      category_id: "category-a",
      title: "운영 업무노트",
      content: JSON.stringify(richNote),
      revision: 1,
      format_version: 1,
      plain_text: "업무노트 본문",
      updated_at: "2026-11-28T00:00:00.000Z",
      delete_locked: 1,
    },
  },
  {
    table: "cabi_asset",
    key: hash(["cabi_asset", ["fixture-cabi-asset"]]),
    value: {
      id: "fixture-cabi-asset",
      owner_kind: "note",
      owner_id: "cabi-doc",
      mime: "image/png",
      bytes: imageBytes.length,
      dataRef: { objectId: imageObject, bytes: imageBytes.length },
    },
  },
  {
    table: "cabinet_link",
    key: "9".repeat(64),
    value: { item_id: "cab-folder", category_id: "category-b", entry_id: null },
  },
  {
    table: "cabinet_link",
    key: "c7".repeat(32),
    value: { item_id: "cab-folder", category_id: null, entry_id: "entry-a" },
  },
  {
    table: "note_entry_link",
    key: "c8".repeat(32),
    value: { note_week_id: "2026-W01", box_id: "text-box", entry_id: "entry-a" },
  },
];
const currentDate = new Date();
const fixtureDate = new Date(
  Date.UTC(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate()),
)
  .toISOString()
  .slice(0, 10);
const otherFixtureDate = new Date(Date.parse(fixtureDate) + (currentDate.getDay() === 0 ? -1 : 1) * 86400000)
  .toISOString()
  .slice(0, 10);
const entryFixture = {
  id: "entry-a",
  date: fixtureDate,
  category_id: "category-a",
  seq: 1,
  depth: 0,
  text: "기준 스냅샷",
  flagged: 0,
  flag_done_at: null,
  kanban_section_id: "parking",
  updated_at: "2026-01-01T00:00:00.000Z",
  unknown_field: "보존 대상",
};
const oldDate = new Date(Date.parse(fixtureDate) - 21 * 86400000).toISOString().slice(0, 10);
const pastParkingKey = "a1".repeat(32);
const oldKanbanRows = [
  [pastParkingKey, "parking-old", "이전 주 파킹랏", "parking", null],
  ["a2".repeat(32), "todo-old", "이전 주 TODO", null, null],
  ["a3".repeat(32), "done-old", "이전 주 DONE", null, oldDate + "T12:00:00.000Z"],
].map(([key, id, text, lane, completedAt], index) => ({
  key,
  table: "entry_item",
  value: {
    ...entryFixture,
    id,
    text,
    date: oldDate,
    seq: index + 1,
    kanban_section_id: lane,
    flag_done_at: completedAt,
  },
}));
const version = "web-dev-2026-11-27";
const databaseUrl = new URL(process.env.WJB_WEB_TEST_DATABASE_URL);
if (!["127.0.0.1", "localhost"].includes(databaseUrl.hostname) || databaseUrl.pathname !== "/wj_web_test") {
  throw new Error("Use the disposable local wj_web_test database");
}

async function fixture(
  t,
  {
    publicEntry = false,
    vercel = false,
    weeklyLayout = false,
    accountAdmin = true,
    importantItems = false,
    dateTransfer = false,
    tagManagement = false,
    categoryOrderEnabled = false,
    categoryLifecycleEnabled = false,
    entryStructureEnabled = false,
    entryBoardToolsEnabled = false,
    kanbanManagementEnabled = false,
    memoDeletionEnabled = false,
    universeRelationEnabled = false,
    memoImagesEnabled = false,
    journalPlanningEnabled = false,
    workspaceArchiveEnabled = false,
    cabinetManagementEnabled = false,
    calendarPolicy,
    additionalBoardRecords = [],
    categoryName = categoryFixture.name,
  } = {},
) {
  const sent = [];
  let row = { ...entryFixture, text: "데스크탑 최신 기록" };
  let seq = 1;
  let entrySeq = seq;
  const summaryChanges = new Map();
  const entryWrites = new Map();
  let loseEntryReply = false;
  let loseStatusReply = false;
  let loseTransferReply = false;
  let loseDayMarkReply = false;
  let loseImageCommitReply = false;
  const memoUploads = new Map();
  let settingsChange;
  const writeFixtureRecord = (table, key, value, rev = 0) =>
    entryWrites.set(key, { table, key, value, rev: rev + 1, seq: String(++seq) });
  const creations = new Map();
  const deletedSpaces = new Set();
  const lifecycleCalls = [];
  let loseCreationResponse = false;
  let spaceQuota = false;
  const published = (user) =>
    [...creations.values()].filter((job) => job.owner === user.id && job.state === "connected");

  function createInGateway(user, jobId, action, body) {
    assert.equal(body.deviceId, deviceByAccount.get(user.id));
    const { params } = body;
    const job = creations.get(jobId);
    if (job && job.owner !== user.id)
      return Response.json({ error: "MIGRATION_ACCESS_DENIED" }, { status: 403 });
    if (action === "upload_status") {
      if (!job) return Response.json({ error: "MIGRATION_UPLOAD_NOT_FOUND" }, { status: 409 });
      return Response.json({
        started: job.state !== "uploading",
        state: job.state,
        manifestHash: manifest,
        workspaceId: job.header.workspaceId,
        sourceManifestHash: job.header.sourceManifestHash,
      });
    }
    if (action === "upload_begin") {
      assert.equal(params.header.sourceSchema, 20);
      assert.equal(params.header.profile, "workspace-db20-map-poc-1");
      assert.deepEqual(params.header.assets, []);
      if (!job)
        creations.set(jobId, { owner: user.id, header: params.header, pages: new Map(), state: "uploading" });
      else assert.deepEqual(job.header, params.header);
      return Response.json({ uploadId: jobId, received: [...creations.get(jobId).pages.keys()] });
    }
    assert.ok(job);
    if (action === "upload_page") {
      assert.ok(params.records.every(({ table }) => table === "app_meta"));
      job.pages.set(params.index, params.records);
      return Response.json({ stored: true });
    }
    if (action === "start_upload") {
      if (spaceQuota) return Response.json({ error: "QUOTA_ACCOUNT_SPACES" }, { status: 409 });
      assert.equal(job.pages.size, 1);
      const settings = job.pages.get(0).find((row) => row.value.key === "settings");
      job.look = JSON.parse(settings.value.value).workspace;
      job.state = "staging";
      return Response.json({
        state: job.state,
        manifestHash: manifest,
        workspaceId: job.header.workspaceId,
        sourceManifestHash: job.header.sourceManifestHash,
      });
    }
    assert.equal(params.manifestHash, manifest);
    const receipt = {
      status: "poc-verified",
      workspaceId: job.header.workspaceId,
      publicationId: params.operationId,
      manifestHash: manifest,
    };
    if (action === "publication") {
      if (job.state === "connected") {
        assert.equal(params.operationId, job.operationId);
        return Response.json({ state: "connected", receipt });
      }
      return Response.json({ state: "absent", serverFence: "1" });
    }
    if (action === "prepare_publish") {
      assert.equal(params.expectedFence, "1");
      job.operationId = params.operationId;
      job.token = randomUUID();
      return Response.json({ operationId: job.operationId, token: job.token, fence: "2" });
    }
    assert.equal(action, "publish");
    assert.equal(params.operationId, job.operationId);
    assert.equal(params.token, job.token);
    assert.equal(params.fence, "2");
    job.state = "connected";
    if (loseCreationResponse) {
      loseCreationResponse = false;
      return Response.json({ error: "MIGRATION_UNAVAILABLE" }, { status: 503 });
    }
    return Response.json(receipt);
  }
  const operations = new Map();
  const devices = [];
  const revoked = [];
  const tokensByAccess = new Map();
  const tokensByRefresh = new Map();
  const deviceByAccount = new Map();
  let tokenCount = 0;
  function issue(address) {
    const index = tokenCount++;
    const tokens = {
      user: { id: accounts.get(address), email: address },
      access_token: "access-" + index,
      refresh_token: "refresh-" + index,
      expires_in: 60,
    };
    tokensByAccess.set("Bearer " + tokens.access_token, tokens.user);
    tokensByRefresh.set(tokens.refresh_token, tokens.user);
    return tokens;
  }
  let clock = Date.now();
  let allowed = true;
  let handler;
  const device = await createTestServer(t, (req, res) => handler(req, res));
  const { origin } = device;
  const publicOrigin = publicEntry
    ? (await createTestServer(t, (req, res) => handler(req, res))).origin
    : undefined;

  const projectRef = CLOUD_TARGETS.development.projectRef;
  const sql = connectWebDatabase(databaseUrl, { projectRef, allowLocal: true });
  t.after(() => sql.end({ timeout: 1 }));
  const store = createSessionStore(sql, randomBytes(32));
  const upstream = createDevUpstream({
    projectRef,
    publicKey: "sb_publishable_test",
    now: () => clock,
    entryTransferEnabled: dateTransfer,
    tagManagementEnabled: tagManagement,
    categoryOrderEnabled,
    categoryLifecycleEnabled,
    entryStructureEnabled,
    entryBoardToolsEnabled,
    kanbanManagementEnabled,
    memoDeletionEnabled,
    universeRelationEnabled,
    memoImagesEnabled,
    journalPlanningEnabled,
    cabinetManagementEnabled,
    fetch: async (url, options) => {
      assert.equal(url.origin, "https://" + projectRef + ".supabase.co");
      assert.equal(options.headers.apikey, "sb_publishable_test");
      assert.equal(options.headers.origin, undefined);
      const body = options.body ? JSON.parse(options.body) : undefined;
      const user = tokensByAccess.get(options.headers.authorization);
      const migration = url.pathname.match(
        /^\/functions\/v1\/wjb-gateway\/v2\/migrations\/([a-f0-9-]+)\/([a-z_]+)$/,
      );
      if (migration) return createInGateway(user, migration[1], migration[2], body);
      switch (url.pathname) {
        case "/auth/v1/otp":
          assert.deepEqual(body, { email: body.email, create_user: false });
          sent.push(body.email);
          return Response.json({}, { status: accounts.has(body.email) ? 200 : 422 });
        case "/auth/v1/verify":
          assert.equal(body.type, "email");
          if (!accounts.has(body.email) || body.token !== code) return Response.json({}, { status: 403 });
          return Response.json(issue(body.email));
        case "/auth/v1/token":
          assert.equal(url.searchParams.get("grant_type"), "refresh_token");
          assert.ok(tokensByRefresh.has(body.refresh_token));
          return Response.json(issue(tokensByRefresh.get(body.refresh_token).email));
        case "/auth/v1/logout":
          assert.equal(url.searchParams.get("scope"), "local");
          revoked.push(options.headers.authorization);
          return new Response(null, { status: 204 });
        case "/functions/v1/wjb-gateway/v2/account/usage":
          assert.equal(body.deviceId, deviceByAccount.get(user.id));
          assert.deepEqual(body.params, {});
          return Response.json({
            used: { images: user.email === email ? 8 * 1024 : 0, spaces: 2, records: 640 },
            limits: { images: 10 * 1024, spaces: 2, records: null },
            admin: accountAdmin && user.email === email,
            project: { images: 999, imagesLimit: 10000, db: 999, dbLimit: 10000 },
            suspended: user.email === secondEmail,
          });
        case "/functions/v1/wjb-gateway/v2/account/admin_list":
          assert.equal(body.deviceId, deviceByAccount.get(user.id));
          if (!accountAdmin || user.email !== email)
            return Response.json({ error: "ACCOUNT_NOT_ADMIN" }, { status: 403 });
          return Response.json({ accounts: [] });
        case "/functions/v1/wjb-gateway/v2/account/admin_invite":
          assert.equal(body.deviceId, deviceByAccount.get(user.id));
          if (!accountAdmin || user.email !== email)
            return Response.json({ error: "ACCOUNT_NOT_ADMIN" }, { status: 403 });
          assert.equal(body.params.email, "fixture-invited@example.test");
          return Response.json({ invited: true, created: true });
        case "/functions/v1/wjb-gateway/v2/lifecycle/delete_space": {
          assert.equal(body.deviceId, deviceByAccount.get(user.id));
          const { workspaceId } = body.params;
          assert.deepEqual(body.params, { workspaceId });
          lifecycleCalls.push({ workspaceId });
          deletedSpaces.add(workspaceId);
          return Response.json({ workspaceId, state: "purging" });
        }
        case "/functions/v1/wjb-gateway/v2/lifecycle/delete_account":
          assert.equal(body.deviceId, deviceByAccount.get(user.id));
          assert.deepEqual(body.params, {});
          lifecycleCalls.push({ accountId: user.id });
          if (accountAdmin && user.email === email)
            return Response.json({ error: "ACCOUNT_ADMIN_FIXED" }, { status: 403 });
          return Response.json({ userId: user.id, state: "purging" });
        case "/functions/v1/wjb-gateway/v2/me":
          assert.equal(options.method, "GET");
          assert.match(options.headers.authorization, /^Bearer access-/);
          return Response.json({ accountId: user.id, sessionActive: true, project: "development" });
        case "/functions/v1/wjb-gateway/v2/devices":
          assert.match(body.deviceId, /^[0-9a-f-]{36}$/);
          devices.push(body.deviceId);
          deviceByAccount.set(user.id, body.deviceId);
          return Response.json({ ...body, registered: true });
        case "/functions/v1/wjb-gateway/v2/read/list":
          assert.deepEqual(body, { deviceId: deviceByAccount.get(user.id), params: {} });
          if (!allowed) return Response.json({ error: "ACCESS_REVOKED" }, { status: 403 });
          return Response.json({
            workspaces: [
              ...published(user).map((job) => ({ workspaceId: job.header.workspaceId, workspace: job.look })),
              ...(user.email === email
                ? [
                    {
                      workspaceId: spaceId,
                      workspace: {
                        ...(settingsChange
                          ? JSON.parse(settingsChange.value.value).workspace
                          : initialAppearance),
                        path: "/private",
                      },
                    },
                    ...(weeklyLayout
                      ? [{ workspaceId: emptySpaceId, workspace: { name: "빈 검증 공간", color: "c7" } }]
                      : []),
                  ]
                : []),
            ].filter(({ workspaceId }) => !deletedSpaces.has(workspaceId)),
          });
        case "/functions/v1/wjb-gateway/v2/memo-image/grant": {
          assert.ok(memoImagesEnabled);
          assert.equal(body.deviceId, deviceByAccount.get(user.id));
          const params = body.params;
          if (user.email !== email || params.workspaceId !== spaceId)
            return Response.json({}, { status: 404 });
          assert.equal(params.origin, origin);
          const previous = memoUploads.get(params.objectId);
          if (previous) assert.deepEqual(previous.params, params);
          const upload = randomBytes(32).toString("base64url");
          memoUploads.set(params.objectId, { params, upload, content: previous?.content });
          return Response.json({ upload, ready: Boolean(previous?.content) });
        }
        case `/functions/v1/wjb-gateway/v2/workspaces/${spaceId}/assets/${imageObject}/content`:
        case `/functions/v1/wjb-gateway/v2/workspaces/${spaceId}/assets/${maxImageObject}/content`:
          assert.equal(options.headers["x-wjb-device-id"], deviceByAccount.get(user.id));
          assert.equal(options.headers["x-wjb-generation"], "1");
          if (!allowed || user.email !== email) return Response.json({}, { status: 403 });
          return new Response(
            url.pathname.includes(maxImageObject) ? Buffer.alloc(maxImageBytes) : imageBytes,
            { headers: { "content-type": "application/octet-stream" } },
          );
        case "/functions/v1/wjb-gateway/v2/read/header":
        case "/functions/v1/wjb-gateway/v2/read/records":
        case "/functions/v1/wjb-gateway/v2/sync/pull":
        case "/functions/v1/wjb-gateway/v2/sync/push": {
          if (deletedSpaces.has(body.params.workspaceId))
            return Response.json({ error: "READ_NOT_FOUND" }, { status: 404 });
          const created = published(user).find((job) => job.header.workspaceId === body.params.workspaceId);
          if (created) {
            assert.equal(body.deviceId, deviceByAccount.get(user.id));
            if (url.pathname.endsWith("/header"))
              return Response.json({
                workspaceId: body.params.workspaceId,
                manifestHash: manifest,
                header: { sourceSchema: 20 },
              });
            if (url.pathname.endsWith("/records"))
              return Response.json({ records: [...created.pages.values()].flat(), more: false });
            if (url.pathname.endsWith("/pull")) return Response.json({ changes: [], more: false, next: "0" });
          }
          if (weeklyLayout && body.params.workspaceId === emptySpaceId && user.email === email) {
            assert.equal(body.deviceId, deviceByAccount.get(user.id));
            if (url.pathname.endsWith("/header"))
              return Response.json({
                workspaceId: emptySpaceId,
                manifestHash: manifest,
                header: { sourceSchema: 20 },
              });
            if (url.pathname.endsWith("/records"))
              return Response.json({ records: [], more: false, next: null });
            if (url.pathname.endsWith("/pull")) return Response.json({ changes: [], more: false, next: "0" });
          }
          if (body.params.workspaceId !== spaceId || user.email !== email)
            return Response.json({ error: "READ_NOT_FOUND" }, { status: 404 });
          assert.equal(body.deviceId, deviceByAccount.get(user.id));
          if (url.pathname.endsWith("/header"))
            return Response.json({
              workspaceId: spaceId,
              manifestHash: manifest,
              header: { sourceSchema: 20 },
            });
          if (url.pathname.endsWith("/records")) {
            assert.equal(body.params.manifestHash, manifest);
            if (
              body.params.limit === 1 &&
              ["cabi_note", "cabi_board", "week_note", "knowledge_card", "universe_relation"].includes(
                body.params.after?.[0],
              )
            ) {
              const key = (BigInt("0x" + body.params.after[1]) + 1n).toString(16).padStart(64, "0");
              const records = [...libraryRows, ...additionalBoardRecords].filter(
                (row) => row.key === key && row.table === body.params.after[0],
              );
              return Response.json({ records, more: false });
            }
            if (body.params.after) {
              assert.deepEqual(body.params.after, ["entry_item", itemKey]);
              return Response.json({
                records: [
                  {
                    table: "kanban_section",
                    key: sectionKey,
                    value: { id: "parking", name: "파킹랏", sort_order: 0 },
                  },
                  {
                    table: "weekly_summary",
                    key: summaryKey,
                    value: oldSummary,
                  },
                  ...(weeklyLayout
                    ? [
                        ...libraryRows,
                        ...oldKanbanRows,
                        {
                          table: "category",
                          key: categoryBKey,
                          value: otherCategory,
                        },
                        {
                          table: "entry_item",
                          key: "1".repeat(64),
                          value: {
                            ...entryFixture,
                            id: "entry-b",
                            date: otherFixtureDate,
                            category_id: "category-b",
                            text: "운영 점검 기록",
                            due_date: fixtureDate,
                          },
                        },
                        {
                          table: "day_memo",
                          key: "2".repeat(64),
                          value: { date: otherFixtureDate, text: "운영 점검 메모" },
                        },
                        // 휴일 시험은 고정 날짜를 쓰므로 오늘 기준 연차가 같은 날에 겹치지 않게 뺀다
                        ...(calendarPolicy
                          ? []
                          : [
                              {
                                table: "day_mark",
                                key: "0".repeat(64),
                                value: { date: otherFixtureDate, kind: "leave", label: null },
                              },
                            ]),
                        { table: "tag", key: tagBKey, value: seededTag },
                        {
                          table: "category_tag",
                          key: categoryBTagKey,
                          value: { category_id: "category-b", tag_id: "tag-b" },
                        },
                      ]
                    : []),
                ],
                more: false,
                next: null,
              });
            }
            return Response.json({
              records: [
                calendarPolicy
                  ? {
                      ...initialSettings,
                      value: {
                        key: "settings",
                        value: JSON.stringify({
                          ...initialPreferences,
                          holiday: calendarPolicy,
                        }),
                      },
                    }
                  : initialSettings,
                {
                  table: "category",
                  key: categoryKey,
                  value: { ...categoryFixture, name: categoryName },
                },
                { table: "entry_item", key: itemKey, value: entryFixture },
                ...(categoryLifecycleEnabled ? lifecycleRecords : []),
                ...additionalBoardRecords,
                ...(importantItems
                  ? [
                      {
                        table: "entry_item",
                        key: "37".repeat(32),
                        value: {
                          ...entryFixture,
                          id: "overdue",
                          text: "지난 마감 항목",
                          date: oldDate,
                          due_date: oldDate,
                          flagged: 1,
                        },
                      },
                      {
                        table: "entry_item",
                        key: "38".repeat(32),
                        value: {
                          ...entryFixture,
                          id: "ordinary-done",
                          text: "일반 완료 항목",
                          seq: 2,
                          completion_was_flagged: 0,
                          flag_done_at: new Date().toISOString(),
                        },
                      },
                    ]
                  : []),
              ],
              more: true,
              next: ["entry_item", itemKey],
            });
          }
          if (url.pathname.endsWith("/pull")) {
            const after = Number(body.params.after);
            return Response.json({
              changes: [
                { table: "entry_item", key: itemKey, value: row, rev: entrySeq, seq: String(entrySeq) },
                ...summaryChanges.values(),
                ...entryWrites.values(),
                ...(settingsChange ? [settingsChange] : []),
              ]
                .filter((change) => Number(change.seq) > after)
                .sort((a, b) => Number(a.seq) - Number(b.seq)),
              more: false,
              next: String(seq),
            });
          }
          const {
            opId,
            changes,
            kanbanMove,
            entryTransfer,
            tagManage,
            categoryOrder,
            categoryLifecycle,
            entryStructure,
            entryBulkState,
            kanbanManage,
            cabinetManage,
            memoDelete,
            memoRestore,
            journalPlan,
            universeRelation,
          } = body.params;
          if (universeRelation) {
            assert.ok(universeRelationEnabled);
            const { action, baseRev, from, to, type, note, swap } = universeRelation;
            const table = "universe_relation";
            const key = universeRelation.key ?? hash([table, [opId]]);
            const prior = entryWrites.get(key) ?? additionalBoardRecords.find((row) => row.key === key);
            const replay = operations.get(opId);
            if (replay) {
              assert.deepEqual(replay.universeRelation, universeRelation);
              return Response.json({ ...replay.receipt, replayed: true });
            }
            if (action !== "create" && (!prior || baseRev !== (prior.rev ?? 0)))
              return Response.json({ applied: false });
            const stamp = new Date().toISOString();
            const value = { ...prior?.value, updated_at: stamp, revision: (prior?.value.revision ?? 0) + 1 };
            if (action === "create")
              Object.assign(value, {
                id: opId,
                created_at: stamp,
                from_kind: from.kind,
                from_id: from.id,
                from_week: from.week,
                to_kind: to.kind,
                to_id: to.id,
                to_week: to.week,
              });
            if (action === "create" || action === "update")
              Object.assign(value, { relation_type: type, note });
            if (swap) {
              for (const field of ["kind", "id", "week"])
                [value["from_" + field], value["to_" + field]] = [
                  prior.value["to_" + field],
                  prior.value["from_" + field],
                ];
            }
            value.deleted_at = action === "delete" ? stamp : null;
            writeFixtureRecord(table, key, value, prior?.rev ?? 0);
            const receipt = { applied: true, key, rev: (prior?.rev ?? 0) + 1 };
            operations.set(opId, { universeRelation, receipt });
            return Response.json(receipt);
          }
          if (journalPlan) {
            assert.ok(journalPlanningEnabled);
            const replay = operations.get(opId);
            if (replay) {
              assert.deepEqual(replay.journalPlan, journalPlan);
              return Response.json({ applied: true, replayed: true });
            }
            if (journalPlan.head !== String(seq)) return Response.json({ applied: false });
            for (const change of journalPlan.changes)
              writeFixtureRecord(change.table, change.key, change.value, change.baseRev ?? 0);
            operations.set(opId, { journalPlan });
            return Response.json({ applied: true });
          }
          if (memoRestore) {
            const inverse = operations.get(memoRestore)?.inverse;
            if (!inverse) return Response.json({ applied: false });
            for (const row of inverse) {
              const current = entryWrites.get(row.key);
              writeFixtureRecord(row.table, row.key, row.value, current.rev);
            }
            operations.delete(memoRestore);
            return Response.json({ applied: true });
          }
          if (memoDelete) {
            assert.ok(memoDeletionEnabled);
            const { table, key, baseRev, objects } = memoDelete;
            const replay = operations.get(opId);
            if (replay) {
              assert.deepEqual(replay.memoDelete, memoDelete);
              return Response.json({ applied: true, replayed: true, undoable: true });
            }
            const initial = [...libraryRows, ...additionalBoardRecords].find((row) => row.key === key);
            const board = entryWrites.get(key) ?? initial;
            if (!board || table !== board.table || baseRev !== (board.rev ?? 0))
              return Response.json({ applied: false });
            const doc = JSON.parse(board.value.doc);
            if (!objects.every((id) => doc.boxes.some((box) => box.id === id)))
              return Response.json({ applied: false });
            doc.boxes = doc.boxes.filter((box) => !objects.includes(box.id));
            if (doc.edges)
              doc.edges = doc.edges.filter(
                (edge) => !objects.includes(edge.from) && !objects.includes(edge.to),
              );
            const inverse = [board];
            for (const link of [...libraryRows, ...additionalBoardRecords]) {
              const belongs =
                table === "week_note"
                  ? link.table === "note_entry_link" && link.value.note_week_id === board.value.week_id
                  : link.table === "cabi_entry_link" && link.value.board_id === board.value.id;
              if (belongs && objects.includes(link.value.box_id)) {
                inverse.push(link);
                writeFixtureRecord(link.table, link.key, null);
              }
            }
            writeFixtureRecord(table, key, { ...board.value, doc: JSON.stringify(doc) }, baseRev);
            operations.set(opId, { memoDelete, inverse });
            return Response.json({ applied: true, undoable: true });
          }
          if (changes?.[0]?.table === "day_mark") {
            const [change] = changes;
            assert.equal(changes.length, 1);
            const previous = operations.get(opId);
            if (previous) {
              assert.deepEqual(changes, previous);
              return Response.json({ applied: true, replayed: true });
            }
            const current = entryWrites.get(change.key);
            const initial = additionalBoardRecords.find(({ key }) => key === change.key);
            const rev = current?.rev ?? (initial ? 0 : null);
            if (change.baseRev !== rev) return Response.json({ applied: false });
            if (change.value) assert.equal(change.key, hash(["day_mark", [change.value.date]]));
            writeFixtureRecord("day_mark", change.key, change.value, rev ?? 0);
            operations.set(opId, changes);
            if (loseDayMarkReply) {
              loseDayMarkReply = false;
              return Response.json({}, { status: 503 });
            }
            return Response.json({ applied: true });
          }
          if (cabinetManage) {
            assert.ok(cabinetManagementEnabled && weeklyLayout);
            const { action, title, url, categories, before, head } = cabinetManage;
            if (head !== String(seq)) return Response.json({ applied: false });
            const key = action === "create" ? hash(["cabinet_item", [opId]]) : cabinetManage.key;
            if (action === "create")
              writeFixtureRecord("cabinet_item", key, {
                id: opId,
                title,
                target: url,
                kind: "link",
                sort_order: 2,
              });
            if (action === "move") {
              assert.equal(before, linkKey);
              const first = libraryRows.find((row) => row.key === linkKey).value;
              const entry = entryWrites.get(key);
              writeFixtureRecord("cabinet_item", linkKey, { ...first, sort_order: 2 });
              writeFixtureRecord("cabinet_item", key, { ...entry.value, sort_order: 1 }, entry.rev);
            } else {
              const { id } = entryWrites.get(key).value;
              for (const [linkKey, stored] of entryWrites) {
                if (stored.table === "cabinet_link" && stored.value?.item_id === id)
                  writeFixtureRecord("cabinet_link", linkKey, null, stored.rev);
              }
              for (const category of categories) {
                const categoryId = { [categoryKey]: "category-a", [categoryBKey]: "category-b" }[category];
                assert.ok(categoryId);
                writeFixtureRecord("cabinet_link", hash(["cabinet_link", [id, categoryId]]), {
                  item_id: id,
                  category_id: categoryId,
                  entry_id: null,
                });
              }
            }
            return Response.json({ applied: true, key });
          }
          if (kanbanManage) {
            assert.ok(kanbanManagementEnabled && weeklyLayout);
            if (operations.has(opId)) {
              const { command, result } = operations.get(opId);
              assert.deepEqual(kanbanManage, command);
              return Response.json({ ...result, replayed: true });
            }
            if (kanbanManage.head !== String(seq)) return Response.json({ applied: false });
            const { action } = kanbanManage;
            const section = action === "section-create" ? opId : kanbanManage.section;
            const key = hash(["kanban_section", [section]]);
            const current = entryWrites.get(key);
            const result = { applied: true, section };
            if (action === "card-create") {
              const { category, date, text } = kanbanManage;
              result.key = hash(["entry_item", [opId]]);
              writeFixtureRecord("entry_item", result.key, {
                ...entryFixture,
                id: opId,
                text,
                date,
                category_id: category,
                seq: seq + 1,
                kanban_section_id: section === "todo" || section === "done" ? null : section,
                flag_done_at: section === "done" ? new Date().toISOString() : null,
              });
            } else {
              const prefs = structuredClone(
                settingsChange ? JSON.parse(settingsChange.value.value) : initialPreferences,
              );
              const columns = ((prefs.ui ??= {}).kanbanColumns ??= { order: [], icons: {} });
              if (action === "section-create" || action === "section-edit")
                writeFixtureRecord(
                  "kanban_section",
                  key,
                  {
                    id: section,
                    name: kanbanManage.name,
                    color: kanbanManage.color,
                    sort_order: current?.value.sort_order ?? 2,
                  },
                  current?.rev,
                );
              if (action === "section-order") columns.order = kanbanManage.order;
              if (Object.hasOwn(kanbanManage, "icon")) {
                if (kanbanManage.icon) columns.icons[section] = kanbanManage.icon;
                else delete columns.icons[section];
              }
              if (action === "section-delete") {
                writeFixtureRecord("kanban_section", key, null, current.rev);
                columns.order = columns.order.filter((id) => id !== section);
                delete columns.icons[section];
                for (const entry of entryWrites.values()) {
                  if (entry.value?.kanban_section_id === section)
                    writeFixtureRecord(
                      "entry_item",
                      entry.key,
                      { ...entry.value, kanban_section_id: null },
                      entry.rev,
                    );
                }
              }
              settingsChange = {
                ...initialSettings,
                rev: (settingsChange?.rev ?? 0) + 1,
                seq: String(++seq),
                value: { key: "settings", value: JSON.stringify(prefs) },
              };
            }
            operations.set(opId, { command: kanbanManage, result });
            return Response.json(result);
          }
          if (entryStructure || entryBulkState) {
            const state = new Map([
              [itemKey, { table: "entry_item", key: itemKey, value: row, rev: entrySeq }],
            ]);
            for (const candidate of additionalBoardRecords) {
              if (candidate.table === "entry_item") state.set(candidate.key, { ...candidate, rev: 0 });
            }
            for (const [key, candidate] of entryWrites)
              if (candidate.table === "entry_item") state.set(key, candidate);
            const cell = (day, category) =>
              [...state.values()]
                .filter(({ value }) => value?.date === day && value.category_id === category)
                .map(({ key, value }) => ({ ...value, key }))
                .sort((a, b) => a.seq - b.seq);

            if (entryBulkState) {
              assert.ok(
                (entryBulkState.scope === "kanban" ? kanbanManagementEnabled : entryBoardToolsEnabled) &&
                  weeklyLayout,
              );
              if (operations.has(opId)) {
                const { command, count } = operations.get(opId);
                assert.deepEqual(entryBulkState, command);
                return Response.json({ applied: true, count, replayed: true });
              }
              if (entryBulkState.head !== String(seq)) return Response.json({ applied: false });
              const { action, keys } = entryBulkState;
              const selected = new Set(keys);
              const sources = new Map(
                keys.map((key) => {
                  const { date, category_id: work } = state.get(key).value;
                  return [JSON.stringify([date, work]), { date, work }];
                }),
              );
              if (entryBulkState.scope !== "kanban" && sources.size !== 1)
                return Response.json({ applied: false });
              const currentRows = [...sources].flatMap(([group, { date, work }]) =>
                cell(date, work).map((record) => ({
                  ...record,
                  edit: true,
                  doneAt: record.flag_done_at,
                  cell: group,
                })),
              );
              const { affected } = bulkCandidates(currentRows, selected, action);
              // 실제 서버(written_at)처럼 한 명령의 완료 시각은 하나 — 기록마다 따로 구하면 밀리초가
              // 넘어갈 때 본 항목과 세부 항목의 완료 시각이 달라져 함께 완료 취소되지 않는다(칸반 일괄 포함)
              const doneAt = new Date().toISOString();
              for (const { key } of affected) {
                const record = state.get(key);
                const value = { ...record.value };
                if (action === "complete") {
                  value.completion_was_flagged = value.flagged;
                  value.flagged = 0;
                  value.flag_done_at = doneAt;
                } else {
                  value.flagged = value.completion_was_flagged ?? 1;
                  value.flag_done_at = null;
                }
                if (value.depth === 0) value.kanban_section_id = null;
                entryWrites.set(key, { ...record, value, rev: record.rev + 1, seq: String(++seq) });
              }
              operations.set(opId, { command: entryBulkState, count: affected.length });
              return Response.json({ applied: true, count: affected.length });
            }

            assert.ok(entryStructureEnabled && weeklyLayout);
            if (operations.has(opId)) {
              assert.deepEqual(entryStructure, operations.get(opId));
              return Response.json({ applied: true, replayed: true });
            }
            if (entryStructure.head !== String(seq)) return Response.json({ applied: false });
            const selected = state.get(entryStructure.key);
            assert.equal(entryStructure.baseRev, selected.rev);
            const source = selected.value;
            const rows = cell(source.date, source.category_id);
            const index = rows.findIndex(({ key }) => key === selected.key);
            const write = (day, category, items) =>
              items.forEach(({ key, ...value }, index) => {
                entryWrites.set(key, {
                  table: "entry_item",
                  key,
                  rev: state.get(key).rev + 1,
                  value: { ...value, date: day, category_id: category, seq: index + 1 },
                  seq: String(++seq),
                });
              });
            const { action, target } = entryStructure;
            if (action === "place") {
              const category = target.category === categoryKey ? "category-a" : "category-b";
              const same = source.date === target.date && source.category_id === category;
              const dest = same ? rows : cell(target.date, category);
              const gap = target.anchor
                ? dest.findIndex(({ key }) => key === target.anchor) + Number(target.after)
                : dest.length;
              const plan = moveRows(rows, index, same ? null : dest, gap);
              if (!plan) return Response.json({ applied: false, reason: "position" });
              if (!same) write(source.date, source.category_id, plan.src);
              write(target.date, category, plan.dst);
            } else {
              const operation = action === "delete" ? deleteAt(rows, index) : null;
              const next =
                action === "indent"
                  ? indentAt(rows, index)
                  : action === "outdent"
                    ? outdentAt(rows, index)
                    : (operation?.items ?? moveItem(rows, index, action === "up" ? -1 : 1).items);
              for (const { key } of operation?.removed ?? []) {
                entryWrites.set(key, {
                  table: "entry_item",
                  key,
                  rev: state.get(key).rev + 1,
                  value: null,
                  seq: String(++seq),
                });
              }
              write(source.date, source.category_id, next);
            }
            operations.set(opId, entryStructure);
            return Response.json({ applied: true });
          }
          if (categoryLifecycle) {
            assert.ok(categoryLifecycleEnabled && weeklyLayout);
            if (operations.has(opId)) {
              assert.deepEqual(categoryLifecycle, operations.get(opId));
              return Response.json({ applied: true, replayed: true });
            }
            if (categoryLifecycle.head !== String(seq)) return Response.json({ applied: false });
            const { key, action, date } = categoryLifecycle;
            if (action === "delete" && key !== emptyCategoryKey)
              return Response.json({ applied: false, reason: "not-empty" });
            const category =
              key === categoryKey ? "category-a" : key === categoryBKey ? "category-b" : "category-empty";
            const period = lifecycleRecords.find(
              ({ table, value }) => table === "category_period" && value.category_id === category,
            );
            const current = entryWrites.get(period.key) ?? { ...period, rev: 0 };
            if (action === "delete")
              entryWrites.set(key, { table: "category", key, value: null, rev: 1, seq: String(++seq) });
            const value =
              action === "delete" ? null : { ...current.value, end_date: action === "archive" ? date : null };
            entryWrites.set(period.key, { ...period, value, rev: current.rev + 1, seq: String(++seq) });
            operations.set(opId, categoryLifecycle);
            return Response.json({ applied: true });
          }
          if (categoryOrder) {
            assert.ok(categoryOrderEnabled && weeklyLayout);
            if (operations.has(opId)) {
              assert.deepEqual(categoryOrder, operations.get(opId));
              return Response.json({ applied: true, replayed: true });
            }
            if (categoryOrder.head !== String(seq)) return Response.json({ applied: false });
            const state = new Map([
              [categoryKey, categoryFixture],
              [categoryBKey, otherCategory],
            ]);
            for (const [key, row] of entryWrites) if (row.table === "category") state.set(key, row.value);
            const rows = [...state.keys()].sort((a, b) => state.get(a).sort_order - state.get(b).sort_order);
            const index = rows.indexOf(categoryOrder.key);
            if (index < 0) return Response.json({ applied: false });
            rows.splice(index, 1);
            const destination =
              categoryOrder.before === null ? rows.length : rows.indexOf(categoryOrder.before);
            if (destination < 0) return Response.json({ applied: false });
            rows.splice(destination, 0, categoryOrder.key);
            rows.forEach((key, index) => {
              const rev = (entryWrites.get(key)?.rev ?? 0) + 1;
              const value = { ...state.get(key), sort_order: index + 1 };
              entryWrites.set(key, { table: "category", key, value, rev, seq: String(++seq) });
            });
            operations.set(opId, categoryOrder);
            return Response.json({ applied: true });
          }
          if (tagManage) {
            assert.ok(tagManagement && weeklyLayout);
            if (operations.has(opId)) {
              assert.deepEqual(operations.get(opId), tagManage);
              return Response.json({ applied: true, replayed: true });
            }
            if (tagManage.head !== String(seq)) return Response.json({ applied: false });
            const state = new Map([[tagBKey, { value: seededTag, rev: 0 }]]);
            for (const [key, row] of entryWrites) if (row.table === "tag") state.set(key, row);
            const current = [...state].filter(([, row]) => row.value);
            const { action, key, name, direction } = tagManage;
            const duplicate =
              name &&
              current.some(
                ([recordKey, row]) =>
                  recordKey !== key && row.value.name.toLowerCase() === name.toLowerCase(),
              );
            if (duplicate) return Response.json({ applied: false, reason: "name" });
            const write = (key, value, table = "tag") => {
              const rev = (entryWrites.get(key)?.rev ?? 0) + 1;
              entryWrites.set(key, { table, key, value, rev, seq: String(++seq) });
            };
            if (action === "create") {
              const id = randomUUID();
              const order = Math.max(0, ...current.map(([, row]) => row.value.sort_order)) + 1;
              write(hash(["tag", [id]]), { id, name, sort_order: order });
            } else {
              const entry = state.get(key)?.value;
              if (!entry) return Response.json({ applied: false });
              if (action === "rename") write(key, { ...entry, name });
              else if (action === "delete") {
                write(key, null);
                if (key === tagBKey) write(categoryBTagKey, null, "category_tag");
              } else {
                current.sort((a, b) => a[1].value.sort_order - b[1].value.sort_order);
                const index = current.findIndex(([candidate]) => candidate === key);
                const [other, row] = current[index + (direction === "up" ? -1 : 1)];
                write(key, { ...entry, sort_order: row.value.sort_order });
                write(other, { ...row.value, sort_order: entry.sort_order });
              }
            }
            operations.set(opId, tagManage);
            return Response.json({ applied: true });
          }
          if (entryTransfer) {
            assert.ok(dateTransfer);
            const original = operations.get(opId);
            if (original) {
              assert.deepEqual(entryTransfer, original.entryTransfer);
              return Response.json({ ...original.receipt, replayed: true });
            }
            assert.equal(entryTransfer.key, itemKey);
            if (entryTransfer.head !== String(seq) || entryTransfer.baseRev !== entrySeq)
              return Response.json({ applied: false });
            let key = itemKey;
            if (entryTransfer.mode === "copy") {
              const id = randomUUID();
              key = hash(["entry_item", [id]]);
              entryWrites.set(key, {
                table: "entry_item",
                key,
                rev: 1,
                seq: String(++seq),
                value: { ...row, id, date: entryTransfer.date },
              });
            } else {
              row = { ...row, date: entryTransfer.date };
              entrySeq = ++seq;
            }
            const receipt = { applied: true, transfer: { key, count: 1 } };
            operations.set(opId, { entryTransfer, receipt });
            if (loseTransferReply) {
              loseTransferReply = false;
              return Response.json({}, { status: 503 });
            }
            return Response.json(receipt);
          }
          if (changes?.[0].table === "category") {
            const previous = operations.get(opId);
            if (previous) {
              assert.deepEqual(changes, previous.changes);
              return Response.json({ ...previous.receipt, replayed: true });
            }
            for (const change of changes) {
              const current = entryWrites.get(change.key);
              const seeded =
                change.key === categoryKey ||
                (weeklyLayout && [categoryBKey, tagBKey, categoryBTagKey].includes(change.key));
              const rev = current?.rev ?? (seeded ? 0 : null);
              if (change.baseRev !== rev) return Response.json({ applied: false });
            }
            const records = changes.map(({ table, key, value, baseRev }) => {
              if (key === categoryKey) {
                assert.equal(value.id, categoryFixture.id);
                assert.equal(value.created_at, categoryFixture.created_at);
                assert.equal(value.nudge_snoozed_until, categoryFixture.nudge_snoozed_until);
                assert.equal(value.sort_order, categoryFixture.sort_order);
              }
              if (table === "entry_item") {
                assert.ok([0, 1].includes(value.depth));
                assert.equal(value.flagged, 0);
                assert.equal(value.start_time, null);
              }
              const change = { table, key, value, rev: (baseRev ?? 0) + 1, seq: String(++seq) };
              entryWrites.set(key, change);
              return { key, rev: change.rev };
            });
            const receipt = { applied: true, records };
            operations.set(opId, { changes, receipt });
            if (loseEntryReply) {
              loseEntryReply = false;
              return Response.json({}, { status: 503 });
            }
            return Response.json(receipt);
          }
          if (kanbanMove) {
            if (kanbanManagementEnabled) {
              const { key, to, baseRev } = kanbanMove;
              const entry = entryWrites.get(key) ?? { value: row, rev: entrySeq };
              if (baseRev !== entry.rev) return Response.json({ applied: false });
              const target = [...entryWrites.values()].find(
                ({ table, value }) => table === "kanban_section" && value?.id === to,
              );
              const from = [...entryWrites.values()].find(
                ({ table, value }) =>
                  table === "kanban_section" && value?.id === entry.value.kanban_section_id,
              );
              const done = entry.value.flag_done_at && !entry.value.flagged;
              writeFixtureRecord(
                "entry_item",
                key,
                {
                  ...entry.value,
                  flagged: to === "done" ? 0 : entry.value.flagged,
                  kanban_section_id: target ? to : null,
                  flag_done_at: to === "done" ? new Date().toISOString() : null,
                },
                entry.rev,
              );
              writeFixtureRecord("item_status_log", hash(["log", [opId]]), {
                item_id: entry.value.id,
                from_name: done ? "DONE" : (from?.value.name ?? "TODO"),
                to_name: target?.value.name ?? to.toUpperCase(),
                changed_at: new Date().toISOString(),
              });
              return Response.json({ applied: true });
            }
            assert.equal(kanbanMove.key, itemKey);
            if (operations.has(opId)) {
              assert.deepEqual(operations.get(opId), kanbanMove);
              return Response.json({ applied: true, replayed: true });
            }
            if (kanbanMove.baseRev !== entrySeq) return Response.json({ applied: false });
            assert.ok(["done", "todo"].includes(kanbanMove.to));
            operations.set(opId, kanbanMove);
            row =
              kanbanMove.to === "done"
                ? {
                    ...row,
                    flagged: 0,
                    completion_was_flagged: row.flagged,
                    flag_done_at: new Date().toISOString(),
                    kanban_section_id: null,
                  }
                : {
                    ...row,
                    flagged: row.completion_was_flagged,
                    flag_done_at: null,
                    kanban_section_id: null,
                  };
            entrySeq = ++seq;
            if (loseStatusReply) {
              loseStatusReply = false;
              return Response.json({}, { status: 503 });
            }
            return Response.json({ applied: true });
          }
          if (changes[0].table === "app_meta") {
            const { key, baseRev, value } = changes[0];
            assert.equal(key, appearanceKey);
            assert.equal(value.key, "settings");
            assert.equal(JSON.parse(value.value).nudgeWeeks, 7);
            const replay = operations.get(opId);
            if (replay) {
              assert.deepEqual(replay.changes, changes);
              return Response.json({ ...replay.receipt, replayed: true });
            }
            const rev = settingsChange?.rev ?? 0;
            if (rev !== baseRev) return Response.json({ applied: false });
            settingsChange = { table: "app_meta", key, value, rev: rev + 1, seq: String(++seq) };
            const receipt = { applied: true, records: [settingsChange] };
            operations.set(opId, { changes, receipt });
            return Response.json(receipt);
          }
          if (["week_note", "cabi_board"].includes(changes?.[0]?.table)) {
            const [change] = changes;
            const seed = [...libraryRows, ...additionalBoardRecords].find(({ key }) => key === change.key);
            const previous = entryWrites.get(change.key);
            const revision = previous?.rev ?? (seed ? 0 : null);
            if (change.baseRev !== revision) return Response.json({ applied: false });
            writeFixtureRecord(change.table, change.key, change.value, revision ?? 0);
            return Response.json({ applied: true });
          }
          if (
            memoImagesEnabled &&
            ["note_asset", "cabi_asset"].includes(changes?.[0]?.table) &&
            ["week_note", "cabi_board"].includes(changes?.at(-1)?.table)
          ) {
            const board = changes.at(-1);
            const images = changes.slice(0, -1);
            const replay = operations.get(opId);
            if (replay) {
              assert.deepEqual(replay.changes, changes);
              return Response.json({ applied: true, replayed: true });
            }
            for (const image of images) {
              const upload = memoUploads.get(image.value.dataRef.objectId);
              if (!upload?.content) return Response.json({ error: "SYNC_ASSET_NOT_READY" }, { status: 400 });
              assert.deepEqual(image.value.dataRef, {
                objectId: image.value.id,
                sha256: upload.params.sha256,
                bytes: upload.content.length,
              });
              assert.equal(image.value.mime, upload.params.mime);
            }
            const previous =
              entryWrites.get(board.key) ??
              [...libraryRows, ...additionalBoardRecords].find(({ key }) => key === board.key);
            if (board.baseRev !== (previous ? (previous.rev ?? 0) : null))
              return Response.json({ applied: false });
            for (const image of images) {
              const box = JSON.parse(board.value.doc).boxes.find(({ asset }) => asset === image.value.id);
              assert.equal(box.asset, image.value.id);
              assert.equal(box.kind, "image");
              assert.equal(image.key, hash([image.table, [image.value.id]]));
              if (image.table === "note_asset") assert.equal(image.value.week_id, board.value.week_id);
              else assert.equal(image.value.owner_id, board.value.id);
              writeFixtureRecord(image.table, image.key, image.value);
            }
            writeFixtureRecord(board.table, board.key, board.value, board.baseRev ?? 0);
            operations.set(opId, { changes });
            if (loseImageCommitReply) {
              loseImageCommitReply = false;
              return Response.json({ error: "UNAVAILABLE" }, { status: 503 });
            }
            return Response.json({ applied: true });
          }
          if (["knowledge_card", "universe_relation"].includes(changes?.[0]?.table)) {
            const [change] = changes;
            const prior =
              entryWrites.get(change.key) ?? additionalBoardRecords.find(({ key }) => key === change.key);
            assert.ok(prior?.value);
            const replay = operations.get(opId);
            if (replay) {
              assert.deepEqual(replay.changes, changes);
              return Response.json({ applied: true, replayed: true });
            }
            if (change.baseRev !== (prior.rev ?? 0)) return Response.json({ applied: false });
            const mutable =
              change.table === "knowledge_card"
                ? ["title", "summary", "conditions", "body", "status", "reviewed_at"]
                : ["note", "deleted_at"];
            const preserved = Object.keys(prior.value).filter(
              (field) => ![...mutable, "revision", "updated_at"].includes(field),
            );
            for (const field of preserved) assert.deepEqual(change.value[field], prior.value[field]);
            assert.equal(change.value.revision, prior.value.revision + 1);
            if (change.value.deleted_at != null)
              assert.equal(change.value.deleted_at, change.value.updated_at);
            if (change.value.status === "draft") assert.equal(change.value.reviewed_at, null);
            if (change.value.status === "reviewed" && prior.value.status !== "reviewed")
              assert.equal(change.value.reviewed_at, change.value.updated_at);
            writeFixtureRecord(change.table, change.key, change.value, prior.rev ?? 0);
            operations.set(opId, { changes });
            return Response.json({ applied: true });
          }
          if (changes.some(({ table }) => table === "cabi_note")) {
            const replay = operations.get(opId);
            if (replay) {
              assert.deepEqual(replay.changes, changes);
              return Response.json({ ...replay.receipt, replayed: true });
            }
            const initial = new Set([
              categoryKey,
              ...(weeklyLayout ? [categoryBKey] : []),
              documentKey,
              ...libraryRows.map(({ key }) => key),
            ]);
            const revision = (key) => entryWrites.get(key)?.rev ?? (initial.has(key) ? 0 : null);
            if (changes.some(({ key, baseRev }) => baseRev !== revision(key)))
              return Response.json({ applied: false });
            for (const { table, key, value } of changes) {
              if (table === "cabi_note" && value) {
                assert.equal(value.format_version, 1);
                assert.ok(value.revision >= 1);
                if (!initial.has(key) && !entryWrites.has(key)) assert.equal(key, hash([table, [value.id]]));
              }
              writeFixtureRecord(table, key, value, revision(key) ?? 0);
            }
            const receipt = { applied: true, records: changes.map(({ key }) => entryWrites.get(key)) };
            operations.set(opId, { changes, receipt });
            return Response.json(receipt);
          }
          const summaryChange = changes[0];
          if (summaryChange.table === "weekly_summary") {
            const { key, value, baseRev } = summaryChange;
            assert.equal(key, summaryRecordKey(value.week_id));
            if (key === summaryKey) {
              assert.equal(value.ai_basis_hash, oldSummary.ai_basis_hash);
              assert.equal(value.ai_saved_at, oldSummary.ai_saved_at);
            }
            const replay = operations.get(opId);
            if (replay) {
              assert.deepEqual(replay.changes, changes);
              return Response.json({ ...replay.receipt, replayed: true });
            }
            const latest = summaryChanges.get(key);
            const rev = latest?.rev ?? (key === summaryKey ? 0 : null);
            if (rev !== baseRev) return Response.json({ applied: false });
            const saved = { table: "weekly_summary", key, value, rev: (rev ?? 0) + 1, seq: String(++seq) };
            summaryChanges.set(key, saved);
            const receipt = { applied: true, records: [saved] };
            operations.set(opId, { changes, receipt });
            return Response.json(receipt);
          }
          if (operations.has(opId)) {
            const replay = operations.get(opId);
            assert.deepEqual(replay.changes, changes);
            return Response.json({ ...replay.receipt, replayed: true });
          }
          assert.equal(changes.length, 1);
          const change = changes[0];
          assert.equal(change.key, itemKey);
          assert.equal(change.table, "entry_item");
          if (change.baseRev !== entrySeq) return Response.json({ applied: false, conflicts: [] });
          assert.equal(change.value.unknown_field, "보존 대상");
          assert.equal(change.value.kanban_section_id, row.kanban_section_id);
          row = change.value;
          entrySeq = ++seq;
          const receipt = {
            applied: true,
            records: [{ table: "entry_item", key: change.key, rev: entrySeq }],
          };
          operations.set(opId, { changes, receipt });
          return Response.json(receipt);
        }
        default: {
          const image = url.pathname.match(/\/assets\/([a-f0-9-]+)\/content$/);
          const content = image && memoUploads.get(image[1])?.content;
          if (content && allowed && user.email === email)
            return new Response(content, { headers: { "content-type": "application/octet-stream" } });
          throw new Error("Unexpected upstream URL");
        }
      }
    },
  });
  handler = createWebHandler({
    origin,
    publicOrigin,
    upstream,
    store,
    now: () => clock,
    vercel,
    workspaceArchiveEnabled,
  });
  return {
    origin,
    publicOrigin,
    sql,
    sent,
    devices,
    revoked,
    store,
    lifecycleCalls,
    completeMemoUpload: (ticket, content) => {
      const upload = [...memoUploads.values()].find((item) => item.upload === ticket);
      assert.ok(upload);
      assert.equal(content.length, upload.params.bytes);
      assert.equal(createHash("sha256").update(content).digest("hex"), upload.params.sha256);
      upload.content = content;
    },
    loseNextImageCommitReply: () => {
      loseImageCommitReply = true;
    },
    loseNextEntryReply: () => {
      loseEntryReply = true;
    },
    loseNextStatusReply: () => {
      loseStatusReply = true;
    },
    loseNextTransferReply: () => {
      loseTransferReply = true;
    },
    loseNextDayMarkReply: () => {
      loseDayMarkReply = true;
    },
    loseNextCreationReply: () => {
      loseCreationResponse = true;
    },
    setSpaceQuota: (value) => {
      spaceQuota = value;
    },
    expireAccess: () => {
      clock += 35000;
    },
    deny: () => {
      allowed = false;
    },
    changeFromDesktop: (text) => {
      row = { ...row, text };
      entrySeq = ++seq;
    },
    dayMarkFromDesktop: (date, kind, label = null) => {
      const key = hash(["day_mark", [date]]);
      writeFixtureRecord(
        "day_mark",
        key,
        { date, kind, label, updated_at: new Date().toISOString() },
        entryWrites.get(key)?.rev ?? 0,
      );
    },
    summaryFromDesktop: (edited) => {
      const previous = summaryChanges.get(summaryKey);
      summaryChanges.set(summaryKey, {
        table: "weekly_summary",
        key: summaryKey,
        value: { ...(previous?.value ?? oldSummary), edited_text: edited },
        rev: (previous?.rev ?? 0) + 1,
        seq: String(++seq),
      });
    },
    request: (path, { payload, cookies, requestOrigin = origin, clientIp } = {}) => {
      const headers = {};
      if (cookies) headers.cookie = cookies;
      if (clientIp) headers["x-vercel-forwarded-for"] = clientIp;
      if (payload) Object.assign(headers, { "content-type": "application/json", origin: requestOrigin });
      return fetch(origin + path, {
        method: payload ? "POST" : "GET",
        headers,
        redirect: "manual",
        body: payload ? JSON.stringify(payload) : undefined,
      });
    },
  };
}

async function createTestServer(t, handler) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  return { origin: "http://127.0.0.1:" + server.address().port };
}

function cookies(response) {
  return response.headers
    .getSetCookie()
    .filter((value) => !value.includes("Max-Age=0"))
    .map((value) => value.split(";")[0])
    .join("; ");
}

test("DEV requests stay invite-only and public failures have the same outcome", async (t) => {
  const { request, sent } = await fixture(t);
  for (const path of [
    "/",
    "/spaces",
    "/app/example/day",
    `/app/${spaceId}/important`,
    "/settings/account",
    "/?profile=local-dev&sample=year",
  ]) {
    assert.equal((await request(path)).headers.get("location"), "/login");
  }
  const health = await (await request("/healthz")).json();
  assert.equal(health.app, "work-journey-board-web");
  assert.equal((await request("/api/spaces/example")).status, 401);
  assert.equal((await request("/api/spaces")).status, 401);
  assert.equal((await request("/terms")).status, 200);
  assert.equal((await request("/privacy")).status, 200);
  const payload = { email, agreed: true, version };
  assert.equal(
    (await request("/api/auth/code", { payload, requestOrigin: "https://elsewhere.invalid" })).status,
    403,
  );
  assert.equal((await request("/api/auth/code", { payload: { ...payload, agreed: false } })).status, 400);
  const registered = await request("/api/auth/code", { payload });
  const unlisted = await request("/api/auth/code", { payload: { ...payload, email: absent } });
  assert.deepEqual(sent, [email, absent]);
  assert.equal(registered.status, 202);
  assert.equal(unlisted.status, 202);
  assert.deepEqual(await registered.json(), await unlisted.json());
  const invalid = await request("/api/auth/verify", { payload: { code }, cookies: cookies(unlisted) });
  assert.deepEqual(await invalid.json(), { error: "CODE_REJECTED" });
  assert.equal(invalid.status, 401);
});

test("the public entry accepts same-origin login while rejecting the preview origin on public requests", async (t) => {
  const { origin, publicOrigin, sent } = await fixture(t, { publicEntry: true });
  const root = await fetch(publicOrigin, { redirect: "manual" });
  assert.equal(root.status, 303);
  assert.equal(root.headers.get("location"), "/login");
  assert.equal((await fetch(publicOrigin + "/api/spaces")).status, 401);
  const issue = (from) =>
    fetch(publicOrigin + "/api/auth/code", {
      method: "POST",
      headers: { origin: from, "content-type": "application/json" },
      body: JSON.stringify({ email, agreed: true, version }),
    });
  assert.equal((await issue(origin)).status, 403);
  assert.equal((await issue(publicOrigin)).status, 202);
  assert.deepEqual(sent, [email]);
});

test("OTP suppressed by the email limit preserves the remaining delivery capacity", async (t) => {
  const { request, sent, store } = await fixture(t);
  for (let i = 0; i < 19; i++) await store.limit("otp-global", "all", 3600);
  for (let i = 0; i < 3; i++) await store.limit("otp-email", absent, 900);
  const issue = (address) =>
    request("/api/auth/code", { payload: { email: address, agreed: true, version } });

  const suppressed = await issue(absent);
  const delivered = await issue(email);
  assert.equal(suppressed.status, 202);
  assert.equal(delivered.status, 202);
  assert.deepEqual(await suppressed.json(), await delivered.json());
  assert.equal((await issue(secondEmail)).status, 429);
  assert.deepEqual(sent, [email]);
  const signedIn = await request("/api/auth/verify", { payload: { code }, cookies: cookies(delivered) });
  assert.equal(signedIn.status, 200);
  assert.equal((await request("/api/spaces", { cookies: cookies(signedIn) })).status, 200);
});

test("OTP source quota limits only that Vercel source", async (t) => {
  const { request, sent, store } = await fixture(t, { vercel: true });
  const limitedIp = "192.0.2.8";
  for (let i = 0; i < 8; i++) await store.limit("otp-source", limitedIp, 3600);
  const issue = (clientIp) =>
    request("/api/auth/code", { clientIp, payload: { email, agreed: true, version } });

  assert.equal((await issue()).status, 503);
  assert.equal((await issue(limitedIp)).status, 429);
  assert.equal((await issue("192.0.2.9")).status, 202);
  assert.deepEqual(sent, [email]);
});

test("login scopes the space list, encrypts tokens, refreshes, reuses the device and revokes locally", async (t) => {
  const { request, sql, devices, revoked, expireAccess, deny } = await fixture(t);
  async function signIn(deviceCookie = "", address = email) {
    const payload = { email: address, agreed: true, version };
    const issued = await request("/api/auth/code", { payload });
    const challenge = cookies(issued);
    const response = await request("/api/auth/verify", {
      payload: { code },
      cookies: [challenge, deviceCookie].filter(Boolean).join("; "),
    });
    assert.equal(response.status, 200);
    assert.equal((await request("/api/auth/verify", { payload: { code }, cookies: challenge })).status, 400);
    for (const header of response.headers.getSetCookie())
      assert.match(header, /Path=\/; Secure; HttpOnly; SameSite=Lax/);
    assert.doesNotMatch(await response.text(), /access-|refresh-/);
    return cookies(response);
  }

  const first = await signIn();
  const deviceCookie = first.split("; ").find((part) => part.startsWith("__Host-wjb_device="));
  assert.ok(deviceCookie);
  const [consent] =
    await sql`select terms_version from wj_web_preview.consent where account_id = ${accountId}`;
  assert.equal(consent.terms_version, version);
  const stored = await sql`select payload from wj_web_preview.session where account_id = ${accountId}`;
  assert.ok(stored.length);
  assert.doesNotMatch(JSON.stringify(stored), /access-|refresh-|invited@/);
  assert.equal((await request("/login", { cookies: first })).headers.get("location"), "/spaces");
  assert.equal((await request("/", { cookies: first })).headers.get("location"), "/spaces");
  assert.equal((await request("/api/spaces/example", { cookies: first })).status, 404);
  let response = await request("/api/spaces", { cookies: first });
  assert.equal(response.headers.get("cache-control"), "no-store");
  const ownerList = await response.json();
  assert.equal(ownerList.email, email);
  assert.match(ownerList.orderScope, /^[a-f0-9]{64}$/);
  assert.deepEqual(ownerList.spaces, [{ id: spaceId, name: "검증 일지", color: "c4", icon: "briefcase" }]);
  expireAccess();
  response = await request("/api/spaces", { cookies: first });
  assert.equal(response.status, 200);
  response = await request("/api/auth/logout", { payload: {}, cookies: first });
  assert.equal(response.status, 200);
  assert.deepEqual(revoked, ["Bearer access-1"]);
  assert.equal((await request("/api/spaces", { cookies: first })).status, 401);
  const second = await signIn(deviceCookie);
  assert.equal(devices.length, 2);
  assert.equal(devices[0], devices[1]);
  const otherAccount = await signIn(deviceCookie, secondEmail);
  assert.notEqual(devices[1], devices[2]);
  const otherList = await (await request("/api/spaces", { cookies: otherAccount })).json();
  assert.equal(otherList.email, secondEmail);
  assert.deepEqual(otherList.spaces, []);
  assert.notEqual(ownerList.orderScope, otherList.orderScope);
  assert.equal((await request("/api/spaces", { cookies: second })).status, 200);
  deny();
  assert.equal((await request("/api/spaces", { cookies: second })).status, 401);
  assert.equal((await request("/spaces", { cookies: second })).headers.get("location"), "/login");
});

test("workspace routes page current data, preserve record fields and reject stale edits", async (t) => {
  const { request } = await fixture(t);
  assert.equal((await request(`/api/spaces/${spaceId}/header`)).status, 401);
  async function connect(address) {
    const issued = await request("/api/auth/code", { payload: { email: address, agreed: true, version } });
    const signedIn = await request("/api/auth/verify", { payload: { code }, cookies: cookies(issued) });
    assert.equal(signedIn.status, 200);
    return cookies(signedIn);
  }
  const owner = await connect(email);
  const other = await connect(secondEmail);
  const api = `/api/spaces/${spaceId}`;
  assert.equal((await request(api + "/header", { cookies: other })).status, 404);
  const header = await (await request(api + "/header", { cookies: owner })).json();
  assert.deepEqual(header, { name: "검증 일지", color: "c4", icon: "briefcase", manifest, schema: 20 });
  const first = await (await request(api + "/records?manifest=" + manifest, { cookies: owner })).json();
  assert.deepEqual(first.next, ["entry_item", itemKey]);
  const next = await (
    await request(api + "/records?manifest=" + manifest + "&table=entry_item&key=" + itemKey, {
      cookies: owner,
    })
  ).json();
  assert.equal(next.records[0].value.name, "파킹랏");
  const snapshot = first.records.find((record) => record.key === itemKey);
  assert.equal(snapshot.value.text, "기준 스냅샷");
  assert.equal(snapshot.value.unknown_field, undefined);
  const changes = await (await request(api + "/changes?after=0", { cookies: owner })).json();
  const latest = changes.records[0];
  assert.equal(latest.value.text, "데스크탑 최신 기록");
  assert.equal((await request(`/app/${spaceId}/week`, { cookies: owner })).status, 200);
  const draft = {
    text: "웹에서 저장",
    edit: latest.edit,
    editedAt: new Date().toISOString(),
    opId: randomUUID(),
  };
  assert.equal((await request(api + "/text", { cookies: other, payload: draft })).status, 400);
  assert.equal(
    (await request(api + "/text", { cookies: owner, payload: { ...draft, edit: snapshot.edit } })).status,
    409,
  );
  assert.equal((await request(api + "/text", { cookies: owner, payload: draft })).status, 200);
  assert.equal((await request(api + "/text", { cookies: owner, payload: draft })).status, 200);
  const saved = await (await request(api + "/changes?after=1", { cookies: owner })).json();
  assert.equal(saved.records[0].value.text, "웹에서 저장");
  const move = { to: "done", edit: saved.records[0].edit, opId: randomUUID() };
  assert.equal((await request(api + "/move", { cookies: other, payload: move })).status, 400);
  assert.equal(
    (await request(api + "/move", { cookies: owner, payload: { ...move, edit: latest.edit } })).status,
    409,
  );
  assert.equal((await request(api + "/move", { cookies: owner, payload: move })).status, 200);
  assert.equal((await request(api + "/move", { cookies: owner, payload: move })).status, 200);
  const moved = await (await request(api + "/changes?after=2", { cookies: owner })).json();
  assert.ok(moved.records[0].value.flag_done_at);
  assert.equal(moved.records[0].value.kanban_section_id, null);

  const timing = { edit: moved.records[0].edit, editedAt: draft.editedAt, opId: randomUUID() };
  for (const fields of [
    {},
    { startTime: "09:07" },
    { startTime: "24:00" },
    { dueDate: "2026-02-30" },
    { dueDate: 20261128 },
  ]) {
    assert.equal(
      (await request(api + "/text", { cookies: owner, payload: { ...timing, ...fields } })).status,
      400,
    );
  }
  const schedule = { ...timing, startTime: "09:15", dueDate: "2028-02-29" };
  assert.equal((await request(api + "/text", { cookies: other, payload: schedule })).status, 400);
  assert.equal((await request(api + "/text", { cookies: owner, payload: schedule })).status, 200);
  assert.equal((await request(api + "/text", { cookies: owner, payload: schedule })).status, 200);
  const scheduled = await (await request(api + "/changes?after=3", { cookies: owner })).json();
  const timed = scheduled.records[0];
  assert.equal(scheduled.next, "4");
  assert.equal(timed.value.start_time, "09:15");
  assert.equal(timed.value.due_date, "2028-02-29");
  assert.equal(timed.value.text, "웹에서 저장");
  assert.equal(timed.value.flagged, 1);
  assert.equal(timed.value.flag_done_at, null);
  assert.equal(timed.value.kanban_section_id, null);
  const stale = { ...schedule, opId: randomUUID(), startTime: null };
  assert.equal((await request(api + "/text", { cookies: owner, payload: stale })).status, 409);
  const cleared = { ...timing, edit: timed.edit, opId: randomUUID(), startTime: null, dueDate: null };
  assert.equal((await request(api + "/text", { cookies: owner, payload: cleared })).status, 200);
  const latestTiming = await (await request(api + "/changes?after=4", { cookies: owner })).json();
  assert.equal(latestTiming.records[0].value.start_time, null);
  assert.equal(latestTiming.records[0].value.due_date, null);
  assert.equal(latestTiming.records[0].value.flagged, 1);
});

test("library views project authorized text and links without folder paths or document internals", async (t) => {
  const { request, deny } = await fixture(t, { weeklyLayout: true, cabinetManagementEnabled: true });
  const login = async (address) => {
    const issued = await request("/api/auth/code", { payload: { email: address, agreed: true, version } });
    return cookies(await request("/api/auth/verify", { payload: { code }, cookies: cookies(issued) }));
  };
  const owner = await login(email);
  const other = await login(secondEmail);
  const scopePath = (id) => `/api/spaces/${id}/header?view=kanban`;
  const scope = (await (await request(scopePath(spaceId), { cookies: owner })).json()).kanbanPreferenceScope;
  assert.match(scope, /^[a-f0-9]{64}$/);
  assert.equal(
    (await (await request(scopePath(spaceId), { cookies: owner })).json()).kanbanPreferenceScope,
    scope,
  );
  assert.notEqual(
    (await (await request(scopePath(emptySpaceId), { cookies: owner })).json()).kanbanPreferenceScope,
    scope,
  );
  assert.equal((await request(scopePath(spaceId), { cookies: other })).status, 404);
  const path = `/api/spaces/${spaceId}/records?manifest=${manifest}&table=entry_item&key=${itemKey}`;
  assert.equal((await request(path + "&view=notes")).status, 401);
  assert.equal((await request(path + "&view=cabinet", { cookies: other })).status, 404);
  assert.equal((await request(path + "&view=constructor", { cookies: owner })).status, 400);
  const journal = await (await request(path, { cookies: owner })).json();
  assert.equal(
    journal.records.some(({ key }) => key === noteKey),
    false,
  );
  assert.deepEqual(journal.records.find(({ key }) => key === folderKey).value, {
    id: "cab-folder",
    title: "검토 자료 폴더",
    kind: "folder",
  });
  assert.doesNotMatch(JSON.stringify(journal), /fixture-private|delete_locked/);
  const notes = await (await request(path + "&view=notes", { cookies: owner })).json();
  assert.deepEqual(notes.records.find(({ key }) => key === noteKey).value.boxes, [
    {
      id: "text-box",
      kind: "text",
      body: "주간 검토 메모",
      editableText: "주간 검토 메모",
      background: "yellow",
      position: { x: 0, y: 20, w: 260 },
    },
    { id: "image-box", kind: "image", caption: "검토 화면 캡처", imageId, position: { x: 0, y: 70, w: 260 } },
    {
      id: "link-box",
      kind: "link",
      title: "검토 문서",
      body: "",
      url: "https://example.invalid/notes",
      position: { x: 0, y: 140, w: 260 },
    },
  ]);
  const before = notes.records.find(({ key }) => key === noteKey);
  const memoPath = `/api/spaces/${spaceId}/memo-board`;
  const payload = {
    board: before.boardEdit,
    action: "edit",
    object: "text-box",
    text: "웹에서 고친 메모",
    opId: randomUUID(),
  };
  assert.equal((await request(memoPath, { cookies: other, payload })).status >= 400, true);
  assert.equal((await request(memoPath, { cookies: owner, payload })).status, 200);
  const refreshed = await (
    await request(`/api/spaces/${spaceId}/changes?after=0&view=notes`, { cookies: owner })
  ).json();
  const updatedMemo = refreshed.records.find(({ key }) => key === noteKey);
  assert.equal(updatedMemo.value.boxes[0].body, "웹에서 고친 메모");
  assert.deepEqual(updatedMemo.value.boxes.slice(1), before.value.boxes.slice(1));
  assert.deepEqual(updatedMemo.value.edges, before.value.edges);
  const resized = await request(memoPath, {
    cookies: owner,
    payload: {
      board: updatedMemo.boardEdit,
      action: "resize",
      object: "text-box",
      width: 121,
      opId: randomUUID(),
    },
  });
  assert.equal(resized.status, 200);
  const moved = await (
    await request(`/api/spaces/${spaceId}/changes?after=0&view=notes`, { cookies: owner })
  ).json();
  assert.deepEqual(moved.records.find(({ key }) => key === noteKey).value.boxes[0].position, {
    x: 0,
    y: 20,
    w: 160,
  });
  assert.equal(
    (await request(memoPath, { cookies: owner, payload: { ...payload, opId: randomUUID() } })).status,
    409,
  );
  assert.deepEqual(notes.records.find(({ key }) => key === noteKey).value.edges, [
    { id: "memo-edge", from: "text-box", to: "link-box", label: "검토 근거", dir: "one" },
  ]);
  assert.deepEqual(notes.records.find(({ table }) => table === "note_entry_link").value, {
    note_week_id: "2026-W01",
    box_id: "text-box",
    entry_id: "entry-a",
  });
  const insights = await (
    await request(
      `/api/spaces/${spaceId}/records?manifest=${manifest}&table=entry_item&key=${itemKey}&view=insights`,
      {
        cookies: owner,
      },
    )
  ).json();
  const insightMemo = insights.records.find(({ key }) => key === noteKey).value;
  assert.equal(insightMemo.boxes.find(({ id }) => id === "text-box").text, "주간 검토 메모");
  assert.doesNotMatch(JSON.stringify(insights), /"doc":|"content":|"token":|code-proxy|objectId/);
  assert.doesNotMatch(
    JSON.stringify(notes),
    new RegExp(`${imageObject}|${maxImageObject}|dataRef|sha256|"edit":`),
  );
  const linkedRecords = await (
    await request(`/api/spaces/${spaceId}/changes?after=0&view=notes`, { cookies: owner })
  ).json();
  const noteEntry = linkedRecords.records.find(({ table }) => table === "entry_item");
  assert.equal(noteEntry.value.id, "entry-a");
  assert.doesNotMatch(JSON.stringify(noteEntry), /unknown_field|"edit":|start_time/);
  const images = notes.records.filter(({ table }) => table === "note_asset");
  assert.deepEqual(
    images.filter(({ value }) => value !== null).map(({ value }) => value.id),
    [imageId, "boundary"],
  );
  assert.equal(images.find(({ value }) => value?.id === imageId).value.mime, "image/png");
  const imagePath = `/api/spaces/${spaceId}/note-image/${images[0].value.token}`;
  assert.equal((await request(imagePath)).status, 401);
  assert.equal((await request(imagePath, { cookies: other })).status, 404);
  assert.equal((await request(imagePath + "A", { cookies: owner })).status, 404);
  const image = await request(imagePath, { cookies: owner });
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("cache-control"), "no-store");
  assert.equal(image.headers.get("content-type"), "image/png");
  assert.equal(image.headers.get("cross-origin-resource-policy"), "same-origin");
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), imageBytes);
  const boundary = await request(`/api/spaces/${spaceId}/note-image/${images[1].value.token}`, {
    cookies: owner,
  });
  assert.equal((await boundary.arrayBuffer()).byteLength, maxImageBytes);
  const cabinet = await (await request(path + "&view=cabinet", { cookies: owner })).json();
  assert.equal(cabinet.records.find(({ key }) => key === folderKey).value.url, null);
  assert.equal(cabinet.records.find(({ key }) => key === linkKey).value.url, null);
  assert.equal(cabinet.records.find(({ key }) => key === documentKey).value.text, "업무노트 본문");
  const editable = cabinet.records.find(({ key }) => key === documentKey).note;
  const notePath = `/api/spaces/${spaceId}/cabi-note`;
  assert.equal((await request(notePath + "?note=" + editable, { cookies: other })).status, 400);
  const document = await (await request(notePath + "?note=" + editable, { cookies: owner })).json();
  assert.equal(document.blocks[1].editable, false);
  assert.deepEqual(
    document.content.content[5].content[0].content.map(({ attrs }) => attrs.colwidth),
    [[140], [110]],
  );
  assert.equal(document.content.content[4].type, "horizontalRule");
  const asset = cabinet.records.find(({ table }) => table === "cabi_asset");
  assert.equal(asset.value.noteId, "cabi-doc");
  assert.doesNotMatch(JSON.stringify(asset), /objectId|dataRef/);
  const cabiImagePath = `/api/spaces/${spaceId}/note-image/${asset.value.token}`;
  const cabiImage = await request(cabiImagePath, { cookies: owner });
  assert.equal(cabiImage.status, 200);
  assert.deepEqual(Buffer.from(await cabiImage.arrayBuffer()), imageBytes);
  assert.equal((await request(cabiImagePath, { cookies: other })).status, 404);
  const edit = {
    note: editable,
    opId: randomUUID(),
    title: "웹에서 수정한 업무노트",
    editedAt: new Date().toISOString(),
    blocks: [
      { index: 0, type: "paragraph", text: "웹 본문" },
      ...richNote.content.slice(1).map((_, index) => ({ index: index + 1 })),
    ],
  };
  const save = await request(notePath, { cookies: owner, payload: edit });
  assert.equal(save.status, 200);
  const latest = (
    await (await request(`/api/spaces/${spaceId}/changes?view=cabinet&after=0`, { cookies: owner })).json()
  ).records.find(({ key }) => key === documentKey);
  const current = await (await request(notePath + "?note=" + latest.note, { cookies: owner })).json();
  assert.equal(current.title, edit.title);
  assert.match(current.blocks[1].text, /보존할 이미지/);
  const revised = structuredClone(current.content);
  revised.content[5].content[0].content[1].content[0].content[0].text = "웹에서 고친 표";
  const update = {
    note: latest.note,
    opId: randomUUID(),
    title: current.title,
    editedAt: new Date().toISOString(),
    content: revised,
  };
  assert.equal((await request(notePath, { cookies: owner, payload: update })).status, 200);
  const noteChange = (
    await (await request(`/api/spaces/${spaceId}/changes?view=cabinet&after=0`, { cookies: owner })).json()
  ).records.find(({ key }) => key === documentKey);
  const finalNote = await (await request(notePath + "?note=" + noteChange.note, { cookies: owner })).json();
  assert.deepEqual(finalNote.content, revised);

  assert.equal(
    (await request(notePath, { cookies: owner, payload: { ...edit, opId: randomUUID() } })).status,
    409,
  );
  assert.doesNotMatch(JSON.stringify(cabinet), /fixture-private|delete_locked|javascript:|plain_text/);
  assert.equal(
    cabinet.records.some(({ edit }) => edit),
    false,
  );
  assert.equal((await request(`/app/${spaceId}/export`)).headers.get("location"), "/login");
  assert.equal((await request(path + "&view=export")).status, 401);
  assert.equal((await request(path + "&view=export", { cookies: other })).status, 404);
  const forExport = await (await request(path + "&view=export", { cookies: owner })).json();
  const exportEntryPath = `/api/spaces/${spaceId}/records?manifest=${manifest}&view=export`;
  const exportEntries = await (await request(exportEntryPath, { cookies: owner })).json();
  assert.ok(exportEntries.records.some(({ table }) => table === "entry_item"));
  assert.doesNotMatch(JSON.stringify(exportEntries), /unknown_field|"edit":/);
  assert.equal(forExport.records.find(({ table }) => table === "day_mark").value.kind, "leave");
  assert.match(forExport.records.find(({ key }) => key === noteKey).value.memo, /주간 검토 메모/);
  assert.doesNotMatch(JSON.stringify(forExport), /fixture-private|note_asset|imageId|"edit":/);
  const managePath = `${notePath}-manage`;
  const manage = (payload, cookies = owner) => request(managePath, { cookies, payload });
  const updated = async (key) =>
    (
      await (await request(`/api/spaces/${spaceId}/changes?view=cabinet&after=0`, { cookies: owner })).json()
    ).records.find((row) => row.key === key);
  const remove = { action: "delete", note: noteChange.remove, assets: [asset.asset], opId: randomUUID() };
  assert.equal((await manage(remove, other)).status, 400);
  assert.deepEqual(await (await manage(remove)).json(), { error: "NOTE_DELETE_LOCKED" });
  const unlock = { action: "lock", locked: false, note: noteChange.note, opId: randomUUID() };
  assert.equal((await manage(unlock)).status, 200);
  const unlockedRow = await updated(documentKey);
  const unlocked = await (await request(notePath + "?note=" + unlockedRow.note, { cookies: owner })).json();
  assert.equal(unlocked.deleteLocked, false);
  assert.equal(unlocked.updatedAt, finalNote.updatedAt);
  assert.deepEqual(unlocked.content, revised);
  assert.equal((await manage({ ...remove, note: unlockedRow.remove, assets: [] })).status, 409);
  const validDelete = { ...remove, note: unlockedRow.remove, opId: randomUUID() };
  assert.equal((await manage(validDelete)).status, 200);
  assert.equal((await manage(validDelete)).status, 200);
  assert.equal((await updated(documentKey)).value, null);
  assert.equal((await updated(asset.key)).value, null);
  deny();
  assert.equal((await request(imagePath, { cookies: owner })).status, 404);
});

test("account settings only expose the signed-in account's usage and limits", async (t) => {
  const { request } = await fixture(t);
  assert.equal((await request("/settings/account")).headers.get("location"), "/login");
  assert.equal((await request("/api/account")).status, 401);
  const login = async (address) => {
    const issued = await request("/api/auth/code", { payload: { email: address, agreed: true, version } });
    return cookies(await request("/api/auth/verify", { payload: { code }, cookies: cookies(issued) }));
  };
  const owner = await login(email);
  const other = await login(secondEmail);
  assert.equal((await request("/api/admin")).status, 401);
  assert.equal((await request("/api/admin", { cookies: other })).status, 403);
  assert.equal(
    (await request("/settings/admin", { cookies: other })).headers.get("location"),
    "/settings/account",
  );
  const admin = await (await request("/api/admin", { cookies: owner })).json();
  assert.equal(admin.project.dbLimit, 10000);
  const registration = { email: "fixture-invited@example.test" };
  assert.equal((await request("/api/admin/register", { cookies: other, payload: registration })).status, 403);
  assert.equal((await request("/api/admin/register", { cookies: owner, payload: registration })).status, 200);
  const ownerUsage = await request("/api/account", { cookies: owner });
  assert.equal(ownerUsage.headers.get("cache-control"), "no-store");
  assert.deepEqual(await ownerUsage.json(), {
    email,
    usage: {
      used: { images: 8192, spaces: 2, records: 640 },
      limits: { images: 10240, spaces: 2, records: null },
      suspended: false,
      admin: true,
      unlimited: false,
      canDeleteAccount: false,
    },
  });
  const secondUsage = await (await request("/api/account?userId=" + accountId, { cookies: other })).json();
  assert.equal(secondUsage.email, secondEmail);
  assert.equal(secondUsage.usage.used.images, 0);
  assert.equal(secondUsage.usage.suspended, true);
  assert.equal(secondUsage.usage.canDeleteAccount, true);
});

test("only the owner can confirm removal of a space or their own account", async (t) => {
  const { request, lifecycleCalls } = await fixture(t);
  const login = async (address) => {
    const issued = await request("/api/auth/code", { payload: { email: address, agreed: true, version } });
    return cookies(await request("/api/auth/verify", { payload: { code }, cookies: cookies(issued) }));
  };
  const owner = await login(email);
  const other = await login(secondEmail);
  const deleteSpace = `/api/spaces/${spaceId}/delete`;
  const deleteAccount = "/api/account/delete";
  const confirmation = { confirmation: "검증 일지" };
  assert.equal((await request(deleteSpace, { payload: confirmation })).status, 401);
  assert.equal((await request(deleteAccount, { payload: { confirmation: email } })).status, 401);
  assert.equal(
    (
      await request(deleteSpace, {
        payload: confirmation,
        cookies: owner,
        requestOrigin: "https://elsewhere.invalid",
      })
    ).status,
    403,
  );
  assert.equal((await request(deleteSpace, { payload: confirmation, cookies: other })).status, 404);
  assert.equal(
    (await request(deleteSpace, { payload: { confirmation: "다른 이름" }, cookies: owner })).status,
    400,
  );
  assert.equal(
    (await request(deleteAccount, { payload: { confirmation: email, userId: accountId }, cookies: other }))
      .status,
    400,
  );
  assert.equal(
    (await request(deleteAccount, { payload: { confirmation: email }, cookies: other })).status,
    400,
  );
  assert.deepEqual(lifecycleCalls, []);

  const removed = await request(deleteSpace, { payload: confirmation, cookies: owner });
  assert.deepEqual(await removed.json(), { removed: true });
  assert.deepEqual((await (await request("/api/spaces", { cookies: owner })).json()).spaces, []);
  assert.equal((await request(`/api/spaces/${spaceId}/header`, { cookies: owner })).status, 404);

  const refused = await request(deleteAccount, { payload: { confirmation: email }, cookies: owner });
  assert.equal(refused.status, 403);
  assert.deepEqual(await refused.json(), { error: "ACCOUNT_DELETE_FORBIDDEN" });
  const otherBrowser = await login(secondEmail);
  const deleted = await request(deleteAccount, {
    payload: { confirmation: " " + secondEmail.toUpperCase() + " " },
    cookies: otherBrowser,
  });
  assert.deepEqual(await deleted.json(), { removed: true });
  assert.ok(deleted.headers.getSetCookie().some((header) => /^__Host-wjb_session=; Max-Age=0/.test(header)));
  assert.equal((await request("/api/account", { cookies: other })).status, 401);
  assert.equal((await request("/api/spaces", { cookies: otherBrowser })).status, 401);
  assert.equal((await request("/api/account", { cookies: owner })).status, 200);
  assert.equal(lifecycleCalls.length, 3);
});

test("record additions are scoped, atomic and replayed after a lost reply", async (t) => {
  const { request, loseNextEntryReply } = await fixture(t);
  const login = async (address) => {
    const issued = await request("/api/auth/code", { payload: { email: address, agreed: true, version } });
    return cookies(await request("/api/auth/verify", { payload: { code }, cookies: cookies(issued) }));
  };
  const owner = await login(email);
  const other = await login(secondEmail);
  const prefix = `/api/spaces/${spaceId}`;
  const snapshot = await (await request(prefix + "/records?manifest=" + manifest, { cookies: owner })).json();
  const target = snapshot.records.find(({ table }) => table === "category").target;
  const editedAt = "2026-01-02T09:00:00.000Z";
  const payload = {
    target,
    editedAt,
    date: "2026-01-02",
    startSeq: 2,
    opId: randomUUID(),
    entries: [
      { id: randomUUID(), text: " 첫 항목 " },
      { id: randomUUID(), text: "둘째 항목", depth: 1 },
    ],
  };
  assert.equal((await request(prefix + "/entries", { payload, cookies: other })).status, 404);
  assert.equal(
    (await request(prefix + "/entries", { payload: { ...payload, date: "2026-02-30" }, cookies: owner }))
      .status,
    400,
  );
  assert.equal(
    (await request(prefix + "/entries", { payload: { ...payload, target: target.slice(1) }, cookies: owner }))
      .status,
    400,
  );
  for (const depths of [
    [1, 0],
    [0, 2],
    [0, null],
  ]) {
    const entries = payload.entries.map((entry, index) => ({ ...entry, depth: depths[index] }));
    assert.equal(
      (await request(prefix + "/entries", { payload: { ...payload, entries }, cookies: owner })).status,
      400,
    );
  }
  loseNextEntryReply();
  assert.equal((await request(prefix + "/entries", { payload, cookies: owner })).status, 503);
  const result = await (await request(prefix + "/entries", { payload, cookies: owner })).json();
  assert.deepEqual(
    result.keys,
    payload.entries.map(({ id }) => hash(["entry_item", [id]])),
  );
  assert.equal(
    (await request(prefix + "/entries", { payload: { ...payload, opId: randomUUID() }, cookies: owner }))
      .status,
    409,
  );
  const fresh = {
    date: "2026-01-02",
    editedAt,
    startSeq: 1,
    opId: randomUUID(),
    category: { name: "겨울 운영", color: "c7", order: 2 },
    entries: [{ id: randomUUID(), text: "새 업무 첫 기록" }],
  };
  assert.equal((await request(prefix + "/entries", { payload: fresh, cookies: owner })).status, 200);
  const categoryId = randomUUID();
  const tagId = randomUUID();
  const categoryOnly = {
    date: fresh.date,
    editedAt,
    opId: categoryId,
    category: {
      name: "기록 없이 만든 업무",
      color: "c4",
      order: 3,
      newTags: [{ id: tagId, name: "새 태그", order: 1 }],
    },
  };
  assert.equal(
    (await request(prefix + "/category-create", { payload: categoryOnly, cookies: other })).status,
    404,
  );
  assert.deepEqual(
    await (await request(prefix + "/category-create", { payload: categoryOnly, cookies: owner })).json(),
    { categoryId },
  );
  const pull = await (await request(prefix + "/changes?after=0", { cookies: owner })).json();
  assert.ok(
    pull.records.some(
      ({ table, value }) =>
        table === "category_tag" && value.category_id === categoryId && value.tag_id === tagId,
    ),
  );
  assert.ok(
    !pull.records.some(({ table, value }) => table === "entry_item" && value.category_id === categoryId),
  );
  const added = pull.records.filter(({ key }) => result.keys.includes(key));
  assert.deepEqual(
    added.map(({ value }) => [value.text, value.seq, value.depth]),
    [
      ["첫 항목", 2, 0],
      ["둘째 항목", 3, 1],
    ],
  );
  assert.ok(added.every(({ value, edit }) => value.category_id === "category-a" && typeof edit === "string"));
  assert.equal(
    pull.records.find(({ table, value }) => table === "category_period" && value.category_id === fresh.opId)
      .value.start_date,
    "2025-12-29",
  );
});

test("record status writes preserve unrelated fields and restore the prior importance", async (t) => {
  const { request, loseNextStatusReply } = await fixture(t);
  const login = async (address) => {
    const issued = await request("/api/auth/code", { payload: { email: address, agreed: true, version } });
    return cookies(await request("/api/auth/verify", { payload: { code }, cookies: cookies(issued) }));
  };
  const owner = await login(email);
  const other = await login(secondEmail);
  const prefix = `/api/spaces/${spaceId}`;
  const current = async () =>
    (await (await request(prefix + "/changes?after=0", { cookies: owner })).json()).records.find(
      ({ key }) => key === itemKey,
    );
  const set = (action, { edit }, opId = randomUUID()) => ({
    action,
    edit,
    opId,
    editedAt: new Date().toISOString(),
  });
  const marked = set("mark-important", await current());
  assert.equal((await request(prefix + "/state", { payload: marked })).status, 401);
  assert.equal((await request(prefix + "/state", { payload: marked, cookies: other })).status, 400);
  assert.equal(
    (await request(prefix + "/state", { payload: { ...marked, action: "other" }, cookies: owner })).status,
    400,
  );
  assert.equal((await request(prefix + "/state", { payload: marked, cookies: owner })).status, 200);
  assert.equal((await current()).value.flagged, 1);
  assert.equal((await current()).value.kanban_section_id, "parking");
  const completed = set("complete", await current());
  loseNextStatusReply();
  assert.equal((await request(prefix + "/state", { payload: completed, cookies: owner })).status, 503);
  const afterLoss = (await current()).value;
  assert.ok(afterLoss.flag_done_at);
  assert.equal(afterLoss.completion_was_flagged, 1);
  assert.equal((await request(prefix + "/state", { payload: completed, cookies: owner })).status, 200);
  assert.equal((await current()).value.flag_done_at, afterLoss.flag_done_at);
  assert.equal(
    (await request(prefix + "/state", { payload: { ...marked, opId: randomUUID() }, cookies: owner })).status,
    409,
  );
  const reopened = set("reopen", await current());
  assert.equal((await request(prefix + "/state", { payload: reopened, cookies: owner })).status, 200);
  assert.equal((await current()).value.flagged, 1);
  assert.equal((await current()).value.flag_done_at, null);
  assert.equal((await current()).value.text, "데스크탑 최신 기록");
});

test("empty online spaces use desktop publication and can safely retry a lost reply", async (t) => {
  const { request, loseNextCreationReply, setSpaceQuota } = await fixture(t);
  const path = "/api/spaces/create";
  const payload = {
    name: "새 회사",
    color: "c7",
    icon: "calendar",
    requestId: randomUUID(),
    createdAt: Date.now(),
  };
  assert.equal((await request("/spaces/new")).headers.get("location"), "/login");
  assert.equal((await request(path, { payload })).status, 401);
  const login = async (address) => {
    const issued = await request("/api/auth/code", { payload: { email: address, agreed: true, version } });
    return cookies(await request("/api/auth/verify", { payload: { code }, cookies: cookies(issued) }));
  };
  const owner = await login(email);
  const other = await login(secondEmail);
  const create = (body, requestOrigin) => request(path, { payload: body, cookies: owner, requestOrigin });
  assert.equal((await create(payload, "https://foreign.invalid")).status, 403);
  assert.equal((await create({ ...payload, icon: "unknown" })).status, 400);
  assert.equal((await request("/spaces/new", { cookies: owner })).status, 200);
  setSpaceQuota(true);
  const quota = await create(payload);
  assert.equal(quota.status, 409);
  assert.deepEqual(await quota.json(), { error: "SPACE_LIMIT" });
  setSpaceQuota(false);
  loseNextCreationReply();
  assert.equal((await create(payload)).status, 503);
  const saved = await create(payload);
  assert.equal(saved.status, 201);
  const space = await saved.json();
  assert.deepEqual(space, { id: space.id, name: payload.name, color: payload.color, icon: payload.icon });
  const listed = (await (await request("/api/spaces", { cookies: owner })).json()).spaces;
  assert.equal(listed.filter(({ name }) => name === payload.name).length, 1);
  assert.ok(listed.some(({ id }) => id === space.id));
  const ownerHeader = await request(`/api/spaces/${space.id}/header`, { cookies: owner });
  assert.equal(ownerHeader.status, 200);
  assert.equal((await request(`/api/spaces/${space.id}/header`, { cookies: other })).status, 404);
  const different = await create({ ...payload, name: "중복 이름" });
  assert.deepEqual(await different.json(), { error: "SPACE_REQUEST_CHANGED" });
});

test("workspace appearance preserves settings and protects the desktop revision", async (t) => {
  const { request } = await fixture(t, { publicEntry: true });
  assert.equal((await request(`/app/${spaceId}/settings`)).headers.get("location"), "/login");
  const sprite = await request("/assets/workspace-icons.svg");
  assert.equal(sprite.headers.get("content-type"), "image/svg+xml");
  assert.match(await sprite.text(), /<symbol id="folder"[^>]*><svg[^>]*><path/);
  const login = async (address) => {
    const issued = await request("/api/auth/code", { payload: { email: address, agreed: true, version } });
    return cookies(await request("/api/auth/verify", { payload: { code }, cookies: cookies(issued) }));
  };
  const owner = await login(email);
  const other = await login(secondEmail);
  const api = `/api/spaces/${spaceId}`;
  const page = await (
    await request(api + `/records?view=settings&manifest=${manifest}`, { cookies: owner })
  ).json();
  assert.equal(page.records.length, 1);
  const base = page.records[0];
  assert.deepEqual(base.value, {
    look: { name: "검증 일지", color: "c4", icon: "briefcase" },
    holiday: { krEnabled: true, off: [], company: [] },
  });
  assert.equal(base.rev, 0);
  assert.doesNotMatch(JSON.stringify(page), /nudgeWeeks|updatedAt/);
  const payload = {
    name: "정리한 회사",
    color: "c2",
    icon: "folder",
    editedAt: Date.now(),
    opId: randomUUID(),
    edit: base.edit,
  };
  const save = (body, account = owner, requestOrigin) =>
    request(api + "/appearance", { payload: body, cookies: account, requestOrigin });
  assert.equal((await save(payload, null)).status, 401);
  assert.equal((await save(payload, owner, "https://foreign.invalid")).status, 403);
  assert.equal((await save(payload, other)).status, 400);
  assert.equal((await save({ ...payload, icon: "unknown" })).status, 400);
  assert.equal((await save({ ...payload, name: "가".repeat(25) })).status, 400);
  const saved = await (await save(payload)).json();
  assert.equal(saved.record.rev, 1);
  assert.deepEqual(saved.record.value.look, { name: payload.name, color: payload.color, icon: payload.icon });
  assert.equal((await (await save(payload)).json()).record.rev, 1);
  const conflict = await save({ ...payload, opId: randomUUID(), name: "이전 화면의 입력" });
  assert.equal(conflict.status, 409);
  assert.deepEqual(await conflict.json(), { error: "APPEARANCE_CONFLICT" });
  const listed = await (await request("/api/spaces", { cookies: owner })).json();
  assert.deepEqual(listed.spaces[0], { id: spaceId, ...saved.record.value.look });
  const snapshot = await (await request(api + "/changes?view=settings&after=0", { cookies: owner })).json();
  assert.deepEqual(snapshot.records[0].value, saved.record.value);
  const calendar = {
    edit: saved.record.edit,
    opId: randomUUID(),
    krEnabled: false,
    company: [{ date: "02-29", name: "회사 기념일" }],
    off: ["2026-12-25"],
  };
  const saveCalendar = (payload, account = owner) =>
    request(api + "/calendar", { payload, cookies: account });
  assert.equal((await saveCalendar(calendar, other)).status, 400);
  assert.equal(
    (await saveCalendar({ ...calendar, company: [{ date: "2026-02-29", name: "잘못된 날짜" }] })).status,
    400,
  );
  const changedCalendar = await (await saveCalendar(calendar)).json();
  assert.equal(changedCalendar.record.rev, 2);
  assert.deepEqual(changedCalendar.record.value.look, saved.record.value.look);
  assert.deepEqual(changedCalendar.record.value.holiday, {
    krEnabled: false,
    company: calendar.company,
    off: calendar.off,
  });
  assert.equal((await (await saveCalendar(calendar)).json()).record.rev, 2);
  assert.equal((await saveCalendar({ ...calendar, opId: randomUUID() })).status, 409);
});

test("weekly summary writes use the desktop key and preserve AI fields across create, retry and conflict", async (t) => {
  const { request, summaryFromDesktop } = await fixture(t, { weeklyLayout: true });
  const login = async (address) => {
    const issued = await request("/api/auth/code", { payload: { email: address, agreed: true, version } });
    return cookies(await request("/api/auth/verify", { payload: { code }, cookies: cookies(issued) }));
  };
  const owner = await login(email);
  const other = await login(secondEmail);
  const api = `/api/spaces/${spaceId}`;
  const snapshot = await (
    await request(api + `/records?view=summary&manifest=${manifest}&table=entry_item&key=${itemKey}`, {
      cookies: owner,
    })
  ).json();
  const base = snapshot.records.find(({ key }) => key === summaryKey);
  assert.equal(base.rev, 0);
  assert.equal(base.value.edited_basis_hash, oldSummary.edited_basis_hash);
  const send = (payload, account = owner, path = api) =>
    request(path + "/summary", { payload, cookies: account });
  const payload = {
    opId: randomUUID(),
    weekId: summaryWeek,
    edit: base.edit,
    ai: oldSummary.ai_text,
    text: "웹에서 저장한 주간 요약",
    basis: "b".repeat(64),
    editedAt: new Date().toISOString(),
  };
  assert.equal((await send(payload, null)).status, 401);
  assert.equal((await send(payload, other)).status, 400);
  assert.equal((await send(payload, owner, `/api/spaces/${emptySpaceId}`)).status, 400);
  assert.equal((await send({ ...payload, ai: "바꾼 AI 요약" })).status, 400);
  assert.equal((await send({ ...payload, weekId: "2026-W54", edit: null, ai: null })).status, 400);
  assert.equal((await send({ ...payload, weekId: "2026-W02" })).status, 400);
  const saved = await (await send(payload)).json();
  assert.equal(saved.record.value.edited_text, payload.text);
  assert.equal(saved.record.value.ai_text, oldSummary.ai_text);
  assert.equal(saved.record.rev, 1);
  assert.equal((await (await send(payload)).json()).record.rev, 1);
  summaryFromDesktop("데스크탑에서 바꾼 수정본");
  const stale = await send({ ...payload, opId: randomUUID(), edit: saved.record.edit });
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), { error: "SUMMARY_CONFLICT" });
  const changes = await (await request(api + "/changes?view=summary&after=0", { cookies: owner })).json();
  const latest = changes.records.find(({ key }) => key === summaryKey);
  assert.equal(latest.value.edited_text, "데스크탑에서 바꾼 수정본");
  const removed = await (
    await send({ ...payload, opId: randomUUID(), edit: latest.edit, text: null, basis: null })
  ).json();
  assert.equal(removed.record.value.edited_text, null);
  assert.equal(removed.record.value.ai_text, oldSummary.ai_text);
  const restored = await (await send({ ...payload, opId: randomUUID(), edit: removed.record.edit })).json();
  assert.equal(restored.record.value.edited_text, payload.text);
  const newWeek = "2026-W02";
  const created = await (
    await send({ ...payload, opId: randomUUID(), weekId: newWeek, edit: null, ai: null })
  ).json();
  assert.equal(created.record.key, summaryRecordKey(newWeek));
  assert.equal(created.record.rev, 1);
});

test("Postgres keeps Preview and Production login state separate", async (t) => {
  const options = { projectRef: CLOUD_TARGETS.development.projectRef, allowLocal: true };
  const liveUrl = new URL(databaseUrl);
  liveUrl.username = "wj_web_live";
  const previewSql = connectWebDatabase(databaseUrl, options);
  const liveSql = connectWebDatabase(liveUrl, { ...options, production: true });
  t.after(() => Promise.all([previewSql.end({ timeout: 1 }), liveSql.end({ timeout: 1 })]));
  const key = randomBytes(32);
  const id = randomUUID();
  const preview = createSessionStore(previewSql, key);
  const live = createSessionStore(liveSql, key, { production: true });
  const login = { accountId: secondId, termsVersion: version };

  await live.saveLogin(id, login, 60);
  assert.deepEqual((await live.getSession(id)).value, login);
  assert.equal(await preview.getSession(id), null);
  await preview.saveLogin(id, login, 60);
  await preview.takeSession(id);
  assert.deepEqual((await live.takeSession(id)).value, login);

  await preview.putChallenge(id, { email }, 60);
  assert.equal(await live.getChallenge(id), null);
  assert.deepEqual(await preview.takeChallenge(id), { email });
  assert.equal(await preview.limit("fixture", id, 60), 1);
  assert.equal(await preview.limit("fixture", id, 60), 2);
  assert.equal(await live.limit("fixture", id, 60), 1);
});

test("Postgres reserves one refresh and cannot revive a deleted session", async (t) => {
  const { sql, store } = await fixture(t);
  const id = randomUUID();
  const value = { accountId, termsVersion: version, refresh: "private-fixture" };
  await store.saveLogin(id, value, 60);
  const current = await store.getSession(id);
  const locks = [randomUUID(), randomUUID()];
  const winners = await Promise.all(locks.map((lock) => store.claimRefresh(id, current.generation, lock)));
  assert.equal(winners.filter(Boolean).length, 1);
  const lock = locks[winners.indexOf(true)];
  assert.equal((await store.takeSession(id)).refreshing, true);
  assert.equal(await store.finishRefresh(id, current.generation, lock, value), null);
  assert.equal(await store.getSession(id), null);

  const challengeId = randomUUID();
  await store.putChallenge(challengeId, { email }, 60);
  const consumed = await Promise.all([store.takeChallenge(challengeId), store.takeChallenge(challengeId)]);
  assert.equal(consumed.filter(Boolean).length, 1);
  const rate = await Promise.all([store.limit("fixture", id, 60), store.limit("fixture", id, 60)]);
  assert.deepEqual(rate.sort(), [1, 2]);

  await store.saveLogin(id, value, 60);
  assert.equal(await store.claimRefresh(id, current.generation, lock), true);
  await sql`update wj_web_preview.session set lock_until = now() - interval '1 second' where lock_owner = ${lock}`;
  assert.equal(await store.claimRefresh(id, current.generation, randomUUID()), false);
  assert.equal(await store.expireRefresh(id, current.generation), true);
  assert.equal(await store.getSession(id), null);
});

test(
  "Chromium verifies responsive records, search, reports, materials and account controls",
  {
    skip: !process.env.WJB_TEST_CHROMIUM,
  },
  async (t) => {
    const { origin, changeFromDesktop, summaryFromDesktop, loseNextCreationReply } = await fixture(t, {
      weeklyLayout: true,
    });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto(origin + "/login");
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), width);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    // 인증번호 8칸: 붙여넣으면 첫 칸부터 한 칸에 한 숫자씩, 덜 채우면 보내지 않음, Backspace는 앞 칸으로
    const digits = page.locator(".otp-digit");
    // 인증번호 화면이 뜰 때 8칸을 비우므로, 화면이 뜬 뒤에 붙여 넣는다
    await page.locator("#code-form").waitFor();
    await digits.first().waitFor();
    assert.equal(await digits.count(), 8);
    await page.setViewportSize({ width: 320, height: 844 });
    const bounds = await digits.evaluateAll((boxes) =>
      boxes.map((box) => {
        const { left, right } = box.getBoundingClientRect();
        return { left, right };
      }),
    );
    assert.ok(bounds.slice(1).every(({ left }, index) => left - bounds[index].right >= 5.9));
    await page.setViewportSize({ width: 390, height: 844 });
    await digits.nth(3).focus();
    await digits.nth(3).evaluate((box) => {
      const data = new DataTransfer();
      data.setData("text/plain", " 1234-5678 ");
      box.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
      );
    });
    assert.deepEqual(await digits.evaluateAll((boxes) => boxes.map((box) => box.value)), [..."12345678"]);
    await digits.nth(7).press("Backspace");
    await digits.nth(7).press("Backspace");
    assert.equal(
      await digits.nth(6).evaluate((box) => box.value === "" && box === document.activeElement),
      true,
    );
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.getByRole("status").filter({ hasText: "8자리 인증번호를 입력해 주세요." }).waitFor();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill("11111111");
    assert.equal(await page.locator("#code").inputValue(), "11111111");
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.getByRole("status").filter({ hasText: "인증번호를 확인해 주세요" }).waitFor();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.getByText("검증 일지").waitFor();
    const other = await context.newPage();
    await other.goto(origin + "/spaces");
    await other.getByText("검증 일지").waitFor();
    const accountNav = other.getByRole("navigation", { name: "계정 화면" });
    const spacesNavLink = accountNav.getByRole("link", { name: "워크스페이스 관리", exact: true });
    for (const [width, showLabels] of [
      [390, true],
      [600, false],
      [1024, false],
      [1159, false],
      [1160, true],
    ]) {
      await other.setViewportSize({ width, height: 844 });
      assert.equal(await spacesNavLink.getAttribute("aria-current"), "page");
      assert.equal(await spacesNavLink.locator("span").isVisible(), showLabels);
      assert.equal(await spacesNavLink.locator("svg").isVisible(), true);
      if (!showLabels) {
        assert.equal(await accountNav.locator("a > span:visible").count(), 0);
        const [rail, current] = await Promise.all([accountNav.boundingBox(), spacesNavLink.boundingBox()]);
        assert.ok(current.x >= rail.x && current.x + current.width <= rail.x + rail.width);
      }
    }
    await other.setViewportSize({ width: 390, height: 844 });
    await other.getByRole("link", { name: "계정 설정", exact: true }).tap();
    const imageMeter = other.getByRole("meter", { name: "이미지 용량" });
    await imageMeter.waitFor();
    assert.equal(await imageMeter.getAttribute("aria-valuetext"), "8 KiB / 10 KiB");
    assert.equal(await imageMeter.evaluate((el) => el.value / el.max), 0.8);
    await other.getByText("2개 / 2개", { exact: true }).waitFor();
    await other.getByText("640 B · 한도 없음", { exact: true }).waitFor();
    assert.equal(await other.getByRole("button", { name: "계정 삭제", exact: true }).count(), 0);
    for (const width of [320, 390, 768, 1280]) {
      await other.setViewportSize({ width, height: 844 });
      assert.equal(await other.locator("html").evaluate((el) => el.scrollWidth), width);
    }
    await other.setViewportSize({ width: 390, height: 844 });
    await other.getByRole("link", { name: "워크스페이스 관리", exact: true }).tap();
    await other.getByRole("link", { name: "검증 일지", exact: true }).tap();
    await other.getByText("데스크탑 최신 기록").waitFor();
    assert.equal(await other.locator("html").evaluate((el) => el.scrollWidth), 390);
    assert.deepEqual(
      await other
        .locator(".journal-nav a:visible")
        .evaluateAll((links) => links.map((a) => a.getAttribute("aria-label"))),
      ["업무 보드", "칸반", "인사이트", "Universe", "중요 업무", "Cabi.NET"],
    );
    await other.locator("#journal-spaces").tap();
    const spacesPicker = other.getByRole("dialog", { name: "워크스페이스" });
    const currentSpace = spacesPicker.getByRole("link", { name: "검증 일지", exact: true });
    assert.equal(await currentSpace.getAttribute("aria-current"), "true");
    assert.equal(
      await spacesPicker.getByRole("link", { name: "워크스페이스 관리", exact: true }).getAttribute("href"),
      "/spaces",
    );
    await currentSpace.tap();
    await spacesPicker.waitFor({ state: "hidden" });
    const recordPanel = other.getByRole("dialog");
    const daily = other.locator(".journal-day");
    await daily.getByRole("heading", { name: "프로젝트", exact: true }).waitFor();
    await daily.getByRole("button", { name: "데스크탑 최신 기록", exact: true }).tap();
    await recordPanel.getByRole("button", { name: "기록 편집", exact: true }).tap();
    await other.getByRole("textbox", { name: "본문", exact: true }).waitFor();
    await other.getByRole("button", { name: "닫기", exact: true }).tap();
    await recordPanel.waitFor({ state: "hidden" });
    await other.locator(`[data-week-date="${otherFixtureDate}"]`).tap();
    await daily.getByRole("heading", { name: "운영", exact: true }).waitFor();
    await daily.getByText("운영 점검 메모", { exact: true }).waitFor();
    assert.deepEqual(
      await daily.locator(".work-stripe").evaluate((node) => {
        const css = getComputedStyle(node);
        return [css.borderLeftWidth, css.borderTopLeftRadius, css.borderLeftColor];
      }),
      ["4px", "0px", "rgb(235, 104, 52)"],
    );
    await other.getByRole("link", { name: "주간", exact: true }).tap();
    await other.getByRole("group", { name: "요일 선택" }).waitFor();
    await other.locator(`[data-week-date="${otherFixtureDate}"]`).tap();
    await other.getByText("운영 점검 기록", { exact: true }).waitFor();
    await other.getByText("운영 점검 메모", { exact: true }).waitFor();
    assert.equal(
      await other.getByRole("link", { name: "주간 요약", exact: true }).getAttribute("href"),
      `/app/${spaceId}/summary?date=${otherFixtureDate}`,
    );
    assert.equal(
      await other.getByRole("link", { name: "주간 메모", exact: true }).getAttribute("href"),
      `/app/${spaceId}/notes?date=${otherFixtureDate}`,
    );
    await other.getByRole("button", { name: "오늘", exact: true }).tap();
    await other.getByRole("button", { name: "데스크탑 최신 기록", exact: true }).tap();
    await recordPanel.getByRole("button", { name: "기록 편집", exact: true }).tap();
    await other.getByRole("textbox", { name: "본문", exact: true }).fill("주간에서 바꾼 기록");
    await other.setViewportSize({ width: 768, height: 844 });
    await other.locator('.journal[data-layout="split"]').waitFor();
    assert.equal(await recordPanel.evaluate((panel) => panel.matches(":modal")), false);
    assert.equal(
      await recordPanel.getByRole("textbox", { name: "본문", exact: true }).inputValue(),
      "주간에서 바꾼 기록",
    );
    await other.getByRole("button", { name: "저장", exact: true }).tap();
    await recordPanel.getByText("주간에서 바꾼 기록", { exact: true }).waitFor();
    await recordPanel.getByRole("button", { name: "닫기", exact: true }).tap();
    await recordPanel.waitFor({ state: "hidden" });
    await other.getByRole("button", { name: "주간에서 바꾼 기록", exact: true }).waitFor();
    changeFromDesktop("데스크탑에서 다시 바꾼 기록");
    await other.getByRole("button", { name: "새로고침" }).tap();
    await other.getByRole("button", { name: "데스크탑에서 다시 바꾼 기록", exact: true }).waitFor();

    for (const width of [320, 390, 599, 600, 768, 1023, 1024, 1280]) {
      await other.setViewportSize({ width, height: 844 });
      const layout = width >= 1024 ? "wide" : width >= 768 ? "split" : "single";
      await other.locator(`.journal[data-layout="${layout}"]`).waitFor();
      const stripe = other
        .locator(width >= 640 ? ".week-grid .work-stripe" : ".week-work-group.work-stripe")
        .first();
      await stripe.waitFor();
      assert.equal(await other.locator("html").evaluate((el) => el.scrollWidth), width);
      assert.deepEqual(
        await stripe.evaluate((node) => {
          const css = getComputedStyle(node);
          return [
            css.borderLeftWidth,
            css.borderTopLeftRadius,
            css.borderBottomLeftRadius,
            css.borderLeftColor,
          ];
        }),
        ["4px", "0px", "0px", "rgb(42, 120, 214)"],
      );
      if (width >= 640) {
        const current = other.getByRole("link", { name: "업무 보드", exact: true });
        assert.deepEqual(
          await current.evaluate((node) => {
            const stripe = getComputedStyle(node, "::before");
            return [stripe.width, stripe.borderRadius, stripe.position];
          }),
          ["3px", "0px", "absolute"],
        );
      }
      if (width === 768) {
        await other.getByRole("button", { name: "데스크탑에서 다시 바꾼 기록", exact: true }).tap();
        const [list, panel] = await Promise.all([
          other.locator("#journal-content").boundingBox(),
          recordPanel.boundingBox(),
        ]);
        assert.ok(list.x + list.width <= panel.x);
        await other.goBack();
        await recordPanel.waitFor({ state: "hidden" });
        assert.equal(
          await other
            .getByRole("button", { name: "데스크탑에서 다시 바꾼 기록", exact: true })
            .evaluate((node) => node === document.activeElement),
          true,
        );
      }
    }
    const grid = other.getByRole("table", { name: "업무와 요일별 주간 기록" });
    assert.equal(await grid.getByRole("columnheader").count(), 8);
    assert.deepEqual(await grid.getByRole("rowheader").allTextContents(), [
      "프로젝트",
      "운영분기[점검]",
      "데일리 메모",
    ]);
    await grid
      .getByRole("rowheader", { name: "운영", exact: true })
      .getByText("분기[점검]", { exact: true })
      .waitFor();
    assert.equal(
      await other.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts].some((face) => face.family === "Gowun Dodum" && face.status === "loaded");
      }),
      true,
    );
    await other.setViewportSize({ width: 390, height: 844 });
    await other.getByRole("link", { name: "칸반" }).tap();
    const lanes = other.locator(".kanban-lane");
    const laneSelector = other.getByRole("group", { name: "표시할 칸반 섹션" });
    await laneSelector.getByRole("button", { name: /^파킹랏 / }).tap();
    await other.getByRole("heading", { name: "파킹랏" }).waitFor();
    assert.equal(await other.locator(".kanban-lane:visible").count(), 1);
    assert.deepEqual(
      await laneSelector.getByRole("button", { name: /^파킹랏 / }).evaluate((tab) => {
        const stripe = getComputedStyle(tab, "::after");
        return [stripe.height, stripe.borderRadius];
      }),
      ["2px", "0px"],
    );
    const parking = other.locator('[data-kanban-lane="parking"]');
    const todo = other.locator('[data-kanban-lane="todo"]');
    const done = other.locator('[data-kanban-lane="done"]');
    const ids = () =>
      parking
        .locator("[data-kanban-card]")
        .evaluateAll((cards) => cards.map((card) => card.dataset.kanbanCard));
    const initial = await ids();
    assert.equal(initial.length, 2);
    const grip = parking.locator(`[data-kanban-handle="${initial[0]}"]`);
    const next = parking.locator(`[data-kanban-card="${initial[1]}"]`);
    const cdp = await context.newCDPSession(other);
    await grip.scrollIntoViewIfNeeded();
    const from = await grip.boundingBox();
    const to = await next.boundingBox();
    const touch = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touch] });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: touch.x, y: to.y + to.height * 0.75 }],
    });
    await parking.locator('[data-drop-edge="after"]').waitFor();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await other.getByText("카드 순서를 바꿨습니다.", { exact: true }).waitFor();
    assert.deepEqual(await ids(), initial.toReversed());
    await grip.press("ArrowUp");
    assert.deepEqual(await ids(), initial);
    await grip.press("ArrowDown");
    assert.deepEqual(await ids(), initial.toReversed());
    assert.equal(await grip.evaluate((node) => node === document.activeElement), true);
    await cdp.detach();

    const periodButton = parking.getByRole("button", { name: "파킹랏 기간 설정" });
    const periodDialog = other.getByRole("dialog", { name: "파킹랏 · 기간 설정" });
    await periodButton.tap();
    await periodDialog.getByRole("combobox", { name: "표시 기간" }).selectOption("all");
    await periodDialog.getByRole("button", { name: "적용" }).tap();
    assert.deepEqual(await ids(), [pastParkingKey, ...initial.toReversed()]);
    assert.equal(await parking.getByText("전체 기간", { exact: true }).isVisible(), true);
    assert.equal(await todo.getByRole("button", { name: /기간 설정/ }).count(), 0);
    assert.equal(await done.getByRole("button", { name: /기간 설정/ }).count(), 0);
    assert.equal(await todo.getByText("이전 주 TODO", { exact: true }).count(), 0);
    assert.equal(await done.getByText("이전 주 DONE", { exact: true }).count(), 0);
    // U1: 칸반 필터·정렬은 접힌 버튼 — 펼친 뒤 고른다
    const kanbanFilters = other.locator("#kanban-filters");
    if (!(await kanbanFilters.evaluate((details) => details.open)))
      await kanbanFilters.locator("summary").tap();
    await other.getByRole("combobox", { name: "표시 기간" }).selectOption("all");
    assert.equal(await todo.getByText("이전 주 TODO", { exact: true }).count(), 1);
    assert.equal(await done.getByText("이전 주 DONE", { exact: true }).count(), 1);
    assert.deepEqual(await ids(), [pastParkingKey, ...initial.toReversed()]);
    await other.getByRole("combobox", { name: "표시 기간" }).selectOption("week");
    await periodButton.tap();
    await periodDialog.getByRole("combobox", { name: "표시 기간" }).selectOption("custom");
    await periodDialog.getByLabel("시작일", { exact: true }).fill(oldDate);
    await periodDialog.getByLabel("종료일", { exact: true }).fill(oldDate);
    await periodDialog.getByRole("button", { name: "적용" }).tap();
    assert.deepEqual(await ids(), [pastParkingKey]);
    await periodButton.tap();
    await periodDialog.getByRole("combobox", { name: "표시 기간" }).selectOption("all");
    await periodDialog.getByRole("button", { name: "적용" }).tap();
    await other.reload();
    await laneSelector.getByRole("button", { name: /^파킹랏 / }).tap();
    assert.deepEqual(await ids(), [pastParkingKey, ...initial.toReversed()]);
    await parking.getByRole("button", { name: "파킹랏 기본 정렬" }).tap();
    assert.deepEqual(await ids(), [pastParkingKey, ...initial]);
    await lanes
      .filter({ has: other.getByRole("heading", { name: "파킹랏" }) })
      .getByText(/오늘 마감/)
      .waitFor();
    await other.getByRole("button", { name: "데스크탑에서 다시 바꾼 기록", exact: true }).tap();
    await recordPanel.getByRole("button", { name: "기록 편집", exact: true }).tap();
    await other.getByRole("textbox", { name: "본문", exact: true }).fill("모바일에서 바꾼 기록");
    await other.getByRole("button", { name: "저장", exact: true }).tap();
    await recordPanel.getByText("모바일에서 바꾼 기록", { exact: true }).waitFor();
    await recordPanel.getByRole("combobox", { name: /이동할 섹션/ }).selectOption("done");
    await recordPanel.getByRole("button", { name: "이동", exact: true }).tap();
    await other
      .locator(".kanban-lane")
      .filter({ has: other.getByRole("heading", { name: "DONE", exact: true }) })
      .getByText("모바일에서 바꾼 기록")
      .waitFor();
    assert.equal(
      await laneSelector.getByRole("button", { name: /^DONE / }).getAttribute("aria-pressed"),
      "true",
    );
    await other.setViewportSize({ width: 984, height: 844 });
    assert.equal(await other.locator(".kanban-lane:visible").count(), 3);
    const rail = other.locator(".workspace-nav");
    const compactMenu = await rail
      .getByRole("link")
      .evaluateAll((links) => links.map((link) => link.getAttribute("aria-label")));
    assert.equal(compactMenu.length, 6);
    assert.equal(await rail.locator("a span:visible").count(), 0);
    await other.setViewportSize({ width: 1280, height: 844 });
    assert.deepEqual(
      await rail
        .getByRole("link")
        .evaluateAll((links) => links.map((link) => link.getAttribute("aria-label"))),
      compactMenu,
    );
    assert.equal(await rail.locator("a span:visible").count(), 0);
    await other.getByRole("heading", { name: "TODO", exact: true }).waitFor();
    assert.equal(await other.locator(".kanban-lane:visible").count(), 3);
    assert.equal(await other.locator("html").evaluate((el) => el.scrollWidth), 1280);
    await other.setViewportSize({ width: 390, height: 844 });
    await other.getByRole("link", { name: "업무 보드", exact: true }).tap();
    await other.getByText("모바일에서 바꾼 기록").waitFor();
    await other.getByRole("link", { name: "더 보기", exact: true }).tap();
    await other.getByRole("link", { name: "검색", exact: true }).tap();
    const search = other.getByRole("searchbox", { name: "통합 검색" });
    await search.fill("모바일");
    await other.getByText("모바일에서 바꾼 기록").waitFor();
    await other.locator(".search-result mark").getByText("모바일", { exact: true }).waitFor();
    const result = other.locator(".search-result button");
    await result.tap();
    await recordPanel.getByRole("heading", { name: "기록 상세" }).waitFor();
    assert.equal(await recordPanel.evaluate((panel) => panel.matches(":modal")), true);
    const sourceUrl = new URL(
      await recordPanel.getByRole("link", { name: "원래 날짜에서 열기" }).getAttribute("href"),
      origin,
    );
    assert.equal(sourceUrl.pathname, `/app/${spaceId}/day`);
    assert.equal(sourceUrl.searchParams.get("date"), fixtureDate);
    assert.equal(sourceUrl.searchParams.get("record"), itemKey);
    const original = await context.newPage();
    await original.goto(sourceUrl.href);
    await original
      .getByRole("dialog", { name: "기록 상세" })
      .getByText("모바일에서 바꾼 기록", { exact: true })
      .waitFor();
    await original.locator(`[data-record-key="${itemKey}"].search-origin`).waitFor({ state: "attached" });
    await original.close();
    assert.doesNotMatch(decodeURIComponent(other.url()), /모바일/);
    await other.goBack();
    await recordPanel.waitFor({ state: "hidden" });
    assert.equal(await search.inputValue(), "모바일");
    assert.equal(await result.evaluate((node) => node === document.activeElement), true);
    await search.fill("분기[점검]");
    await other.locator(".search-result").getByText("운영 점검 기록").waitFor();
    await other.locator(".search-result mark").getByText("분기[점검]", { exact: true }).waitFor();
    await other.getByRole("combobox", { name: "업무", exact: true }).selectOption("category-a");
    await other.getByText("검색 결과 0건", { exact: true }).waitFor();
    await other.getByRole("combobox", { name: "업무", exact: true }).selectOption("category-b");
    await result.tap();
    await other.setViewportSize({ width: 768, height: 844 });
    await other.locator('.journal[data-layout="split"]').waitFor();
    await recordPanel.getByText("운영 점검 기록").waitFor();
    assert.equal(await recordPanel.evaluate((panel) => panel.matches(":modal")), false);
    assert.equal(await result.isVisible(), true);
    assert.equal(
      await other
        .locator(".workspace-nav")
        .getByRole("link", { name: "업무 보드", exact: true })
        .getAttribute("aria-current"),
      "page",
    );
    assert.equal(await other.locator("html").evaluate((el) => el.scrollWidth), 768);
    await other.setViewportSize({ width: 320, height: 844 });
    await other.locator('.journal[data-layout="single"]').waitFor();
    assert.equal(await other.locator("html").evaluate((el) => el.scrollWidth), 320);
    assert.equal(await recordPanel.evaluate((panel) => panel.matches(":modal")), true);
    await recordPanel.getByRole("button", { name: "닫기", exact: true }).tap();
    await recordPanel.waitFor({ state: "hidden" });
    await other.getByRole("link", { name: "더 보기", exact: true }).tap();
    await other.getByRole("link", { name: "요약", exact: true }).tap();
    await other.getByRole("heading", { level: 1, name: "주간 요약", exact: true }).waitFor();
    const summary = other.getByRole("article", { name: "주간 요약 본문" });
    await summary.getByText("모바일에서 바꾼 기록", { exact: true }).waitFor();
    await summary.getByRole("heading", { name: "프로젝트", exact: true }).waitFor();
    assert.equal(await other.locator("html").evaluate((el) => el.scrollWidth), 320);
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    await other.getByRole("button", { name: "요약 복사", exact: true }).tap();
    await other.getByText("요약을 복사했습니다.", { exact: true }).waitFor();
    assert.match(await other.evaluate(() => navigator.clipboard.readText()), /모바일에서 바꾼 기록/);
    const downloaded = other.waitForEvent("download");
    await other.getByRole("button", { name: "Markdown 다운로드" }).tap();
    const exportFile = await downloaded;
    assert.match(exportFile.suggestedFilename(), /^\d{4}-W\d{2}-summary\.md$/);
    assert.match(await readFile(await exportFile.path(), "utf8"), /■ 프로젝트[\s\S]*모바일에서 바꾼 기록/);
    await other.getByRole("link", { name: "내보내기", exact: true }).tap();
    const downloadButton = other.getByRole("button", { name: "다운로드", exact: true });
    await downloadButton.waitFor();
    for (const width of [320, 390, 768, 1280]) {
      await other.setViewportSize({ width, height: 844 });
      assert.equal(await other.locator("html").evaluate((el) => el.scrollWidth), width);
    }
    await other.setViewportSize({ width: 320, height: 844 });
    const spreadsheet = other.waitForEvent("download");
    await downloadButton.tap();
    const xlsx = await spreadsheet;
    assert.match(xlsx.suggestedFilename(), /^업무일지_검증 일지_\d{4}-W\d{2}\.xlsx$/);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(await xlsx.path());
    assert.deepEqual(
      workbook.worksheets.map((sheet) => sheet.name),
      ["주간보고", "원장", "주간 요약"],
    );
    const cells = workbook.worksheets.map((sheet) =>
      JSON.stringify(sheet.getRows(1, sheet.rowCount).map((row) => row.values)),
    );
    assert.match(cells[0], /연차/);
    assert.match(cells[1], /시작 시각.*마감일/);
    assert.match(cells[1], /모바일에서 바꾼 기록/);
    assert.match(cells[2], /자동 집계/);
    await other.getByRole("radio", { name: "Markdown (.md)" }).check();
    await other.getByRole("combobox", { name: "기간", exact: true }).selectOption("custom");
    await other.getByLabel("시작일").fill("2025-12-29");
    await other.getByLabel("종료일").fill("2026-01-04");
    const journalDownload = other.waitForEvent("download");
    await downloadButton.tap();
    const journalFile = await journalDownload;
    assert.equal(journalFile.suggestedFilename(), "업무일지_검증 일지_2026-W01.md");
    assert.match(await readFile(await journalFile.path(), "utf8"), /보관된 요약[\s\S]*주간 검토 메모/);
    const workerRoute = "**/assets/export-worker.js";
    await other.route(workerRoute, (route) => route.abort());
    await downloadButton.tap();
    await other.getByText("파일을 만들지 못했습니다.", { exact: false }).waitFor();
    await other.unroute(workerRoute);
    const { promise: paused, resolve: finishWorkerRequest } = Promise.withResolvers();
    await other.route(workerRoute, async (route) => {
      await paused;
      await route.abort();
    });
    let cancelledDownload = false;
    const onDownload = () => {
      cancelledDownload = true;
    };
    other.on("download", onDownload);
    try {
      await downloadButton.tap();
      await other.getByRole("button", { name: "취소", exact: true }).tap();
      await other.getByText("내보내기를 취소했습니다.", { exact: true }).waitFor();
    } finally {
      finishWorkerRequest();
      await other.unrouteAll({ behavior: "wait" });
      other.off("download", onDownload);
    }
    assert.equal(cancelledDownload, false);
    await other.goto(`${origin}/app/${spaceId}/summary?date=2025-12-29`);
    await summary.getByText("수정본", { exact: true }).waitFor();
    await summary.getByText("보관된 요약", { exact: true }).waitFor();
    await summary.getByText("수정본을 만든 뒤 주간 기록이 변경됐습니다.").waitFor();
    await summary.getByRole("button", { name: "자동 집계와 비교" }).tap();
    await summary.getByRole("heading", { name: "현재 자동 집계" }).waitFor();
    await summary.getByText(/주간 검토 메모/).waitFor();
    for (const width of [320, 390, 768, 1280]) {
      await other.setViewportSize({ width, height: 844 });
      assert.equal(await other.locator("html").evaluate((el) => el.scrollWidth), width);
      const columns = await summary
        .locator(".summary-comparison")
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
      assert.equal(columns, 1); // 넓은 화면에서도 주간 요약은 보드 오른쪽 패널에 표시된다.
    }
    await other.setViewportSize({ width: 320, height: 844 });
    await summary.getByRole("button", { name: "기록 변경 확인" }).tap();
    await summary.getByRole("status").filter({ hasText: "수정본을 저장했습니다." }).waitFor();
    await summary.getByRole("button", { name: "수정본 편집" }).tap();
    const editSummary = summary.getByRole("textbox", { name: "수정본" });
    await editSummary.fill("브라우저에서 자동 저장한 요약");
    await summary.getByRole("status").filter({ hasText: "수정본을 저장했습니다." }).waitFor();
    await summary.getByRole("button", { name: "편집 닫기" }).tap();
    await other.reload();
    await summary.getByText("브라우저에서 자동 저장한 요약", { exact: true }).waitFor();
    await summary.getByRole("button", { name: "수정본 편집" }).tap();
    summaryFromDesktop("다른 기기에서 저장한 요약");
    await editSummary.fill("충돌해도 보존할 요약");
    await summary.getByRole("status").filter({ hasText: "입력한 내용은 유지했습니다" }).waitFor();
    assert.equal(await editSummary.inputValue(), "충돌해도 보존할 요약");
    await summary.getByRole("button", { name: "최신 수정본 확인" }).tap();
    await summary.getByText("다른 기기에서 저장한 요약", { exact: true }).waitFor();
    other.once("dialog", (dialog) => dialog.accept());
    await summary.getByRole("button", { name: "내 수정본으로 다시 저장" }).tap();
    await summary.getByText("충돌해도 보존할 요약", { exact: true }).waitFor();
    other.once("dialog", (dialog) => dialog.accept());
    await summary.getByRole("button", { name: "수정본 삭제" }).tap();
    await summary.getByText("보관된 AI 초안", { exact: true }).waitFor();
    await summary.getByRole("button", { name: "삭제 되돌리기" }).tap();
    await summary.getByText("충돌해도 보존할 요약", { exact: true }).waitFor();
    let interrupted = false;
    const imageRoute = "**/note-image/**";
    await other.route(imageRoute, async (route) => {
      if (interrupted) return route.continue();
      interrupted = true;
      return route.abort("connectionreset");
    });
    await other.getByRole("link", { name: "주간 메모", exact: true }).tap();
    assert.equal(new URL(other.url()).searchParams.get("date"), "2025-12-29");
    const weeklyNotes = other.getByRole("region", { name: "2026-W01 주간 메모" });
    const sourceMemo = weeklyNotes.locator("#memo-text-box");
    await sourceMemo.getByText("주간 검토 메모", { exact: true }).waitFor();
    await other.getByText("검토 화면 캡처", { exact: true }).waitFor();
    await weeklyNotes.getByText("이미지를 불러올 수 없습니다.", { exact: true }).waitFor();
    await weeklyNotes.getByRole("button", { name: "이미지 다시 불러오기", exact: true }).tap();
    const image = weeklyNotes.getByRole("img", { name: "검토 화면 캡처" });
    await image.scrollIntoViewIfNeeded();
    await other.waitForFunction(() => document.querySelector(".note-image")?.naturalWidth === 1);
    await other.unroute(imageRoute);
    assert.equal(
      await other.getByRole("link", { name: "링크 열기" }).getAttribute("href"),
      "https://example.invalid/notes",
    );
    await sourceMemo.getByRole("link", { name: "검토 문서", exact: true }).tap();
    await other.waitForURL((url) => url.hash === "#memo-link-box");
    const memoRecord = sourceMemo.getByRole("link", { name: "모바일에서 바꾼 기록", exact: true });
    assert.equal(
      await memoRecord.getAttribute("href"),
      `/app/${spaceId}/day?date=${fixtureDate}&record=${itemKey}`,
    );
    await memoRecord.tap();
    await other.waitForURL((url) => url.searchParams.get("record") === itemKey);
    await recordPanel.getByRole("link", { name: "주간 메모 열기", exact: true }).tap();
    await other.waitForURL((url) => url.hash === "#memo-text-box");
    await sourceMemo.waitFor();
    assert.equal(await sourceMemo.evaluate((node) => node === document.activeElement), true);
    await other.setViewportSize({ width: 390, height: 844 });
    const mainAddress = other.url();
    const [cabinetPage] = await Promise.all([
      other.waitForEvent("popup"),
      other.locator(".workspace-nav").getByRole("link", { name: "Cabi.NET", exact: true }).tap(),
    ]);
    await cabinetPage.waitForURL("**/cabinet?**");
    await cabinetPage.setViewportSize({ width: 390, height: 844 });
    assert.equal(other.url(), mainAddress);
    assert.equal(await cabinetPage.locator("#board-context").count(), 0);
    assert.equal(await cabinetPage.evaluate(() => window.opener), null);
    assert.equal(new URL(cabinetPage.url()).searchParams.get("date"), "2025-12-29");
    const materialSearch = cabinetPage.getByRole("searchbox", { name: "자료 검색" });
    await materialSearch.fill("업무노트 본문");
    await cabinetPage.getByRole("button", { name: /운영 업무노트/ }).tap();
    const material = cabinetPage.getByRole("dialog", { name: "자료 상세" });
    await material.getByText("업무노트 본문", { exact: true }).waitFor();
    const notePreview = material.locator(".cabi-note-preview .ProseMirror");
    await notePreview.locator("th").getByText("머리글", { exact: true }).waitFor();
    assert.ok(await notePreview.locator("strong .note-c-blue, .note-c-blue strong").count());
    assert.equal(await notePreview.locator("hr").count(), 1);
    const noteStyle = (root) => {
      const element = root.querySelector(".ProseMirror") ?? root;
      const paragraph = element.querySelector("p");
      const hr = element.querySelector("hr");
      const col = element.querySelector("col");
      return {
        size: getComputedStyle(paragraph).fontSize,
        font: getComputedStyle(paragraph).fontFamily,
        divider: getComputedStyle(hr).borderTopWidth,
        column: getComputedStyle(col).width,
      };
    };
    const previewStyle = await notePreview.evaluate(noteStyle);
    assert.equal(previewStyle.divider, "1px");
    assert.equal(previewStyle.column, "140px");
    assert.equal(await notePreview.locator("li[data-cabi-number='3.']").count(), 1);
    await cabinetPage.waitForFunction(
      () => document.querySelector(".cabi-note-preview img")?.naturalWidth === 1,
    );

    assert.equal(await material.evaluate((panel) => panel.matches(":modal")), true);
    await material.getByRole("button", { name: "업무노트 열기", exact: true }).tap();
    const noteEditor = cabinetPage.getByRole("dialog", { name: "업무노트", exact: true });
    const documentBody = noteEditor.getByRole("textbox", { name: "업무노트 본문" });
    const [markdown] = await Promise.all([
      cabinetPage.waitForEvent("download"),
      noteEditor.getByRole("button", { name: "Markdown 내보내기" }).tap(),
    ]);
    assert.match(markdown.suggestedFilename(), /\.zip$/);
    const archive = await JSZip.loadAsync(await readFile(await markdown.path()));
    const [bodyFile] = archive.file(/\.md$/);
    const [imageFile] = archive.file(/_images\/1\.png$/);
    const exportedBody = await bodyFile.async("string");
    assert.match(exportedBody, /업무노트 본문/);
    assert.ok(exportedBody.includes(`](<${imageFile.name}>)`));
    assert.ok((await imageFile.async("uint8array")).length > 0);
    await cabinetPage.emulateMedia({ media: "print" });
    await cabinetPage.evaluate(() => {
      window.print = () => {
        const title = document.querySelector("#cabi-note-print-title");
        const header = document.querySelector("#cabi-note-editor .record-panel-header");
        document.documentElement.dataset.printedTitle =
          getComputedStyle(title).display === "block" && getComputedStyle(header).display === "none"
            ? title.textContent
            : "";
      };
    });
    await noteEditor.getByRole("button", { name: "인쇄 또는 PDF 저장" }).tap();
    assert.equal(await cabinetPage.locator("html").getAttribute("data-printed-title"), "운영 업무노트");
    await cabinetPage.emulateMedia({ media: "screen" });
    await documentBody.waitFor();
    assert.deepEqual(await documentBody.evaluate(noteStyle), previewStyle);
    await documentBody.getByText("편집할 칸").click();
    await cabinetPage.keyboard.press("End");
    await cabinetPage.keyboard.insertText(" 변경");
    await documentBody.getByText("편집할 칸 변경").waitFor();
    const noteTools = noteEditor.getByRole("group", { name: "업무노트 편집 도구" });
    await noteTools.getByRole("button", { name: "추가", exact: true }).waitFor();
    assert.equal(await noteTools.getByRole("button", { name: /블록 작업/ }).count(), 0);
    cabinetPage.once("dialog", (confirmation) => confirmation.accept());
    await noteEditor.getByRole("button", { name: "취소", exact: true }).tap();
    await noteEditor.getByText("업무노트 본문", { exact: true }).waitFor();
    await noteEditor.getByRole("button", { name: "편집", exact: true }).tap();
    await documentBody.getByText("편집할 칸").click();
    await cabinetPage.keyboard.press("End");
    await cabinetPage.keyboard.insertText(" 저장");
    await noteEditor.getByRole("button", { name: "저장", exact: true }).tap();
    await noteEditor.waitFor({ state: "hidden" });
    await notePreview.getByText("편집할 칸 저장", { exact: true }).waitFor();
    assert.deepEqual(await notePreview.evaluate(noteStyle), previewStyle);
    await material.getByRole("button", { name: "닫기", exact: true }).tap();
    await material.waitFor({ state: "hidden" });
    assert.equal(await materialSearch.inputValue(), "업무노트 본문");
    await materialSearch.fill("");
    await cabinetPage.getByRole("combobox", { name: "자료 유형" }).selectOption("folder");
    assert.equal(await cabinetPage.getByRole("button", { name: /운영 업무노트/ }).count(), 0);
    const folder = cabinetPage.getByRole("button", { name: /검토 자료 폴더/ });
    assert.deepEqual(
      await folder.evaluate((node) => {
        const css = getComputedStyle(node);
        return [
          css.borderLeftWidth,
          css.borderTopLeftRadius,
          css.borderBottomLeftRadius,
          css.borderLeftColor,
        ];
      }),
      ["4px", "0px", "0px", "rgb(235, 104, 52)"],
    );
    await folder.tap();
    await material.getByText(/해당 데스크탑 앱에서 열 수 있습니다/).waitFor();
    const recordLink = material.getByRole("link", { name: "모바일에서 바꾼 기록", exact: true });
    await recordLink.waitFor();
    assert.equal(
      await recordLink.getAttribute("href"),
      `/app/${spaceId}/day?date=${fixtureDate}&record=${itemKey}`,
    );
    assert.equal(await material.getByRole("link", { name: "링크 열기" }).count(), 0);
    await cabinetPage.setViewportSize({ width: 768, height: 844 });
    await cabinetPage.locator('.journal[data-layout="split"]').waitFor();
    assert.equal(await material.evaluate((panel) => panel.matches(":modal")), false);
    assert.equal(await cabinetPage.locator(".material-list").isVisible(), true);
    assert.equal(await cabinetPage.locator("html").evaluate((el) => el.scrollWidth), 768);
    await cabinetPage.goBack();
    await material.waitFor({ state: "hidden" });
    assert.equal(await folder.evaluate((node) => node === document.activeElement), true);
    const cabiLayout = cabinetPage.getByRole("combobox", { name: "자료 보기 방식" });
    await cabiLayout.selectOption("cards");
    await cabinetPage.locator('.material-list[data-layout="cards"]').waitFor();
    const cabiScope = cabinetPage.getByRole("combobox", { name: "업무 상태" });
    await cabiScope.selectOption("ongoing");
    assert.equal(await cabinetPage.locator("html").evaluate((el) => el.scrollWidth), 768);
    await cabiScope.selectOption("all");

    await cabinetPage.getByRole("combobox", { name: "자료 유형" }).selectOption("note");
    await cabinetPage.getByRole("button", { name: /운영 업무노트/ }).tap();
    await cabinetPage.getByRole("button", { name: "업무노트 열기", exact: true }).tap();
    await documentBody.waitFor();
    await noteEditor.locator("#cabi-note-file").setInputFiles({
      name: "검토.md",
      mimeType: "text/markdown",
      buffer: Buffer.from("## Markdown 확인\n\n본문을 불러왔습니다."),
    });
    await documentBody.getByText("본문을 불러왔습니다.", { exact: true }).waitFor();
    await cabinetPage.close();
    await other.setViewportSize({ width: 320, height: 844 });
    await other.goto(`${origin}/app/${spaceId}/day?date=${fixtureDate}`);
    await other.locator(`[data-record-key="${itemKey}"]`).tap();
    await recordPanel.getByRole("button", { name: "기록 편집", exact: true }).tap();
    const startTimeInput = recordPanel.getByLabel("시작 시각", { exact: true });
    const dueDateInput = recordPanel.getByLabel("마감일", { exact: true });
    await startTimeInput.fill("10:15");
    await dueDateInput.fill(fixtureDate);
    assert.equal(await recordPanel.evaluate((node) => node.scrollWidth <= node.clientWidth), true);
    await recordPanel.getByRole("button", { name: "저장", exact: true }).tap();
    await recordPanel.getByText("10:15", { exact: true }).waitFor();
    await recordPanel.getByText(/오늘 마감/).waitFor();
    await recordPanel.getByText("모바일에서 바꾼 기록", { exact: true }).waitFor();
    await recordPanel.getByRole("button", { name: "기록 편집", exact: true }).tap();
    assert.equal(await startTimeInput.inputValue(), "10:15");
    assert.equal(await dueDateInput.inputValue(), fixtureDate);
    await recordPanel.getByRole("button", { name: "시작 시각 지우기", exact: true }).tap();
    await recordPanel.getByRole("button", { name: "마감일 지우기", exact: true }).tap();
    await recordPanel.getByRole("button", { name: "저장", exact: true }).tap();
    await recordPanel.getByRole("heading", { name: "기록 상세", exact: true }).waitFor();
    assert.equal(await recordPanel.getByText("10:15", { exact: true }).count(), 0);
    assert.equal(await recordPanel.getByText(/오늘 마감/).count(), 0);
    await recordPanel.getByRole("button", { name: "닫기", exact: true }).tap();
    await recordPanel.waitFor({ state: "hidden" });
    await other.locator("#journal-spaces").tap();
    await spacesPicker.getByRole("link", { name: "빈 검증 공간", exact: true }).tap();
    await other.waitForURL(`**/app/${emptySpaceId}/day`);
    await other.getByText("이 날의 기록이 없습니다.", { exact: true }).waitFor();
    assert.equal(await other.getByText("모바일에서 바꾼 기록", { exact: true }).count(), 0);

    await other.goto(origin + "/spaces");
    await other.getByRole("link", { name: "검증 일지", exact: true }).waitFor();
    await other.getByRole("button", { name: "목록 순서", exact: true }).tap();
    await other.getByRole("button", { name: "빈 검증 공간 위로", exact: true }).tap();
    assert.match(await other.locator("#space-list li").first().textContent(), /빈 검증 공간/);
    await other.reload();
    await other.getByRole("link", { name: "검증 일지", exact: true }).waitFor();
    assert.match(await other.locator("#space-list li").first().textContent(), /빈 검증 공간/);
    const spaceGear = other.getByRole("link", { name: "검증 일지 워크스페이스 설정", exact: true });
    assert.equal((await spaceGear.textContent()).trim(), "");
    await spaceGear.tap();
    await other.getByRole("heading", { name: "워크스페이스 설정", exact: true }).waitFor();
    await other.getByRole("heading", { name: "워크스페이스 외형", exact: true }).waitFor();
    for (const width of [320, 390, 768, 1280]) {
      await other.setViewportSize({ width, height: 844 });
      assert.equal(await other.locator("html").evaluate((el) => el.scrollWidth), width);
    }
    await other.setViewportSize({ width: 320, height: 844 });
    const spaceName = other.getByRole("textbox", { name: "워크스페이스 이름" });
    assert.equal(await spaceName.inputValue(), "검증 일지");
    await spaceName.fill("프로젝트 공간");
    await other.locator('label.web-chip:has(input[value="c2"])').tap();
    await other.locator('label.web-chip:has(input[value="folder"])').tap();
    const mark = other.locator("#appearance-mark");
    assert.equal(await mark.getAttribute("data-work-color"), "c2");
    await other.waitForFunction(() => document.querySelector("#appearance-mark svg").getBBox().width > 0);
    await other.getByRole("button", { name: "저장", exact: true }).tap();
    await other.getByText("워크스페이스 설정을 저장했습니다.", { exact: true }).waitFor();
    assert.equal(await other.locator("#journal-name").textContent(), "프로젝트 공간");
    await other.reload();
    await other.getByRole("heading", { name: "워크스페이스 외형", exact: true }).waitFor();
    assert.equal(await spaceName.inputValue(), "프로젝트 공간");
    assert.equal(await other.locator("#journal-space-mark").getAttribute("data-icon"), "folder");
    await other.locator("#journal-spaces").tap();
    const pickerRows = spacesPicker.locator(".space-list li");
    await pickerRows.first().getByRole("link", { name: "빈 검증 공간", exact: true }).waitFor();
    assert.equal(await pickerRows.last().locator(".web-space-mark").getAttribute("data-icon"), "folder");
    await spacesPicker.getByRole("link", { name: "신규 워크스페이스", exact: true }).tap();
    await other.waitForURL("**/spaces/new");
    const creationName = other.getByRole("textbox", { name: "워크스페이스 이름" });
    await creationName.fill("모바일 새 공간");
    await other.locator('label.web-chip:has(input[value="c7"])').tap();
    await other.locator('label.web-chip:has(input[value="calendar"])').tap();
    for (const width of [320, 390, 768, 1280]) {
      await other.setViewportSize({ width, height: 844 });
      assert.equal(await other.locator("html").evaluate((el) => el.scrollWidth), width);
    }
    await other.setViewportSize({ width: 320, height: 844 });
    assert.equal(await other.locator("#creation-mark").getAttribute("data-icon"), "calendar");
    loseNextCreationReply();
    await other.getByRole("button", { name: "워크스페이스 만들기", exact: true }).tap();
    await other.getByText(/워크스페이스 생성 결과를 확인하지 못했습니다/).waitFor();
    await other.reload();
    await other.getByText(/시작한 워크스페이스 생성 요청을 이어갈 수 있습니다/).waitFor();
    assert.equal(await creationName.inputValue(), "모바일 새 공간");
    await other.getByRole("button", { name: "다시 시도", exact: true }).tap();
    await other.waitForURL("**/day");
    await other.locator("#journal-name").filter({ hasText: "모바일 새 공간" }).waitFor();
    await other.getByText("이 날의 기록이 없습니다.", { exact: true }).waitFor();
    assert.equal(await other.locator("#journal-space-mark").getAttribute("data-icon"), "calendar");
    const onlineList = await (await other.request.get(origin + "/api/spaces")).json();
    assert.equal(onlineList.spaces.filter(({ name }) => name === "모바일 새 공간").length, 1);
    const newId = onlineList.spaces.find(({ name }) => name === "모바일 새 공간").id;
    const sameSpace = await context.newPage();
    await sameSpace.goto(origin + `/app/${newId}/day`);
    await sameSpace.getByText("이 날의 기록이 없습니다.", { exact: true }).waitFor();
    await other.goto(origin + `/app/${newId}/settings`);
    const remove = other.locator(".delete-panel > button");
    await remove.evaluate((button) => button.scrollIntoView({ block: "center" }));
    await remove.tap();
    const confirmation = other.locator("#delete-confirmation");
    const confirm = other.locator("#delete-form button[type=submit]");
    assert.equal(await confirmation.evaluate((element) => element === document.activeElement), true);
    assert.equal(await confirm.isEnabled(), false);
    await confirmation.fill("다른 공간");
    assert.equal(await confirm.isEnabled(), false);
    await other.getByRole("button", { name: "취소", exact: true }).tap();
    assert.equal(await confirmation.isVisible(), false);
    await remove.tap();
    await confirmation.fill("모바일 새 공간");
    for (const width of [320, 390, 768, 1280]) {
      await other.setViewportSize({ width, height: 844 });
      assert.equal(await other.locator("html").evaluate((el) => el.scrollWidth), width);
    }
    await other.setViewportSize({ width: 320, height: 844 });
    await confirm.tap();
    await other.waitForURL("**/spaces?notice=space-removed");
    await sameSpace.waitForURL("**/spaces?notice=space-removed");
    await sameSpace.close();
    await other.getByRole("status").filter({ hasText: "워크스페이스를 삭제했습니다." }).waitFor();
    assert.equal(await other.getByRole("link", { name: "모바일 새 공간", exact: true }).count(), 0);
    await page.getByRole("button", { name: "로그아웃", exact: true }).tap();
    await page.waitForURL("**/login");
    await other.waitForURL("**/login");
    await other.goBack();
    assert.notEqual(new URL(other.url()).pathname, "/spaces");
    await other.goto(origin + "/login");
    await other.getByLabel("이메일", { exact: true }).fill(secondEmail);
    await other.getByRole("checkbox").check();
    await other.getByRole("button", { name: "인증번호 받기" }).tap();
    await other.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await other.getByRole("button", { name: "로그인", exact: true }).tap();
    await other.waitForURL("**/spaces");
    await page.goto(origin + "/spaces");
    await page.getByText(secondEmail, { exact: true }).waitFor();
    await other.getByRole("link", { name: "계정 설정", exact: true }).tap();
    await remove.tap();
    await confirmation.fill(secondEmail);
    await confirm.tap();
    await other.waitForURL("**/login?notice=account-removed");
    await other.getByRole("status").filter({ hasText: "계정 삭제 요청이 접수되었습니다." }).waitFor();
    await page.waitForURL("**/login");
  },
);

test(
  "Chromium adds records from a wide weekly cell and a narrow daily board",
  {
    skip: !process.env.WJB_TEST_CHROMIUM,
  },
  async (t) => {
    const { origin, loseNextEntryReply } = await fixture(t, { weeklyLayout: true });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 844 }, hasTouch: true });
    page.on("pageerror", (error) => t.diagnostic(error.stack));
    page.setDefaultTimeout(6000);
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");
    await page.goto(origin + `/app/${spaceId}/week?date=${fixtureDate}`);
    const dialog = page.getByRole("dialog", { name: "기록 추가", exact: true });
    await page.getByRole("button", { name: `프로젝트 ${fixtureDate} 기록 추가`, exact: true }).tap();
    assert.equal(await dialog.getByLabel("업무", { exact: true }).inputValue(), "category-a");
    const textbox = dialog.locator("#quick-entry-text");
    await textbox.fill("웹에서 첫 기록\n웹에서 둘째 기록\n");
    await textbox.dispatchEvent("compositionstart");
    await dialog.getByRole("button", { name: "저장", exact: true }).tap();
    assert.equal(await dialog.isVisible(), true);
    await textbox.dispatchEvent("compositionend");
    loseNextEntryReply();
    await dialog.getByRole("button", { name: "저장", exact: true }).tap();
    await dialog.getByText(/저장 결과를 확인하지 못했습니다/).waitFor();
    assert.equal(await textbox.isEnabled(), false);
    await dialog.getByRole("button", { name: "같은 요청 다시 시도", exact: true }).tap();
    await page.getByRole("heading", { name: "기록 상세", exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "웹에서 첫 기록", exact: false }).count(), 1);
    assert.equal(await page.getByRole("button", { name: "웹에서 둘째 기록", exact: false }).count(), 1);

    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto(origin + `/app/${spaceId}/day?date=${fixtureDate}`);
    await page.getByRole("button", { name: "기록 추가", exact: true }).tap();
    await dialog.getByLabel("업무", { exact: true }).selectOption({ label: "새 업무 만들기" });
    await dialog.getByLabel("새 업무 이름").fill("모바일 새 업무");
    await dialog.locator('label.web-chip:has(input[value="c7"])').tap();
    await textbox.fill("모바일 첫 항목");
    await dialog.getByRole("button", { name: "세부 항목 추가", exact: true }).tap();
    await dialog.getByLabel("세부 항목 1", { exact: true }).fill("모바일 세부 항목");
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 320);
    await dialog.getByRole("button", { name: "저장", exact: true }).tap();
    await page.getByRole("heading", { name: "기록 상세", exact: true }).waitFor();
    await page.getByRole("heading", { name: "모바일 새 업무", exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: /모바일 세부 항목/ }).count(), 1);
  },
);

test(
  "Chromium shows week record handles on mouse hover and keyboard focus and keeps weekend columns narrow",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const key = "89".repeat(32);
    const periods = lifecycleRecords.filter(({ value }) =>
      ["category-a", "category-b"].includes(value.category_id),
    );
    const { origin } = await fixture(t, {
      weeklyLayout: true,
      entryStructureEnabled: true,
      entryBoardToolsEnabled: true,
      additionalBoardRecords: [
        ...periods,
        {
          table: "entry_item",
          key,
          value: {
            ...entryFixture,
            id: "마우스 손잡이 항목",
            seq: 2,
            text: "마우스 손잡이 항목",
            flagged: 0,
          },
        },
      ],
    });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).click();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await page.waitForURL("**/spaces");
    await page.goto(origin + `/app/${spaceId}/week?date=${fixtureDate}`);
    const opacity = (locator) => locator.evaluate((el) => getComputedStyle(el).opacity);
    const grip = page.getByRole("button", { name: "마우스 손잡이 항목 이동 손잡이" });
    const add = page.getByRole("button", { name: `프로젝트 ${fixtureDate} 기록 추가`, exact: true });
    await grip.waitFor();
    await page.mouse.move(0, 0);
    assert.equal(await opacity(grip), "0");
    assert.equal(await opacity(add), "0");
    await page.locator("[data-board-row]").filter({ hasText: "마우스 손잡이 항목" }).hover();
    assert.equal(await opacity(grip), "1");
    assert.equal(await opacity(add), "1");
    await page.mouse.move(0, 0);
    await add.focus();
    assert.equal(await opacity(add), "1");
    await grip.focus();
    assert.equal(await opacity(grip), "1");

    const widths = await page
      .locator(".week-grid thead th")
      .evaluateAll((cells) => cells.map((cell) => [cell.dataset.weekNarrow !== undefined, cell.offsetWidth]));
    const weekday = widths[1][1];
    for (const [narrow, width] of widths.slice(1)) if (narrow) assert.ok(width < weekday * 0.75);
    assert.ok(widths.some(([narrow]) => narrow));
  },
);

test(
  "Chromium back icon returns through visited screens and falls back to the parent screen",
  {
    skip: !process.env.WJB_TEST_CHROMIUM,
  },
  async (t) => {
    const { origin } = await fixture(t, { weeklyLayout: true });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");
    const back = page.getByRole("link", { name: "뒤로", exact: true });
    assert.equal(await back.count(), 0);
    await page.goto(`${origin}/app/${spaceId}/more`);
    assert.equal(await back.count(), 0);
    await page.getByRole("link", { name: "요약", exact: true }).tap();
    await page.waitForURL("**/summary**");
    await page.getByRole("link", { name: "주간 메모", exact: true }).tap();
    await page.waitForURL("**/notes**");
    await back.tap();
    await page.waitForURL("**/summary**");
    await back.tap();
    await page.waitForURL("**/more**");
    await page.goto(origin + "/settings/account");
    await back.tap();
    await page.waitForURL("**/more**");

    const fresh = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await fresh.context().addCookies(await page.context().cookies());
    await fresh.goto(`${origin}/app/${spaceId}/export?date=${fixtureDate}`);
    await fresh.getByRole("link", { name: "뒤로", exact: true }).click();
    await fresh.waitForURL(`**/app/${spaceId}/week?date=${fixtureDate}`);
  },
);

test(
  "Chromium uses responsive important groups and record status actions",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const { origin, loseNextStatusReply } = await fixture(t, { importantItems: true });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");
    await page.goto(origin + `/app/${spaceId}/day?date=${fixtureDate}`);
    const count = page.locator("#important-count");
    await count.filter({ hasText: /^1$/ }).waitFor();
    assert.equal(await count.getAttribute("data-late"), "true");
    await page.getByRole("button", { name: /데스크탑 최신 기록/ }).tap();
    const detail = page.getByRole("dialog", { name: "기록 상세" });
    const mark = detail.getByRole("button", { name: "중요로 표시", exact: true });
    const clear = detail.getByRole("button", { name: "중요 표시 해제", exact: true });
    await mark.tap();
    await clear.waitFor();
    await clear.tap();
    await mark.waitFor();
    await mark.tap();
    await clear.waitFor();
    loseNextStatusReply();
    const complete = detail.getByRole("button", { name: "완료", exact: true });
    await complete.tap();
    await detail.getByText(/저장을 확인하지 못했습니다/).waitFor();
    await complete.tap();
    await detail.getByRole("button", { name: "완료 취소", exact: true }).waitFor();
    await detail.getByRole("button", { name: "닫기", exact: true }).tap();
    await page.getByRole("link", { name: /중요 업무/ }).tap();
    await page.getByRole("heading", { name: "마감 업무", exact: true }).waitFor();
    await page.getByText(/⏳ \d+\/\d+\(.\) · \d+일 지남/).waitFor();
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), width);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "이 주 완료 · 1", exact: true }).tap();
    assert.equal(await page.getByText("일반 완료 항목", { exact: true }).count(), 0);
    await page.getByRole("button", { name: /데스크탑 최신 기록/ }).tap();
    assert.match(
      await detail.getByRole("link", { name: "원래 날짜에서 열기" }).getAttribute("href"),
      /\/day\?date=/,
    );
    await detail.getByRole("button", { name: "완료 취소", exact: true }).tap();
    await clear.waitFor();
    await detail.getByRole("button", { name: "닫기", exact: true }).tap();
    await page.getByRole("button", { name: "진행 중 · 2", exact: true }).tap();
    await page.getByRole("button", { name: /데스크탑 최신 기록/ }).waitFor();
  },
);

test(
  "Chromium transfers a record with conflict recovery and an idempotent copy",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const { origin, changeFromDesktop, loseNextTransferReply } = await fixture(t, { dateTransfer: true });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");
    await page.goto(origin + `/app/${spaceId}/day?date=${fixtureDate}`);
    await page.getByRole("button", { name: /데스크탑 최신 기록/ }).tap();
    const detail = page.getByRole("dialog", { name: "기록 상세" });
    await detail.locator(".record-more > summary").tap();
    await detail.getByRole("button", { name: "다른 날짜로 옮기기", exact: true }).tap();
    const transfer = page.locator("#entry-transfer");
    const date = transfer.getByLabel("대상 날짜");
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), width);
      assert.equal(await date.isVisible(), true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await date.fill(fixtureDate);
    await transfer.getByRole("button", { name: "옮기기", exact: true }).tap();
    await transfer.getByText("다른 날짜를 선택해 주세요.").waitFor();
    await date.fill(otherFixtureDate);
    changeFromDesktop("다른 기기의 최신 기록");
    await transfer.getByRole("button", { name: "옮기기", exact: true }).tap();
    await transfer.getByText(/워크스페이스의 기록이 바뀌었습니다/).waitFor();
    await transfer.getByRole("button", { name: "최신 기록 불러오기" }).tap();
    await transfer.getByText(/다른 기기의 최신 기록/).waitFor();
    assert.equal(await date.inputValue(), otherFixtureDate);
    await transfer.getByRole("button", { name: "옮기기", exact: true }).tap();
    await page.waitForURL(`**/day?date=${otherFixtureDate}&record=${itemKey}`);
    await detail.getByText("다른 기기의 최신 기록", { exact: true }).waitFor();
    await detail.locator(".record-more > summary").tap();
    await detail.getByRole("button", { name: "날짜 지정 복제", exact: true }).tap();
    assert.equal(await date.inputValue(), otherFixtureDate);
    loseNextTransferReply();
    await transfer.getByRole("button", { name: "복제하기", exact: true }).tap();
    await transfer.getByText(/같은 요청으로 다시 시도할 수 있습니다/).waitFor();
    assert.equal(await date.isEnabled(), false);
    await transfer.getByRole("button", { name: "같은 요청 다시 시도", exact: true }).tap();
    await page.waitForURL((url) => url.searchParams.get("record") !== itemKey);
    await detail.getByText("다른 기기의 최신 기록", { exact: true }).waitFor();
    const records = await (await page.request.get(origin + `/api/spaces/${spaceId}/changes?after=0`)).json();
    const transferred = records.records.filter(({ value }) => value.text === "다른 기기의 최신 기록");
    assert.equal(transferred.length, 2);
    assert.equal(
      transferred.every(({ value }) => value.date === otherFixtureDate),
      true,
    );
    assert.notEqual(transferred[0].value.id, transferred[1].value.id);
  },
);

test("category appearance uses the same record revision and preserves desktop metadata", async (t) => {
  const { request } = await fixture(t);
  const challenge = await request("/api/auth/code", { payload: { email, agreed: true, version } });
  const owner = cookies(
    await request("/api/auth/verify", { payload: { code }, cookies: cookies(challenge) }),
  );
  const prefix = `/api/spaces/${spaceId}`;
  const { records } = await (
    await request(prefix + "/records?manifest=" + manifest, { cookies: owner })
  ).json();
  const category = records.find(({ key }) => key === categoryKey);
  assert.equal(category.value.nudge_snoozed_until, undefined);
  const payload = {
    edit: category.target,
    name: "  온라인 업무  ",
    color: "c4",
    editedAt: new Date().toISOString(),
    opId: randomUUID(),
  };
  assert.equal((await request(prefix + "/category", { payload })).status, 401);
  assert.equal(
    (await request(prefix + "/category", { cookies: owner, payload: { ...payload, color: "bad" } })).status,
    400,
  );
  assert.deepEqual(await (await request(prefix + "/category", { cookies: owner, payload })).json(), {
    saved: true,
  });
  assert.equal((await request(prefix + "/category", { cookies: owner, payload })).status, 200);
  assert.equal(
    (await request(prefix + "/category", { cookies: owner, payload: { ...payload, opId: randomUUID() } }))
      .status,
    409,
  );
  const synced = await (await request(prefix + "/changes?after=0", { cookies: owner })).json();
  assert.deepEqual(synced.records.find(({ key }) => key === categoryKey).value, {
    id: categoryFixture.id,
    name: "온라인 업무",
    color: "c4",
    sort_order: 0,
  });
});

test("category tags can be removed and restored with the existing relationship revision", async (t) => {
  const categoryName = "프로  젝트";
  const { request } = await fixture(t, { weeklyLayout: true, categoryName });
  const challenge = await request("/api/auth/code", { payload: { email, agreed: true, version } });
  const owner = cookies(
    await request("/api/auth/verify", { payload: { code }, cookies: cookies(challenge) }),
  );
  const prefix = `/api/spaces/${spaceId}`;
  const read = async (path) => (await (await request(prefix + path, { cookies: owner })).json()).records;
  const initial = [
    ...(await read("/records?manifest=" + manifest)),
    ...(await read(`/records?manifest=${manifest}&table=entry_item&key=${itemKey}`)),
  ];
  const snapshot = new Map(initial.map((row) => [row.key, row]));
  const linkKey = hash(["category_tag", ["category-a", "tag-b"]]);
  const make = (on, link = snapshot.get(linkKey)?.edit ?? null) => ({
    edit: snapshot.get(categoryKey).target,
    name: categoryName,
    color: categoryFixture.color,
    editedAt: new Date().toISOString(),
    opId: randomUUID(),
    tags: [{ tag: snapshot.get(tagBKey).target, link, on }],
  });
  const save = (payload) => request(prefix + "/category", { cookies: owner, payload });
  const sync = async () => {
    for (const row of await read("/changes?after=0")) snapshot.set(row.key, row);
  };
  assert.equal((await save(make(true, snapshot.get(categoryBTagKey).edit))).status, 400);
  const add = make(true);
  assert.equal((await save(add)).status, 200);
  await sync();
  assert.deepEqual(snapshot.get(linkKey).value, { category_id: "category-a", tag_id: "tag-b" });
  assert.equal((await save(make(false))).status, 200);
  await sync();
  assert.equal(snapshot.get(linkKey).value, null);
  assert.ok(snapshot.get(linkKey).edit);
  assert.equal((await save(make(true, null))).status, 409);
  const restore = make(true);
  assert.equal((await save(restore)).status, 200);
  assert.equal((await save(restore)).status, 200);
  await sync();
  assert.equal(snapshot.get(linkKey).value.tag_id, "tag-b");
  assert.deepEqual(snapshot.get(categoryKey).value, {
    id: "category-a",
    name: categoryName,
    color: "c1",
    sort_order: 0,
  });
});

test(
  "Chromium remembers tag filters and edits shared category appearance",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const { origin } = await fixture(t, { weeklyLayout: true });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 844 }, hasTouch: true });
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");
    const week = origin + `/app/${spaceId}/week?date=${fixtureDate}`;
    await page.goto(week);
    const table = page.getByRole("table", { name: "업무와 요일별 주간 기록" });
    await table.getByRole("rowheader", { name: "프로젝트", exact: true }).waitFor();
    const tagControl = page.locator("#journal-tag-filter");
    await tagControl.locator("summary").tap();
    await page.getByRole("checkbox", { name: "분기[점검]", exact: true }).check();
    assert.equal(await table.getByRole("rowheader", { name: "프로젝트", exact: true }).count(), 0);
    await table.getByRole("rowheader", { name: "운영", exact: true }).waitFor();
    await page.getByRole("checkbox", { name: "태그 없음", exact: true }).check();
    await table.getByRole("rowheader", { name: "프로젝트", exact: true }).waitFor();
    await page.getByRole("checkbox", { name: "태그 없음", exact: true }).uncheck();
    await page.reload();
    await tagControl
      .locator("summary")
      .filter({ hasText: /태그 필터 · 1/ })
      .waitFor();
    assert.equal(await table.getByRole("rowheader", { name: "프로젝트", exact: true }).count(), 0);
    await tagControl.locator("summary").tap();
    await page.getByRole("button", { name: "태그 필터 해제", exact: true }).tap();
    await table.getByRole("rowheader", { name: "프로젝트", exact: true }).waitFor();

    await page.getByRole("button", { name: "업무 설정", exact: true }).tap();
    const settings = page.getByRole("dialog", { name: "업무 설정", exact: true });
    await settings.getByLabel("편집할 업무").selectOption("category-a");
    await settings.getByLabel("업무 이름").fill("온라인 프로젝트");
    await settings.locator('label.web-chip:has(input[value="c7"])').tap();
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), width);
    }
    await settings.getByRole("button", { name: "저장", exact: true }).tap();
    const updated = table.getByRole("rowheader", { name: "온라인 프로젝트", exact: true });
    await updated.waitFor();
    assert.equal(await updated.getAttribute("data-work-color"), "c7");
    await page.reload();
    await updated.waitFor();

    await tagControl.locator("summary").tap();
    await tagControl.getByRole("checkbox", { name: "분기[점검]", exact: true }).check();
    await updated.waitFor({ state: "hidden" });
    const editCategory = async () => {
      await page.getByRole("button", { name: "업무 설정", exact: true }).tap();
      await settings.getByLabel("편집할 업무").selectOption("category-a");
      return settings.getByRole("checkbox", { name: "분기[점검]", exact: true });
    };
    const saveCategory = settings.getByRole("button", { name: "저장", exact: true });
    const checkbox = await editCategory();
    assert.equal(await checkbox.isChecked(), false);
    await checkbox.check();
    await saveCategory.tap();
    await updated.waitFor();
    assert.equal(await (await editCategory()).isChecked(), true);
    await checkbox.uncheck();
    await saveCategory.tap();
    await updated.waitFor({ state: "hidden" });
    await (await editCategory()).check();
    await saveCategory.tap();
    await updated.waitFor();

    await page.getByRole("button", { name: "기록 추가", exact: true }).tap();
    const add = page.getByRole("dialog", { name: "기록 추가", exact: true });
    await add.getByLabel("업무", { exact: true }).selectOption({ label: "새 업무 만들기" });
    await add.getByText("적용할 태그 분기[점검]", { exact: true }).waitFor();
    await add.getByLabel("새 업무 이름").fill("태그가 연결된 업무");
    await add.locator("#quick-entry-text").fill("필터에서 추가한 기록");
    await add.getByRole("button", { name: "저장", exact: true }).tap();
    await page.getByRole("heading", { name: "기록 상세", exact: true }).waitFor();
    await table.getByRole("rowheader", { name: "태그가 연결된 업무", exact: true }).waitFor();
  },
);

test(
  "Chromium manages workspace tags and refreshes conflicting revisions",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const { origin, changeFromDesktop } = await fixture(t, { weeklyLayout: true, tagManagement: true });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");
    await page.goto(origin + `/app/${spaceId}/settings`);
    const panel = page.getByRole("region", { name: "태그 관리", exact: true });
    const rows = panel.locator("#tag-management-list li");
    await panel.getByText("연결 업무 1개", { exact: true }).waitFor();
    await panel.getByRole("button", { name: "태그 추가", exact: true }).tap();
    const dialog = page.locator("#tag-management-dialog");
    const name = dialog.getByLabel("태그 이름");
    const save = dialog.getByRole("button", { name: "저장", exact: true });
    await name.fill("#분기[점검]");
    await save.tap();
    await dialog.getByText(/이미 있는 태그입니다/).waitFor();
    await name.fill("#신규 업무 태그");
    await save.tap();
    await panel.getByText("신규 업무 태그", { exact: true }).waitFor();

    await panel.getByRole("button", { name: "신규 업무 태그 이름 변경", exact: true }).tap();
    await name.fill("장기 일정");
    changeFromDesktop("갱신된 기록");
    await save.tap();
    await dialog.getByText(/다른 기기에서 태그가 바뀌었습니다/).waitFor();
    await dialog.getByRole("button", { name: "최신 태그 불러오기" }).tap();
    await dialog.getByText(/최신 태그를 불러왔습니다/).waitFor();
    assert.equal(await name.inputValue(), "장기 일정");
    await save.tap();
    await panel.getByText("장기 일정", { exact: true }).waitFor();
    await panel.getByRole("button", { name: "장기 일정 위로", exact: true }).tap();
    await rows.first().getByText("장기 일정", { exact: true }).waitFor();
    await panel.getByRole("button", { name: "분기[점검] 삭제", exact: true }).tap();
    await dialog.getByText(/연결된 업무 1개/).waitFor();
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), width);
    }
    await dialog.getByRole("button", { name: "태그 삭제", exact: true }).tap();
    await panel.getByText("태그를 삭제했습니다.", { exact: true }).waitFor();
    assert.deepEqual(await rows.locator("strong").allTextContents(), ["장기 일정"]);
    await page.goto(origin + `/app/${spaceId}/week?date=${fixtureDate}`);
    await page.locator("#journal-tag-filter summary").tap();
    assert.equal(await page.getByRole("checkbox", { name: "분기[점검]", exact: true }).count(), 0);
    await page.getByRole("checkbox", { name: "태그 없음", exact: true }).check();
    const table = page.getByRole("table", { name: "업무와 요일별 주간 기록" });
    await table.getByRole("rowheader", { name: "운영", exact: true }).waitFor();
  },
);

test(
  "Chromium changes shared work order using touch, keyboard and drag",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const { origin, changeFromDesktop } = await fixture(t, {
      weeklyLayout: true,
      categoryOrderEnabled: true,
      additionalBoardRecords: lifecycleRecords.filter(({ value }) =>
        ["category-a", "category-b"].includes(value.category_id),
      ),
    });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");
    await page.goto(origin + `/app/${spaceId}/week?date=${fixtureDate}`);
    await page.setViewportSize({ width: 320, height: 844 });
    const shortcut = page
      .locator(".journal-header")
      .getByRole("link", { name: "워크스페이스 설정", exact: true });
    await shortcut.waitFor();
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 320);
    await shortcut.tap();
    await page.waitForURL(`**/app/${spaceId}/settings`);
    const panel = page.getByRole("region", { name: "업무 순서", exact: true });
    const rows = panel.locator("li");
    await panel.getByRole("button", { name: "운영 위로", exact: true }).tap();
    await rows.first().getByText("운영", { exact: true }).waitFor();
    await panel.getByRole("button", { name: "운영 순서 이동", exact: true }).press("ArrowDown");
    await rows.first().getByText("프로젝트", { exact: true }).waitFor();

    changeFromDesktop("다른 기기의 새 기록");
    await panel.getByRole("button", { name: "프로젝트 아래로", exact: true }).tap();
    await panel.getByText(/다른 기기에서 업무가 바뀌었습니다/).waitFor();
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), width);
    }

    const grip = panel.getByRole("button", { name: "프로젝트 순서 이동", exact: true });
    const target = rows.filter({ hasText: "운영" });
    await target.scrollIntoViewIfNeeded();
    await grip.scrollIntoViewIfNeeded();
    const [from, to] = await Promise.all([grip.boundingBox(), target.boundingBox()]);
    assert.ok(from && to);
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height * 0.8, { steps: 12 });
    await page.mouse.up();
    await rows.first().getByText("운영", { exact: true }).waitFor();
    await panel.getByText("업무 순서를 저장했습니다.", { exact: true }).waitFor();

    await page.goto(origin + `/app/${spaceId}/week?date=${fixtureDate}`);
    const headers = page.getByRole("table", { name: "업무와 요일별 주간 기록" }).getByRole("rowheader");
    await headers.first().getByText("운영", { exact: true }).waitFor();
    assert.ok((await headers.allTextContents()).join(" ").indexOf("프로젝트") > 0);
    await headers.getByRole("button", { name: "운영 순서 이동", exact: true }).press("ArrowDown");
    await headers.first().getByText("프로젝트", { exact: true }).waitFor();

    await page.setViewportSize({ width: 390, height: 844 });
    const workList = page.locator(".week-work-list");
    const mobileGrip = workList.getByRole("button", { name: "운영 순서 이동", exact: true });
    changeFromDesktop("보드에서도 충돌을 방지합니다");
    await mobileGrip.press("ArrowUp");
    await page.getByText(/다른 기기에서 업무가 바뀌었습니다/).waitFor();
    await mobileGrip.press("ArrowUp");
    await workList
      .locator("[data-board-category-order]")
      .first()
      .getByRole("heading", { name: "운영" })
      .waitFor();
  },
);

test(
  "Chromium closes and restarts work and confirms deletion of an empty task",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const { origin, changeFromDesktop } = await fixture(t, {
      weeklyLayout: true,
      categoryLifecycleEnabled: true,
    });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");
    await page.goto(`${origin}/app/${spaceId}/week?date=${fixtureDate}`);
    await page.locator(".journal-header").getByRole("link", { name: "워크스페이스 설정", exact: true }).tap();
    const panel = page.getByRole("region", { name: "업무 관리", exact: true });
    await panel.scrollIntoViewIfNeeded();
    const dialog = panel.getByRole("dialog");
    const project = panel.getByText("프로젝트", { exact: true }).locator("xpath=ancestor::li");
    await project.getByText("진행 중", { exact: true }).waitFor();
    assert.equal(await project.getByRole("button", { name: /빈 업무 삭제/ }).count(), 0);

    const projection = await page.request.get(
      `${origin}/api/spaces/${spaceId}/records?view=settings&manifest=${manifest}`,
    );
    const snapshot = (await projection.json()).records;
    assert.deepEqual(snapshot.find(({ key }) => key === itemKey).value, { categoryIds: ["category-a"] });

    const archive = panel.getByRole("button", { name: "프로젝트 업무 종료", exact: true });
    await archive.tap();
    changeFromDesktop("종료 전의 다른 기기 수정");
    await dialog.getByRole("button", { name: "업무 종료", exact: true }).tap();
    await panel.getByText(/다른 기기에서 업무가 바뀌었습니다/).waitFor();
    await archive.tap();
    await dialog.getByRole("button", { name: "업무 종료", exact: true }).tap();
    await project.getByText("종료", { exact: true }).waitFor();

    await panel.getByRole("button", { name: "프로젝트 업무 재시작", exact: true }).tap();
    await dialog.getByRole("button", { name: "업무 재시작", exact: true }).tap();
    await project.getByText("진행 중", { exact: true }).waitFor();

    const remove = panel.getByRole("button", { name: "검증용 빈 업무 빈 업무 삭제", exact: true });
    await remove.tap();
    await dialog.getByText(/삭제한 업무는 복구할 수 없습니다/).waitFor();
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), width);
    }
    await dialog.getByRole("button", { name: "닫기", exact: true }).tap();
    await remove.tap();
    await dialog.getByRole("button", { name: "빈 업무 삭제", exact: true }).tap();
    await panel.getByText("빈 업무를 삭제했습니다.", { exact: true }).waitFor();
    await remove.waitFor({ state: "detached" });
    await page.goto(`${origin}/app/${spaceId}/week?date=${fixtureDate}`);
    await page.getByText("종료 전의 다른 기기 수정", { exact: true }).waitFor();
  },
);

test(
  "Chromium carries active work into empty weeks and keeps historical records visible",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const emptyWeek = "2025-10-13";
    const historicalDate = "2025-10-21";
    const additionalBoardRecords = [
      {
        table: "category_period",
        key: "91".repeat(32),
        value: { category_id: "category-a", start_date: "2025-09-01", end_date: null },
      },
      {
        table: "category_period",
        key: "92".repeat(32),
        value: { category_id: "category-b", start_date: "2025-09-01", end_date: "2025-10-08" },
      },
      {
        table: "entry_item",
        key: "93".repeat(32),
        value: {
          ...entryFixture,
          id: "historical-period-record",
          date: historicalDate,
          category_id: "category-b",
          text: "기간 밖 보존 기록",
        },
      },
      {
        table: "category_tag",
        key: hash(["category_tag", ["category-a", "tag-b"]]),
        value: { category_id: "category-a", tag_id: "tag-b" },
      },
    ];
    const { origin } = await fixture(t, { weeklyLayout: true, additionalBoardRecords });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 844 }, hasTouch: true });
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");

    const workUrl = (view, date) => `${origin}/app/${spaceId}/${view}?date=${date}`;
    const table = page.getByRole("table", { name: "업무와 요일별 주간 기록" });
    await page.goto(workUrl("week", emptyWeek));
    await table.getByRole("rowheader", { name: "프로젝트", exact: true }).waitFor();
    assert.equal(await table.getByRole("rowheader", { name: /운영/ }).count(), 0);
    const nextDay = "2025-10-14";
    await page.getByRole("button", { name: `프로젝트 ${nextDay} 기록 추가`, exact: true }).tap();
    const editor = page.getByRole("dialog", { name: "기록 추가", exact: true });
    assert.equal(await editor.getByLabel("업무", { exact: true }).inputValue(), "category-a");
    await editor.getByText(nextDay, { exact: true }).waitFor();
    await editor.getByRole("button", { name: "닫기", exact: true }).tap();

    await page.goto(workUrl("week", "2025-10-06"));
    await table.getByRole("rowheader", { name: "운영 종료", exact: true }).waitFor();
    await page.goto(workUrl("week", historicalDate));
    await table.getByRole("rowheader", { name: "운영 기간 밖 기록", exact: true }).waitFor();
    await table.getByText("기간 밖 보존 기록", { exact: true }).waitFor();
    assert.equal(await table.getByRole("button", { name: /운영 .* 기록 추가/ }).count(), 0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(workUrl("day", emptyWeek));
    const workHeading = page.getByRole("heading", { name: "프로젝트", exact: true });
    await workHeading.waitFor();
    const recordedOnly = page.getByRole("button", { name: "기록 있는 업무만", exact: true });
    await recordedOnly.tap();
    await workHeading.waitFor({ state: "detached" });
    await page.reload();
    await page.locator('#journal-recorded-only[aria-pressed="true"]').waitFor();
    assert.equal(await workHeading.count(), 0);
    await recordedOnly.tap();
    await workHeading.waitFor();
    await page.locator("#journal-tag-filter summary").tap();
    const untagged = page.getByRole("checkbox", { name: "태그 없음", exact: true });
    await untagged.check();
    await workHeading.waitFor({ state: "detached" });
    await untagged.uncheck();
    await page.locator("#journal-tag-filter summary").tap();

    await page.setViewportSize({ width: 320, height: 844 });
    const compactAdd = page.getByRole("button", { name: `프로젝트 ${emptyWeek} 기록 추가`, exact: true });
    await compactAdd.tap();
    assert.equal(await editor.getByLabel("업무", { exact: true }).inputValue(), "category-a");
    await editor.locator("#quick-entry-text").fill("이월된 업무에 처음 작성한 기록");
    await editor.getByRole("button", { name: "저장", exact: true }).tap();
    await page.getByRole("heading", { name: "기록 상세", exact: true }).waitFor();
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 320);
  },
);

test(
  "Chromium organizes a parent block, moves it across work cells and confirms deletion",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const secondKey = "84".repeat(32);
    const childKey = "85".repeat(32);
    const additionalBoardRecords = [
      {
        table: "entry_item",
        key: secondKey,
        value: {
          ...entryFixture,
          id: "structure-parent",
          seq: 2,
          text: "구조 편집 https://example.invalid/guide",
        },
      },
      {
        table: "entry_item",
        key: childKey,
        value: { ...entryFixture, id: "structure-child", seq: 3, depth: 1, text: "같이 움직이는 세부 항목" },
      },
    ];
    const { origin, changeFromDesktop } = await fixture(t, {
      weeklyLayout: true,
      entryStructureEnabled: true,
      additionalBoardRecords,
    });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");
    await page.goto(`${origin}/app/${spaceId}/day?date=${fixtureDate}&record=${secondKey}`);
    const preview = page.locator("#record-preview");
    const link = preview.getByRole("link", { name: "https://example.invalid/guide", exact: true });
    await link.waitFor();
    assert.equal(await link.getAttribute("href"), "https://example.invalid/guide");
    assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
    await preview.locator(".record-more > summary").tap();
    await preview.getByRole("button", { name: "기록 정리", exact: true }).tap();
    const modal = page.getByRole("dialog", { name: "기록 정리", exact: true });
    const rows = modal.locator("[data-structure-row]");
    const selected = rows.filter({ hasText: "구조 편집" });
    await modal.getByRole("button", { name: "들여쓰기", exact: true }).tap();
    await modal.locator(`[data-structure-row="${secondKey}"][data-depth="1"]`).waitFor();
    await modal.getByRole("button", { name: "내어쓰기", exact: true }).tap();
    await modal.locator(`[data-structure-row="${secondKey}"][data-depth="0"]`).waitFor();
    const grip = selected.getByRole("button", { name: /순서 이동/ });
    await grip.press("ArrowUp");
    await rows
      .first()
      .getByText(/구조 편집/)
      .waitFor();
    await rows.nth(1).getByText("같이 움직이는 세부 항목", { exact: true }).waitFor();

    await rows.last().scrollIntoViewIfNeeded();
    await grip.scrollIntoViewIfNeeded();
    const [from, to] = await Promise.all([grip.boundingBox(), rows.last().boundingBox()]);
    assert.ok(from && to);
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height * 0.85, { steps: 10 });
    await page.mouse.up();
    await rows.last().getByText("같이 움직이는 세부 항목", { exact: true }).waitFor();

    changeFromDesktop("다른 기기의 기록 수정");
    await modal.getByRole("button", { name: "위로", exact: true }).tap();
    await modal.getByText(/다른 기기에서 기록이 바뀌었습니다/).waitFor();
    await modal.getByRole("button", { name: "최신 기록 불러오기", exact: true }).tap();
    await modal.getByText("최신 기록을 불러왔습니다.", { exact: true }).waitFor();

    await page.setViewportSize({ width: 320, height: 844 });
    await modal.getByRole("button", { name: "다른 칸으로 옮기기", exact: true }).tap();
    await modal.getByLabel("대상 업무", { exact: true }).selectOption(categoryBKey);
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 320);
    await modal.getByRole("button", { name: "옮기기", exact: true }).tap();
    await preview.getByText(`운영 · ${fixtureDate}`, { exact: true }).waitFor();

    await preview.locator(".record-more > summary").tap();
    await preview.getByRole("button", { name: "기록 정리", exact: true }).tap();
    await modal.getByRole("button", { name: "삭제", exact: true }).tap();
    await modal.getByText(/본 항목과 세부 항목 1개를 삭제합니다/).waitFor();
    await modal.getByRole("button", { name: "취소", exact: true }).tap();
    await rows
      .first()
      .getByText(/구조 편집/)
      .waitFor();
    await modal.getByRole("button", { name: "삭제", exact: true }).tap();
    await modal.getByRole("button", { name: "기록 삭제", exact: true }).tap();
    await modal.getByText("선택한 기록을 삭제했습니다.", { exact: true }).waitFor();
    await modal.getByRole("button", { name: "닫기", exact: true }).tap();
    assert.equal(
      await page.locator(`[data-record-key="${secondKey}"], [data-record-key="${childKey}"]`).count(),
      0,
    );
  },
);

test(
  "Chromium drags a record block across board cells and confirms selected completion and reopening",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const parent = "86".repeat(32);
    const child = "87".repeat(32);
    const separate = "88".repeat(32);
    const periods = lifecycleRecords.filter(({ value }) =>
      ["category-a", "category-b"].includes(value.category_id),
    );
    const additionalBoardRecords = [
      ...periods,
      ...[
        [parent, 2, 0, "드래그할 본 항목", null],
        [child, 3, 1, "같이 처리할 세부 항목", null],
        [separate, 4, 1, "따로 완료한 세부 항목", "2026-01-01T10:00:00.000Z"],
      ].map(([key, pos, depth, text, doneAt]) => ({
        table: "entry_item",
        key,
        value: {
          ...entryFixture,
          id: text,
          seq: pos,
          depth,
          text,
          flagged: doneAt ? 0 : 1,
          flag_done_at: doneAt,
        },
      })),
    ];
    const { origin, changeFromDesktop } = await fixture(t, {
      weeklyLayout: true,
      entryStructureEnabled: true,
      entryBoardToolsEnabled: true,
      additionalBoardRecords,
    });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, hasTouch: true });
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");
    await page.goto(`${origin}/app/${spaceId}/week?date=${fixtureDate}`);

    const cell = (key, day) => page.locator(`[data-board-category="${key}"][data-board-date="${day}"]`);
    const grip = page.locator(`[data-record-key="${parent}"]`);
    await page.setViewportSize({ width: 768, height: 900 });
    await page.locator('#journal[data-layout]:not([data-layout="wide"])').waitFor();
    await grip.scrollIntoViewIfNeeded();
    const scroller = page.locator(".board-grid-scroll");
    const scrollBefore = await scroller.evaluate((element) => element.scrollLeft);
    const scrollBounds = await scroller.boundingBox();
    const initialGrip = await grip.boundingBox();
    const y = initialGrip.y + initialGrip.height / 2;
    await page.mouse.move(initialGrip.x + initialGrip.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(scrollBounds.x + scrollBounds.width - 8, y, { steps: 5 });
    await page.waitForFunction(
      (previous) => document.querySelector(".board-grid-scroll").scrollLeft > previous,
      scrollBefore,
    );
    await page.keyboard.press("Escape");
    await page.mouse.up();
    assert.equal(await cell(categoryKey, fixtureDate).locator(`[data-record-key="${parent}"]`).count(), 1);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator('#journal[data-layout="wide"]').waitFor();
    const destination = cell(categoryBKey, fixtureDate);
    await grip.scrollIntoViewIfNeeded();
    await destination.scrollIntoViewIfNeeded();
    const [from, to] = await Promise.all([grip.boundingBox(), destination.boundingBox()]);
    assert.ok(from && to);
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    assert.equal(await destination.getAttribute("data-board-drop"), "true");
    await page.mouse.up();
    const movedRecord = (key) => destination.locator(`[data-record-key="${key}"]`);
    await movedRecord(parent).waitFor();
    await movedRecord(child).waitFor();
    await movedRecord(separate).waitFor();
    assert.equal(await cell(categoryKey, fixtureDate).locator(`[data-record-key="${parent}"]`).count(), 0);

    await page.setViewportSize({ width: 320, height: 844 });
    await movedRecord(parent).tap();
    const preview = page.locator("#record-preview");
    await preview.locator(".record-more > summary").tap();
    await preview.getByRole("button", { name: "일괄 상태 변경", exact: true }).tap();
    const dialog = page.getByRole("dialog", { name: "일괄 상태 변경" });
    const confirmation = dialog.locator("#entry-bulk-confirm");
    const action = (name) => dialog.locator(`[data-bulk-action="${name}"]`);
    const state = (key) => dialog.locator(`label:has(input[value="${key}"]) small`);
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 320);
    await dialog.getByRole("checkbox", { name: "이 칸 전체 선택" }).check();
    await action("complete").tap();
    await confirmation.getByText("본 항목 1개와 세부 항목 1개를 완료합니다.").waitFor();

    changeFromDesktop("다른 기기에서 바뀐 내용");
    await confirmation.getByRole("button", { name: "선택 완료", exact: true }).tap();
    await dialog.getByText(/다른 기기에서 기록이 바뀌었습니다/).waitFor();
    await dialog.getByRole("button", { name: "최신 기록 불러오기" }).tap();
    await dialog.getByText(/대상을 다시 확인해 주세요/).waitFor();
    await action("complete").tap();
    await confirmation.getByRole("button", { name: "선택 완료", exact: true }).tap();
    await dialog.getByText("2개 기록을 완료했습니다.").waitFor();

    await dialog.locator(`input[value="${parent}"]`).check();
    await action("reopen").tap();
    await confirmation.getByText("본 항목 1개와 세부 항목 1개를 완료 취소합니다.").waitFor();
    await confirmation.getByRole("button", { name: "선택 완료 취소", exact: true }).tap();
    await dialog.getByText("2개 기록을 완료 취소했습니다.").waitFor();
    assert.equal(await state(parent).textContent(), "미완료");
    assert.equal(await state(child).textContent(), "미완료");
    assert.equal(await state(separate).textContent(), "완료");
    await dialog.getByRole("button", { name: "닫기", exact: true }).tap();

    await page.goto(`${origin}/app/${spaceId}/day?date=${fixtureDate}`);
    const original = cell(categoryKey, fixtureDate);
    await original.scrollIntoViewIfNeeded();
    // 휴대폰은 손잡이를 [기록 옮기기]를 켰을 때만 보인다
    await page.locator(`[data-record-key="${parent}"]`).waitFor();
    const hiddenGrip = page.locator(`[data-board-row="${parent}"] [data-board-grip]`);
    assert.equal(await hiddenGrip.count(), 1);
    assert.equal(await hiddenGrip.isVisible(), false);
    const moveMode = page.getByRole("button", { name: "기록 옮기기", exact: true });
    await moveMode.tap();
    assert.equal(await moveMode.getAttribute("aria-pressed"), "true");
    await hiddenGrip.scrollIntoViewIfNeeded();
    const [touchStart, touchTarget] = await Promise.all([hiddenGrip.boundingBox(), original.boundingBox()]);
    assert.ok(touchStart && touchTarget);
    const cdp = await page.context().newCDPSession(page);
    const dispatch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    await dispatch("touchStart", [
      { x: touchStart.x + touchStart.width / 2, y: touchStart.y + touchStart.height / 2 },
    ]);
    await dispatch("touchMove", [{ x: touchTarget.x + touchTarget.width / 2, y: touchTarget.y + 15 }]);
    assert.equal(await original.getAttribute("data-board-drop"), "true");
    await dispatch("touchEnd", []);
    await original.locator(`[data-record-key="${parent}"]`).waitFor();
    await original.locator(`[data-record-key="${child}"]`).waitFor();
  },
);

test(
  "Chromium manages Kanban sections and cards with touch filters, cross-lane drag, history and bulk state",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const { origin, changeFromDesktop } = await fixture(t, {
      weeklyLayout: true,
      kanbanManagementEnabled: true,
    });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 320, height: 880 }, hasTouch: true });
    page.setDefaultTimeout(7000);
    page.on("pageerror", (error) => t.diagnostic(String(error)));
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");
    await page.goto(`${origin}/app/${spaceId}/kanban?date=${fixtureDate}`);

    await page.getByRole("button", { name: "섹션 관리", exact: true }).tap();
    const sections = page.getByRole("dialog", { name: "섹션 관리" });
    await sections.getByRole("button", { name: "섹션 추가", exact: true }).tap();
    await sections.getByLabel("섹션 이름").fill("리뷰");
    await sections.getByLabel("색상").selectOption("teal");
    await sections.getByLabel("아이콘").selectOption("eyes");
    await sections.getByRole("button", { name: "저장", exact: true }).tap();
    await sections.getByRole("button", { name: "리뷰", exact: true }).waitFor();
    await sections.getByRole("button", { name: "위로", exact: true }).tap();
    await sections.getByRole("button", { name: "리뷰", exact: true }).waitFor();
    const sectionRows = sections.locator("[data-structure-pick]");
    await sectionRows.nth(1).getByText("리뷰", { exact: true }).waitFor();
    await sections.getByRole("button", { name: "편집", exact: true }).tap();
    await sections.getByLabel("섹션 이름").fill("새 검토");
    await sections.getByLabel("아이콘").selectOption("bell");
    changeFromDesktop("다른 장치에서 수정");
    await sections.getByRole("button", { name: "저장", exact: true }).tap();
    await sections.getByText(/갱신된 내용을 확인/).waitFor();
    assert.equal(await sections.getByLabel("섹션 이름").inputValue(), "새 검토");
    await sections.getByRole("button", { name: "저장", exact: true }).tap();
    const editedSection = sections.getByRole("button", { name: "새 검토", exact: true });
    await editedSection.locator('[data-icon="bell"]').waitFor();
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 320);
    await sections.getByRole("button", { name: "닫기", exact: true }).tap();

    const tabs = page.getByRole("group", { name: "표시할 칸반 섹션" });
    const reviewTab = tabs.getByRole("button", { name: /^새 검토 / });
    const doneTab = tabs.getByRole("button", { name: /^DONE / });
    await reviewTab.tap();
    const review = page
      .locator(".kanban-lane")
      .filter({ has: page.getByRole("heading", { name: "새 검토", exact: true }) });
    await review.getByRole("button", { name: "새 검토 섹션 순서 이동" }).press("ArrowRight");
    await page.getByText("섹션 순서를 저장했습니다.", { exact: true }).waitFor();
    await tabs
      .getByRole("button")
      .nth(2)
      .getByText(/^새 검토 /)
      .waitFor();
    const todo = page.locator('[data-kanban-lane="todo"]');
    const done = page.locator('[data-kanban-lane="done"]');
    const add = page.getByRole("dialog", { name: "카드 추가", exact: true });
    const card = (lane, name) => lane.getByRole("button", { name, exact: true });
    const addCard = async (text, date, category) => {
      await review.getByRole("button", { name: "새 검토 카드 추가" }).tap();
      await add.getByLabel("날짜").fill(date);
      await add.getByLabel("업무").selectOption(category);
      await add.getByLabel("본문").fill(text);
      await add.getByRole("button", { name: "카드 저장" }).tap();
      await card(review, text).waitFor();
    };
    await addCard("칸반 확인 A", fixtureDate, "category-a");
    await addCard("칸반 확인 B", otherFixtureDate, "category-b");
    // U1: 칸반 필터·정렬은 접힌 버튼 — 펼친 뒤 고른다
    await page.locator("#kanban-filters summary").tap();
    const filter = page.getByRole("combobox", { name: "업무", exact: true });
    await filter.selectOption("category-a");
    await card(review, "칸반 확인 A").waitFor();
    assert.equal(await card(review, "칸반 확인 B").count(), 0);
    await filter.selectOption("");
    await page.getByRole("combobox", { name: "정렬" }).selectOption("old");
    await review
      .locator("[data-kanban-card]")
      .first()
      .getByRole("button", {
        name: fixtureDate < otherFixtureDate ? "칸반 확인 A" : "칸반 확인 B",
        exact: true,
      })
      .waitFor();

    const grip = review.getByRole("button", { name: "순서 이동 · 칸반 확인 A" });
    await grip.scrollIntoViewIfNeeded();
    await doneTab.scrollIntoViewIfNeeded();
    const [from, to] = await Promise.all([grip.boundingBox(), doneTab.boundingBox()]);
    assert.ok(from && to);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    await touch("touchStart", [{ x: from.x + from.width / 2, y: from.y + from.height / 2 }]);
    await touch("touchMove", [{ x: to.x + to.width / 2, y: to.y + to.height / 2 }]);
    assert.equal(await doneTab.getAttribute("data-kanban-drop"), "true");
    await touch("touchEnd", []);
    await cdp.detach();
    await page.getByText("카드를 이동했습니다.", { exact: true }).waitFor();
    await done.locator("[data-record-key]").filter({ hasText: "칸반 확인 A" }).tap();
    const preview = page.locator("#record-preview");
    await page.getByRole("heading", { name: "기록 상세", exact: true }).waitFor();
    await preview.getByText("상태 변경 이력", { exact: true }).tap();
    await preview.getByText("새 검토 → DONE", { exact: true }).waitFor();
    await page.locator("#record-close").tap();

    await page.getByRole("button", { name: "일괄 상태 변경", exact: true }).tap();
    const bulk = page.getByRole("dialog", { name: "일괄 상태 변경" });
    const applyBulk = async (action, count) => {
      await bulk.locator(`[data-bulk-action="${action}"]`).tap();
      await bulk.getByText(new RegExp(`본 항목 ${count}개와 세부 항목 0개를`)).waitFor();
      await bulk.locator("#entry-bulk-confirm button[type=submit]").tap();
      await bulk
        .getByText(`${count}개 기록을 ${action === "complete" ? "완료" : "완료 취소"}했습니다.`)
        .waitFor();
    };
    await bulk.getByRole("checkbox", { name: /칸반 확인 A/ }).check();
    await applyBulk("reopen", 1);
    await bulk.getByRole("checkbox", { name: /칸반 확인 A/ }).check();
    await bulk.getByRole("checkbox", { name: /칸반 확인 B/ }).check();
    await applyBulk("complete", 2);
    await bulk.getByRole("button", { name: "닫기", exact: true }).tap();

    await reviewTab.tap();
    await addCard("삭제 후 남을 카드", otherFixtureDate, "category-b");
    await page.getByRole("button", { name: "섹션 관리", exact: true }).tap();
    await sections.getByRole("button", { name: "새 검토", exact: true }).tap();
    await sections.getByRole("button", { name: "섹션 삭제", exact: true }).tap();
    await sections.getByText(/미완료 카드 1개가 TODO로 이동/).waitFor();
    await sections.getByRole("button", { name: "섹션 삭제 확인" }).tap();
    await editedSection.waitFor({ state: "detached" });
    await sections.getByRole("button", { name: "닫기", exact: true }).tap();
    await tabs.getByRole("button", { name: /^TODO / }).tap();
    await card(todo, "삭제 후 남을 카드").waitFor();
  },
);

test("calendar writes scope dated revisions and replay, preserve tombstones and protect existing holidays", async (t) => {
  const date = "2026-12-22";
  const holiday = "2026-12-23";
  const holidayKey = hash(["day_mark", [holiday]]);
  const { request } = await fixture(t, {
    calendarPolicy: { krEnabled: true, off: [], company: [], privateMemo: "hidden-fixture-value" },
    additionalBoardRecords: [
      {
        table: "day_mark",
        key: holidayKey,
        value: { date: holiday, kind: "holiday", label: "기존 휴일", updated_at: "2026-01-02T00:00:00.000Z" },
      },
    ],
  });
  async function signIn(address) {
    const issued = await request("/api/auth/code", { payload: { email: address, agreed: true, version } });
    const verified = await request("/api/auth/verify", { payload: { code }, cookies: cookies(issued) });
    assert.equal(verified.status, 200);
    return cookies(verified);
  }
  const owner = await signIn(email);
  const outsider = await signIn(secondEmail);
  const route = `/api/spaces/${spaceId}/day-mark`;
  const send = (payload, auth = owner) => request(route, { payload, cookies: auth });
  const create = {
    date,
    kind: "leave",
    label: null,
    edit: null,
    editedAt: new Date().toISOString(),
    opId: randomUUID(),
  };
  assert.equal((await send(create, "")).status, 401);
  assert.equal((await send(create, outsider)).status, 404);
  for (const input of [{ kind: "holiday" }, { date: "2026-02-30" }, { kind: "other", label: "a".repeat(41) }])
    assert.equal((await send({ ...create, ...input })).status, 400);
  const snapshot = await (
    await request(`/api/spaces/${spaceId}/records?manifest=${manifest}&view=board`, { cookies: owner })
  ).json();
  assert.doesNotMatch(JSON.stringify(snapshot), /hidden-fixture-value/);
  assert.equal(snapshot.records.find(({ key }) => key === holidayKey).edit, undefined);
  assert.equal((await send({ ...create, date: holiday, opId: randomUUID() })).status, 409);
  assert.equal((await send(create)).status, 200);
  assert.equal((await send(create)).status, 200);

  const key = hash(["day_mark", [date]]);
  const viewRow = async (view) => {
    const page = await (
      await request(`/api/spaces/${spaceId}/changes?after=0&view=${view}`, { cookies: owner })
    ).json();
    return page.records.find((row) => row.key === key);
  };
  const base = await viewRow("board");
  assert.deepEqual(base.value, { date, kind: "leave", label: null });
  assert.equal((await viewRow("summary")).edit, undefined);
  assert.equal((await send({ ...create, edit: base.edit, date: holiday, opId: randomUUID() })).status, 400);
  const edit = { ...create, edit: base.edit, kind: "other", label: "  교육  ", opId: randomUUID() };
  assert.equal((await send(edit)).status, 200);
  const conflict = await send({ ...edit, opId: randomUUID() });
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).error, "DAY_MARK_CONFLICT");
  assert.deepEqual((await viewRow("export")).value, { date, kind: "other", label: "교육" });
  const remove = { ...create, edit: (await viewRow("board")).edit, kind: null, opId: randomUUID() };
  assert.equal((await send(remove)).status, 200);
  const tombstone = await viewRow("board");
  assert.equal(tombstone.value, null);
  assert.ok(tombstone.edit);
  assert.equal(
    (await send({ ...create, edit: tombstone.edit, kind: "half_pm", opId: randomUUID() })).status,
    200,
  );
  assert.equal((await viewRow("board")).value.kind, "half_pm");
});

test(
  "Chromium shows calendar sources and syncs leave through mobile editing, summary and exports",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const { origin, dayMarkFromDesktop, loseNextDayMarkReply } = await fixture(t, {
      weeklyLayout: true,
      calendarPolicy: {
        krEnabled: true,
        off: ["2027-01-01"],
        company: [{ date: "12-24", name: "창립기념일" }],
      },
      additionalBoardRecords: [
        {
          table: "day_mark",
          key: hash(["day_mark", ["2026-12-23"]]),
          value: {
            date: "2026-12-23",
            kind: "holiday",
            label: "등록 휴일",
            updated_at: "2026-01-02T00:00:00.000Z",
          },
        },
      ],
    });
    dayMarkFromDesktop("2026-12-26", "other", "대체휴무");
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, hasTouch: true });
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");

    const goto = (view, date) => page.goto(`${origin}/app/${spaceId}/${view}?date=${date}`);
    const badge = page.locator("#journal-day-mark");
    const dateButton = (date) => page.locator(`[data-week-date="${date}"]`);
    const editor = page.getByRole("dialog", { name: "휴가 설정", exact: true });
    const openEditor = () => page.getByRole("button", { name: "휴가 설정", exact: true }).tap();
    const kind = editor.getByLabel("날짜 표시");
    const save = () => editor.getByRole("button", { name: "저장", exact: true }).tap();

    await goto("week", "2027-01-01");
    await dateButton("2027-01-01").waitFor();
    assert.equal(await dateButton("2027-01-01").locator(".day-mark-label").count(), 0);
    await goto("week", "2026-12-25");
    await page.getByRole("table", { name: "업무와 요일별 주간 기록" }).waitFor();
    await dateButton("2026-12-24").getByText("창립기념일", { exact: true }).waitFor();
    await badge.getByText("성탄절 · 대한민국 공휴일", { exact: true }).waitFor();
    await dateButton("2026-12-23").tap();
    await badge.getByText("등록 휴일 · 등록된 공휴일", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "휴가 설정", exact: true }).count(), 0);
    await dateButton("2026-12-25").tap();
    await openEditor();
    await kind.selectOption("half_pm");
    await save();
    await dateButton("2026-12-25").getByText("오후 반차", { exact: true }).waitFor();
    await openEditor();
    await kind.selectOption("");
    await editor.getByText("성탄절 · 대한민국 공휴일 표시가 적용됩니다.", { exact: true }).waitFor();
    await save();
    await dateButton("2026-12-25").getByText("성탄절", { exact: true }).waitFor();

    await page.setViewportSize({ width: 320, height: 844 });
    await goto("day", "2026-12-22");
    await openEditor();
    await kind.selectOption("leave");
    loseNextDayMarkReply();
    await save();
    await editor.getByRole("button", { name: "같은 요청 다시 시도", exact: true }).tap();
    await badge.getByText("연차", { exact: true }).waitFor();

    await openEditor();
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 320);
    await kind.selectOption("other");
    const reason = editor.getByLabel("기타 휴가 사유", { exact: true });
    await reason.fill("교육");
    dayMarkFromDesktop("2026-12-22", "half_am");
    await save();
    await editor.getByText(/다른 기기에서 이 날짜를 바꿨습니다/).waitFor();
    await editor.getByRole("button", { name: "최신 표시 불러오기", exact: true }).tap();
    await editor.getByText("현재 표시 오전 반차", { exact: true }).waitFor();
    assert.equal(await reason.inputValue(), "교육");
    await save();
    await badge.getByText("교육", { exact: true }).waitFor();

    await goto("summary", "2026-12-22");
    const summary = page.getByRole("article", { name: "주간 요약 본문" });
    await summary.getByText(/성탄절.*교육/).waitFor();
    await goto("export", "2026-12-22");
    const download = page.getByRole("button", { name: "다운로드", exact: true });
    const exportFile = async () => {
      const result = page.waitForEvent("download");
      await download.tap();
      return result;
    };
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(await (await exportFile()).path());
    const cells = (sheet) => JSON.stringify(sheet.getRows(1, sheet.rowCount).map((row) => row.values));
    assert.match(cells(workbook.getWorksheet("주간보고")), /12\/26 \(대체휴무\)/);
    assert.match(cells(workbook.getWorksheet("주간 요약")), /교육/);
    await page.getByRole("radio", { name: "Markdown (.md)" }).check();
    const markdown = await readFile(await (await exportFile()).path(), "utf8");
    assert.match(markdown, /### 주간 요약[\s\S]*교육/);
    assert.match(markdown, /창립기념일/);
  },
);

const searchDate = "2026-12-22";
const searchWeek = "2026-W52";
const unifiedEntryKey = "a5".repeat(32);
const unifiedCardKey = hash(["knowledge_card", ["search-guide"]]);
const olderCardKey = hash(["knowledge_card", ["search-older"]]);
const hiddenCardKey = hash(["knowledge_card", ["search-deleted"]]);
const unifiedNoteKey = hash(["cabi_note", ["search-note"]]);

function unifiedSearchRecords() {
  const card = {
    id: "search-guide",
    card_type: "guide",
    status: "reviewed",
    title: "재처리 절차",
    summary: "업무 리포트를 다시 만드는 절차",
    conditions: "운영 기준을 확인하세요.",
    body: "먼저 정산 입력을 정리합니다.",
    updated_at: searchDate + "T10:00:00.000Z",
    created_at: searchDate + "T01:00:00.000Z",
  };
  const content = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "정산 결정 사항" }] }],
  };
  return [
    {
      table: "entry_item",
      key: unifiedEntryKey,
      value: {
        ...entryFixture,
        id: "unified-search-entry",
        date: searchDate,
        text: "주간 정산 작업",
      },
    },
    {
      table: "week_note",
      key: hash(["week_note", [searchWeek]]),
      value: {
        week_id: searchWeek,
        doc: JSON.stringify({
          v: 1,
          boxes: [{ id: "matching-memo", kind: "text", x: 40, y: 30, content }],
          edges: [],
        }),
      },
    },
    {
      table: "note_entry_link",
      key: hash(["note_entry_link", [searchWeek, "matching-memo", "unified-search-entry"]]),
      value: { note_week_id: searchWeek, box_id: "matching-memo", entry_id: "unified-search-entry" },
    },
    {
      table: "day_memo",
      key: hash(["day_memo", [searchDate]]),
      value: { date: searchDate, text: "정산 당일 회고" },
    },
    {
      table: "cabi_note",
      key: unifiedNoteKey,
      value: {
        id: "search-note",
        category_id: "category-a",
        title: "업무 검토 문서",
        plain_text: "이전 단계 ".repeat(60) + "정산 문서의 본문",
        content: JSON.stringify({ ...content, attrs: { private: "search-private-metadata" } }),
        updated_at: searchDate + "T12:00:00.000Z",
      },
    },
    { table: "knowledge_card", key: unifiedCardKey, value: { ...card, internal: "search-private-metadata" } },
    {
      table: "knowledge_card_category",
      key: hash(["knowledge_card_category", ["search-guide", "category-a"]]),
      value: { card_id: "search-guide", category_id: "category-a" },
    },
    {
      table: "knowledge_card",
      key: olderCardKey,
      value: {
        ...card,
        id: "search-older",
        title: "지난 정산 카드",
        updated_at: "2026-01-05T00:00:00.000Z",
      },
    },
    {
      table: "knowledge_card",
      key: hiddenCardKey,
      value: {
        ...card,
        id: "search-deleted",
        title: "삭제된 정산 카드",
        deleted_at: searchDate + "T12:00:00.000Z",
      },
    },
  ];
}

test("unified search projection keeps document data and card selection within the authorized space", async (t) => {
  const { request } = await fixture(t, {
    weeklyLayout: true,
    additionalBoardRecords: unifiedSearchRecords(),
  });
  async function signIn(address) {
    const issued = await request("/api/auth/code", { payload: { email: address, agreed: true, version } });
    return cookies(await request("/api/auth/verify", { payload: { code }, cookies: cookies(issued) }));
  }
  const owner = await signIn(email);
  const outsider = await signIn(secondEmail);
  const root = `/api/spaces/${spaceId}`;
  const page = root + "/records?manifest=" + manifest;
  assert.equal((await request(`${page}&view=search`)).status, 401);
  assert.equal((await request(`${page}&view=search`, { cookies: outsider })).status, 404);
  assert.equal(
    (await request(`/app/${spaceId}/knowledge?card=${unifiedCardKey}`)).headers.get("location"),
    "/login",
  );
  const search = await (await request(`${page}&view=search`, { cookies: owner })).json();
  assert.doesNotMatch(
    JSON.stringify(search),
    /search-private-metadata|삭제된 정산 카드|"(?:deleted_at|imageId|dataRef|locator_json)"/,
  );
  assert.equal(
    search.records.find(({ key }) => key === unifiedCardKey).value.conditions,
    "운영 기준을 확인하세요.",
  );
  assert.ok(search.records.find(({ key }) => key === unifiedEntryKey).edit);
  assert.equal(
    search.records.find(({ key }) => key === unifiedNoteKey).value.text.endsWith("정산 문서의 본문"),
    true,
  );
  const next = await (
    await request(`${page}&view=search&table=${search.next[0]}&key=${search.next[1]}`, { cookies: owner })
  ).json();
  assert.doesNotMatch(JSON.stringify(next), /fixture-private|delete_locked|imageId|"note_asset"/);
  const knowledge = await (
    await request(`${page}&view=knowledge&card=${unifiedCardKey}`, { cookies: owner })
  ).json();
  assert.deepEqual(
    knowledge.records.filter(({ table }) => table === "knowledge_card").map(({ key }) => key),
    [unifiedCardKey],
  );
  assert.equal((await request(`${page}&view=knowledge&card=invalid`, { cookies: owner })).status, 400);
  const removed = await (
    await request(`${page}&view=knowledge&card=${hiddenCardKey}`, { cookies: owner })
  ).json();
  assert.equal(removed.records.find(({ key }) => key === hiddenCardKey).value, null);
  const navigation = await (await request(`${root}/header?navigation=search`, { cookies: owner })).json();
  const boardNavigation = await (
    await request(`${root}/header?view=board&navigation=search`, { cookies: owner })
  ).json();
  assert.match(navigation.searchScope, /^[a-f0-9]{64}$/);
  assert.equal(navigation.searchScope, boardNavigation.searchScope);
  const foreignScope = await request(`${root}/header?navigation=search`, { cookies: outsider });
  assert.equal(foreignScope.status, 404);
});

test(
  "Chromium filters unified hits, opens exact originals and restores private search state on narrow screens",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const { origin } = await fixture(t, {
      weeklyLayout: true,
      additionalBoardRecords: unifiedSearchRecords(),
    });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 320, height: 844 }, hasTouch: true });
    page.setDefaultTimeout(10000);
    page.on("pageerror", (error) => t.diagnostic(String(error)));
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");
    await page.goto(`${origin}/app/${spaceId}/search?date=${searchDate}`);

    const search = page.getByRole("searchbox", { name: "통합 검색" });
    const rows = page.locator(".search-result");
    const type = page.getByRole("combobox", { name: "결과 유형" });
    const period = page.getByRole("combobox", { name: "검색 기간" });
    const work = page.getByRole("combobox", { name: "업무", exact: true });
    const count = (n) => page.getByText(`검색 결과 ${n}건`, { exact: true }).waitFor();
    await search.fill("정산");
    await count(6);
    assert.deepEqual(
      [...new Set(await rows.evaluateAll((matches) => matches.map((row) => row.dataset.searchKind)))].sort(),
      ["knowledge", "memo", "note", "record"],
    );
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 320);
    assert.doesNotMatch(decodeURIComponent(page.url()), /정산/);
    await period.selectOption("week");
    await count(5);
    await type.selectOption("memo");
    await count(2);
    await work.selectOption("category-a");
    await count(1);
    await rows.getByRole("link", { name: "주간 메모" }).tap();
    const memo = page.locator(".note-card.search-origin");
    await memo.getByText("정산 결정 사항").waitFor();
    await page
      .getByRole("navigation", { name: "검색 결과 이동" })
      .getByRole("link", { name: "검색으로 돌아가기" })
      .tap();
    assert.equal(await search.inputValue(), "정산");
    await count(1);
    assert.equal(await type.inputValue(), "memo");
    assert.equal(await period.inputValue(), "week");
    assert.equal(await work.inputValue(), "category-a");

    await work.selectOption("");
    await rows.getByRole("link", { name: "데일리 메모" }).tap();
    await page.locator("#day-memo.search-origin").getByText("정산 당일 회고").waitFor();
    await page.goBack();
    await type.selectOption("");
    await count(5);
    const snippets = rows.filter({ has: page.getByRole("link", { name: "업무 검토 문서" }) });
    await snippets.locator(".search-context mark").getByText("정산", { exact: true }).waitFor();
    assert.ok((await snippets.locator(".search-context").textContent()).length < 140);
    const [cabinetPage] = await Promise.all([
      page.waitForEvent("popup"),
      rows.getByRole("link", { name: "업무 검토 문서" }).tap(),
    ]);
    await cabinetPage.setViewportSize({ width: 320, height: 844 });
    const material = cabinetPage.getByRole("dialog", { name: "자료 상세" });
    await material.getByRole("heading", { name: "업무 검토 문서" }).waitFor();
    const links = material.getByRole("navigation", { name: "검색 결과 이동" });
    await links.waitFor({ timeout: 3000 });
    assert.match(await links.locator(".trail-count").textContent(), /\d+ \/ 5/);
    const step = links.getByRole("link", { name: "다음 결과" });
    const next = await step.getAttribute("href");
    await step.tap();
    await cabinetPage.waitForURL((url) => url.pathname + url.search + url.hash === next);
    assert.equal(await search.inputValue(), "정산");
    await cabinetPage.close();

    await page.goto(`${origin}/app/${spaceId}/search?date=${searchDate}`);
    await type.selectOption("knowledge");
    await search.fill("정산 운영");
    await count(1);
    await rows.locator(".search-context mark").getByText("운영", { exact: true }).waitFor();
    await rows.locator(".search-context mark").getByText("정산", { exact: true }).waitFor();
    await rows.getByRole("link", { name: "재처리 절차" }).tap();
    await page.getByRole("heading", { name: "재처리 절차", exact: true }).waitFor();
    await page.getByText("업무 길잡이 · 검토함 · 프로젝트", { exact: true }).waitFor();
    await page.getByText("먼저 정산 입력을 정리합니다.", { exact: true }).waitFor();
    await page.goBack();
    await page.getByRole("button", { name: "검색 초기화", exact: true }).tap();
    assert.equal(await search.inputValue(), "");
    assert.equal(await type.inputValue(), "");
    assert.equal(await period.inputValue(), "all");
    await page.getByText("검색어를 입력해 주세요.", { exact: true }).waitFor();
  },
);

test(
  "Chromium downloads weekly memo Markdown and manages Cabi.NET links at phone width",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const { origin } = await fixture(t, { weeklyLayout: true, cabinetManagementEnabled: true });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 320, height: 750 }, hasTouch: true });
    page.setDefaultTimeout(10000);
    page.on("pageerror", (error) => t.diagnostic(String(error)));
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");

    await page.goto(`${origin}/app/${spaceId}/notes?date=2025-12-29`);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Markdown 다운로드" }).tap(),
    ]);
    assert.equal(download.suggestedFilename(), "2026-W01-notes.md");
    const markdown = await readFile(await download.path(), "utf8");
    assert.match(markdown, /^# 2026-W01 주간 메모/);
    assert.match(markdown, /주간 검토 메모/);
    assert.match(markdown, /검토 화면 캡처/);
    assert.match(markdown, /https:\/\/example.invalid\/notes/);
    assert.doesNotMatch(markdown, /\/note-image\/|fixture-private/);
    const [png] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "PNG 다운로드", exact: true }).tap(),
    ]);
    assert.match(png.suggestedFilename(), /\.png$/);
    const rendered = await readFile(await png.path());
    assert.equal(rendered.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.ok(rendered.readUInt32BE(16) > 0);
    const [imageMarkdown] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "이미지 포함 Markdown", exact: true }).tap(),
    ]);
    const memoArchive = await JSZip.loadAsync(await readFile(await imageMarkdown.path()));
    assert.equal(memoArchive.file(/\.png$/).length, 1);
    assert.match(await memoArchive.file(/\.md$/)[0].async("string"), /주간 검토 메모/);
    const capture = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 120;
      canvas.height = 2400;
      const context = canvas.getContext("2d");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await page.route("**/note-image/**", (route) =>
      route.fulfill({ contentType: "image/png", body: Buffer.from(capture, "base64") }),
    );
    await page.reload();
    const imageAction = page.getByRole("button", { name: "이미지 크게 보기", exact: true });
    await imageAction.click({ button: "right" });
    await page
      .getByRole("menu", { name: "메모 객체 작업" })
      .getByRole("menuitem", { name: "이미지 크게 보기" })
      .click();
    const viewer = page.getByRole("dialog", { name: "이미지 크게 보기" });
    const viewport = viewer.locator(".memo-image-viewport");
    const level = viewer.locator("output");
    await level.getByText(/\d+%/).waitFor();
    const fitted = await level.textContent();
    await viewer.getByRole("button", { name: "확대", exact: true }).tap();
    assert.notEqual(await level.textContent(), fitted);
    await viewport.press("1");
    assert.equal(await level.textContent(), "100%");
    const original = viewer.getByRole("img");
    const atTop = await original.evaluate((image) => image.style.transform);
    await viewport.press("ArrowDown");
    assert.notEqual(await original.evaluate((image) => image.style.transform), atTop);
    const afterArrow = await original.evaluate((image) => image.style.transform);
    await viewport.hover();
    await page.mouse.wheel(0, 100);
    await page.waitForFunction(
      (previous) => document.querySelector(".memo-image-original").style.transform !== previous,
      afterArrow,
    );
    await viewport.click({ button: "right" });
    const imageMenu = viewer.getByRole("menu", { name: "이미지 보기 작업" });
    await imageMenu.waitFor();
    await page.keyboard.press("Escape");
    await imageMenu.waitFor({ state: "hidden" });
    assert.ok(await viewer.isVisible());
    for (const format of ["PNG", "JPEG"]) {
      await viewer.getByRole("button", { name: "이미지로 저장", exact: true }).tap();
      if (format === "PNG")
        assert.equal(
          await viewer
            .getByRole("button", { name: "PNG로 저장" })
            .evaluate((button) => button === document.activeElement),
          true,
        );
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        viewer.getByRole("button", { name: format + "로 저장", exact: true }).tap(),
      ]);
      const data = await readFile(await file.path());
      assert.match(file.suggestedFilename(), format === "PNG" ? /\.png$/ : /\.jpg$/);
      assert.equal(data.subarray(0, 2).toString("hex"), format === "PNG" ? "8950" : "ffd8");
      assert.deepEqual(
        await page.evaluate(
          async (bytes) => {
            const image = await globalThis.createImageBitmap(new globalThis.Blob([new Uint8Array(bytes)]));
            return [image.width, image.height];
          },
          [...data],
        ),
        [120, 2400],
      );
    }
    await page.keyboard.press("Escape");
    await viewer.waitFor({ state: "hidden" });
    await page.unroute("**/note-image/**");
    await page.goto(`${origin}/app/${spaceId}/cabinet`);
    await page.getByRole("combobox", { name: "업무", exact: true }).selectOption("category-a");
    await page.getByRole("button", { name: "링크 등록", exact: true }).tap();
    const add = page.getByRole("dialog", { name: "링크 등록" });
    assert.equal(await add.getByRole("checkbox", { name: "프로젝트" }).isChecked(), true);
    await add.getByLabel("링크 주소").fill("https://acct@example.invalid/demo");
    await add.getByRole("button", { name: "저장", exact: true }).tap();
    await add
      .getByRole("status")
      .getByText(/계정 정보가 포함되지 않은/)
      .waitFor();
    await add.getByLabel("링크 주소").fill("https://example.invalid/demo");
    await add.getByLabel("제목").fill("스마트폰에서 등록");
    await add.getByRole("button", { name: "저장", exact: true }).tap();
    await add.waitFor({ state: "hidden" });
    const detail = page.getByRole("dialog", { name: "자료 상세" });
    await detail.getByRole("heading", { name: "스마트폰에서 등록" }).waitFor();
    assert.equal(
      await detail.getByRole("link", { name: "링크 열기" }).getAttribute("href"),
      "https://example.invalid/demo",
    );
    await detail.getByRole("button", { name: "업무 연결" }).tap();
    const bindings = page.getByRole("dialog", { name: "업무 연결" });
    assert.equal(await bindings.getByRole("checkbox", { name: "프로젝트" }).isChecked(), true);
    await bindings.getByRole("checkbox", { name: "프로젝트" }).uncheck();
    await bindings.getByRole("button", { name: "저장", exact: true }).tap();
    await bindings.waitFor({ state: "hidden" });
    assert.equal(await detail.getByText("링크", { exact: true }).count(), 1);
    await detail.getByRole("button", { name: "닫기" }).tap();

    await page.getByRole("button", { name: "링크 순서", exact: true }).tap();
    const order = page.getByRole("dialog", { name: "링크 순서" });
    const rows = order.getByRole("listitem");
    await rows.first().getByText("검토 링크").waitFor();
    await order.getByRole("button", { name: "스마트폰에서 등록 위로" }).tap();
    await rows.first().getByText("스마트폰에서 등록").waitFor();
    assert.equal(
      await order
        .getByRole("button", { name: "스마트폰에서 등록 순서 이동" })
        .evaluate((node) => node === document.activeElement),
      true,
    );
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 320);
    await order.getByRole("button", { name: "닫기" }).tap();
    const all = await page.locator(".material-row > span").allTextContents();
    assert.ok(all.indexOf("검토 자료 폴더") < all.indexOf("스마트폰에서 등록"));
    assert.ok(all.indexOf("스마트폰에서 등록") < all.indexOf("검토 링크"));

    await page.getByRole("button", { name: "신규 업무노트", exact: true }).tap();
    const creation = page.getByRole("dialog", { name: "신규 업무노트" });
    await creation.getByLabel("제목").fill("모바일 신규 노트");
    await creation.getByRole("button", { name: "만들고 편집" }).tap();
    const editor = page.getByRole("dialog", { name: "업무노트", exact: true });
    const body = editor.getByRole("textbox", { name: "업무노트 본문" });
    await body.fill("새 작업의 결정 사항");
    const save = editor.getByRole("button", { name: "저장", exact: true });
    assert.equal(await save.textContent(), "");
    await save.tap();
    await detail.getByText("새 작업의 결정 사항").waitFor();
    await detail.getByRole("button", { name: "업무노트 열기" }).tap();
    await body.fill("다른 문서를 보면서 남긴 초안");
    const otherNote = editor.getByRole("combobox", { name: "다른 업무노트 열기" });
    await otherNote.selectOption(documentKey);
    await body.getByText("업무노트 본문", { exact: true }).waitFor();
    await editor.getByRole("button", { name: "모바일 신규 노트", exact: true }).tap();
    await body.getByText("다른 문서를 보면서 남긴 초안", { exact: true }).waitFor();
    await editor.getByRole("checkbox", { name: "자동 저장" }).check();
    await editor.getByText("저장했습니다.", { exact: true }).waitFor();
    const [autosaved] = await Promise.all([
      page.waitForResponse(
        (response) => response.request().method() === "POST" && response.url().endsWith("/cabi-note"),
      ),
      body.fill("자동 저장한 두 번째 수정"),
    ]);
    assert.equal(autosaved.status(), 200);
    await editor.getByText("저장했습니다.", { exact: true }).waitFor();
    await editor.getByRole("button", { name: "뒤로", exact: true }).tap();
    await detail.getByText("자동 저장한 두 번째 수정").waitFor();
    await detail.getByRole("button", { name: "닫기", exact: true }).tap();
    await detail.waitFor({ state: "hidden" });
    const orderNotes = page.getByRole("button", { name: "업무노트 순서", exact: true });
    await orderNotes.tap();
    await page.getByRole("button", { name: "운영 업무노트 위로", exact: true }).tap();
    await page.getByText("업무노트 순서를 저장했습니다.").waitFor();
    assert.equal(await page.locator("[data-note-order]").first().getAttribute("data-note-order"), "cabi-doc");
    await orderNotes.tap();
    await page.getByRole("button", { name: /모바일 신규 노트/ }).tap();
    await detail.getByText("자동 저장한 두 번째 수정").waitFor();
    await detail.getByRole("button", { name: "다른 업무로 옮기기", exact: true }).tap();
    const moveNote = page.getByRole("dialog", { name: "다른 업무로 옮기기", exact: true });
    await moveNote.getByLabel("연결할 업무").selectOption("category-b");
    await moveNote.getByRole("button", { name: "다른 업무로 옮기기", exact: true }).tap();
    await detail.getByRole("list", { name: "연결 업무" }).getByText("운영", { exact: true }).waitFor();
    await detail.getByText("자동 저장한 두 번째 수정").waitFor();
    async function noteCommand(name) {
      await detail.getByRole("button", { name, exact: true }).tap();
      const panel = page.getByRole("dialog", { name, exact: true });
      await panel.getByRole("button", { name, exact: true }).tap();
      await panel.waitFor({ state: "hidden" });
    }
    await noteCommand("삭제 잠금");
    assert.equal(await detail.getByRole("button", { name: "업무노트 삭제", exact: true }).isDisabled(), true);
    await noteCommand("삭제 잠금 해제");
    await noteCommand("업무노트 삭제");
    await page.getByText("업무노트를 삭제했습니다.").waitFor();
    assert.equal(await page.getByRole("button", { name: /모바일 신규 노트/ }).count(), 0);
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 320);
  },
);

const universeAnchor = "2026-01-20";
const universeOld = "2026-01-05";
const universeEntryKey = hash(["entry_item", ["universe-new"]]);
const universeChildKey = hash(["entry_item", ["universe-child"]]);
const universeCardKey = hash(["knowledge_card", ["universe-guide"]]);
test(
  "Chromium drags one Cabi.NET document block and preserves its table",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const { origin } = await fixture(t, { weeklyLayout: true, cabinetManagementEnabled: true });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    page.setDefaultTimeout(10000);
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).click();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await page.waitForURL("**/spaces");
    const note = libraryRows.find(({ table }) => table === "cabi_note");
    const url = `${origin}/app/${spaceId}/cabinet?material=${note.key}`;
    await page.goto(url);
    await page.getByRole("button", { name: "업무노트 열기", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "업무노트", exact: true });
    const body = dialog.getByRole("textbox", { name: "업무노트 본문" });
    const first = body.getByText("업무노트 본문", { exact: true });
    const cell = body.getByText("편집할 칸", { exact: true });
    await cell.hover();
    const grip = dialog.getByRole("button", { name: "블록 끌어 옮기기", exact: true });
    await grip.waitFor();
    assert.equal(await grip.count(), 1);
    const [start, target] = await Promise.all([grip.boundingBox(), first.boundingBox()]);
    assert.ok(start && target);
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + 3, { steps: 12 });
    await dialog.locator(".cabi-web-block-drop:not([hidden])").waitFor();
    await page.mouse.up();
    await page.waitForFunction(() =>
      document
        .querySelector("#cabi-note-body .ProseMirror")
        ?.firstElementChild?.matches(".tableWrapper, table"),
    );
    await dialog.getByRole("button", { name: "저장", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.reload();
    const preview = page.locator(".cabi-note-preview");
    await preview.getByText("편집할 칸", { exact: true }).waitFor();
    assert.ok(
      await preview
        .locator(".ProseMirror")
        .evaluate((editor) => editor.firstElementChild?.matches(".tableWrapper, table")),
    );
    assert.equal(
      await preview
        .locator("col")
        .first()
        .evaluate((col) => getComputedStyle(col).width),
      "140px",
    );
  },
);

const universeTitle = "반복 운영 점검";

function universeRecords() {
  const row = (table, pk, value) => ({ table, key: hash([table, pk]), value });
  const entry = (id, date, text, extra = {}) =>
    row("entry_item", [id], { ...entryFixture, id, date, text, ...extra });
  const source = (kind, id, excerpt, text, location, order, week = null) =>
    row("knowledge_card_source", [kind + id], {
      card_id: "universe-guide",
      source_kind: kind,
      source_id: id,
      source_week: week,
      excerpt,
      content_fp: fingerprint(text),
      location_fp: fingerprint(location),
      sort_order: order,
      captured_at: "2026-01-01T00:00:00Z",
      locator_json: '{"path":"fixture-private"}',
    });
  return [
    entry("universe-new", universeAnchor, universeTitle),
    entry("universe-old", universeOld, universeTitle),
    entry("universe-other", universeAnchor, universeTitle, { category_id: "category-b" }),
    entry("universe-child", universeAnchor, "최신 세부 점검", { seq: 2, depth: 1 }),
    row("universe_relation", ["relation-notes"], {
      id: "relation-notes",
      revision: 1,
      from_kind: "entry",
      from_id: "universe-new",
      to_kind: "note",
      to_id: "text-box",
      to_week: "2026-W01",
      relation_type: "supports",
      note: "지난 주 검토 내용이 근거",
    }),
    row("universe_relation", ["hidden-relation"], {
      from_kind: "entry",
      from_id: "universe-old",
      to_kind: "entry",
      to_id: "universe-new",
      relation_type: "follow-up",
      note: "삭제된 관계",
      deleted_at: "2026-01-10",
    }),
    row("knowledge_card", ["universe-guide"], {
      id: "universe-guide",
      revision: 1,
      title: "운영 점검 길잡이",
      card_type: "guide",
      status: "reviewed",
      summary: "같은 운영을 다시 할 때",
      conditions: "매주 운영 점검 시",
      body: "원문과 점검 결과를 비교합니다.",
      updated_at: universeAnchor + "T01:00:00Z",
    }),
    row("knowledge_card_category", ["universe-guide", "category-a"], {
      card_id: "universe-guide",
      category_id: "category-a",
    }),
    source("entry", "universe-new", universeTitle, `0|${universeTitle}|`, universeOld + "|category-a", 0),
    source(
      "entry",
      "universe-child",
      "이전 세부 점검",
      `1|이전 세부 점검|${universeTitle}`,
      universeAnchor + "|category-a",
      1,
    ),
    source("entry", "removed-entry", "보존된 발췌", "0|보존된 발췌|", universeOld + "|category-a", 2),
    source("note", "text-box", "주간 검토 메모", "text|주간 검토 메모||entry-a", "2026-W01", 3, "2026-W01"),
    source("cabinet", "cab-folder", "검토 자료 폴더", "검토 자료 폴더|C:\\fixture-private", "", 4),
    row("knowledge_card_source", ["older-source"], {
      card_id: "search-older",
      source_kind: "entry",
      source_id: "universe-child",
      excerpt: "다른 카드 출처",
      content_fp: "internal-source-hash",
      sort_order: 0,
    }),
  ];
}

test("Universe and card projections scope cross-week links, excerpts and board badges", async (t) => {
  const { request } = await fixture(t, {
    weeklyLayout: true,
    additionalBoardRecords: [...universeRecords(), ...unifiedSearchRecords()],
  });
  async function signIn(address) {
    const issued = await request("/api/auth/code", { payload: { email: address, agreed: true, version } });
    return cookies(await request("/api/auth/verify", { payload: { code }, cookies: cookies(issued) }));
  }
  const owner = await signIn(email);
  const foreign = await signIn(secondEmail);
  const endpoint = `/api/spaces/${spaceId}/records?manifest=${manifest}`;
  assert.equal((await request(`${endpoint}&view=universe`)).status, 401);
  assert.equal((await request(`${endpoint}&view=universe`, { cookies: foreign })).status, 404);
  const load = async (view) => {
    const page = await (await request(`${endpoint}&view=${view}`, { cookies: owner })).json();
    const next = await (
      await request(`${endpoint}&view=${view}&table=${page.next[0]}&key=${page.next[1]}`, { cookies: owner })
    ).json();
    return [...page.records, ...next.records];
  };
  const universe = await load("universe");
  const json = JSON.stringify(universe);
  assert.match(json, /지난 주 검토 내용이 근거/);
  assert.doesNotMatch(json, /삭제된 관계|다른 카드 출처|fixture-private|locator_json|dataRef|"excerpt"/);
  assert.deepEqual(
    universe.filter(({ edit }) => edit).map(({ table }) => table),
    ["universe_relation"],
  );
  const card = await load("knowledge&card=" + universeCardKey);
  const cardJson = JSON.stringify(card);
  assert.match(cardJson, /보존된 발췌|이전 세부 점검/);
  assert.doesNotMatch(cardJson, /다른 카드 출처|fixture-private|locator_json|dataRef/);
  assert.deepEqual(
    card.filter(({ edit }) => edit).map(({ table }) => table),
    ["knowledge_card"],
  );
  assert.equal(card.filter(({ table, value }) => table === "knowledge_card_source" && value).length, 5);
  const board = JSON.stringify(await load("board"));
  assert.match(board, /운영 점검 길잡이/);
  assert.doesNotMatch(board, /보존된 발췌|content_fp|locator_json/);
  const changes = `/api/spaces/${spaceId}/universe-edit`;
  const edit = universe.find(({ edit }) => edit).edit;
  const payload = {
    edit,
    values: { note: "동기화할 관계 메모" },
    opId: randomUUID(),
    editedAt: new Date().toISOString(),
  };
  assert.equal((await request(changes, { cookies: foreign, payload })).status, 400);
  assert.equal((await request(changes, { cookies: owner, payload })).status, 200);
  assert.equal((await request(changes, { cookies: owner, payload })).status, 200);
  assert.equal(
    (await request(changes, { cookies: owner, payload: { ...payload, opId: randomUUID() } })).status,
    409,
  );
  const cardEdit = {
    ...payload,
    edit: card.find(({ edit }) => edit).edit,
    opId: randomUUID(),
    values: {},
    action: "delete-relation",
  };
  assert.equal((await request(changes, { cookies: owner, payload: cardEdit })).status, 400);
  assert.equal(
    (await request(changes, { cookies: owner, payload: { ...cardEdit, edit, opId: randomUUID() } })).status,
    409,
  );
});

test(
  "Chromium explores grouped Universe records and compares source states at phone and split widths",
  {
    skip: !process.env.WJB_TEST_CHROMIUM,
  },
  async (t) => {
    const { origin } = await fixture(t, {
      weeklyLayout: true,
      universeRelationEnabled: true,
      additionalBoardRecords: universeRecords(),
    });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 320, height: 750 }, hasTouch: true });
    page.setDefaultTimeout(10000);
    page.on("pageerror", (error) => t.diagnostic(String(error)));
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).tap();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).tap();
    await page.waitForURL("**/spaces");
    await page.goto(`${origin}/app/${spaceId}/more?date=${universeAnchor}`);
    await page.locator(".workspace-nav").getByRole("link", { name: "Universe", exact: true }).tap();
    await page.getByRole("region", { name: "Universe 연결 목록" }).waitFor();
    await page.getByRole("button", { name: "지도", exact: true }).tap();
    await page.getByRole("group", { name: "Universe 연결 지도" }).waitFor();
    await page.getByRole("button", { name: "포커스", exact: true }).tap();
    await page.getByRole("button", { name: "3D", exact: true }).tap();
    const threeDMap = page.locator('.universe-map-view[data-dimension="3d"]');
    await threeDMap.or(page.getByText(/3D를 열 수 없어 2D/)).waitFor();
    if (await threeDMap.isVisible()) {
      await page.getByLabel("자동 회전 스타일").selectOption("orbit");
      await page.getByRole("button", { name: "자동 회전", exact: true }).tap();
      await page.getByRole("button", { name: "회전 중지", exact: true }).tap();
    }
    await page.getByRole("button", { name: "2D", exact: true }).tap();
    assert.equal(await page.getByRole("button", { name: "자동 회전", exact: true }).isDisabled(), true);
    await page.getByRole("button", { name: "목록", exact: true }).tap();
    const filters = page.locator("#universe-filters > summary");
    await filters.tap();
    const period = page.getByLabel("표시 기간", { exact: true });
    await period.selectOption("day");
    await page.getByRole("button", { name: "다음 기간", exact: true }).tap();
    await page.getByText("2026-01-21", { exact: true }).first().waitFor();
    await page.getByRole("button", { name: "이전 기간", exact: true }).tap();
    await period.selectOption("month");
    await page.getByText("2026년 1월", { exact: true }).waitFor();
    await period.selectOption("year");
    await page.getByText("2026년", { exact: true }).waitFor();
    await period.selectOption("all");
    await page.getByLabel("자료 유형").selectOption("entry");
    await page.getByLabel("업무", { exact: true }).selectOption("category-a");
    await page.getByLabel("연결 검색").fill("세부 점검");
    const list = page.getByRole("region", { name: "Universe 연결 목록" });
    const group = list.getByRole("button", { name: /반복 운영 점검/ });
    await group.waitFor();
    assert.equal(await group.count(), 1);
    await page.getByLabel("연결 검색").fill("");
    await filters.tap();
    const selected = list.getByRole("button", { name: /반복 운영 점검.*기록 2개/ });
    await selected.tap();
    const detail = page.getByRole("dialog", { name: "연결 상세" });
    await detail.getByRole("heading", { name: "날짜별 기록 2개" }).waitFor();
    assert.equal(await detail.evaluate((dialog) => dialog.matches(":modal")), true);
    const recent = detail
      .locator("details")
      .filter({ has: page.locator("summary", { hasText: universeAnchor }) })
      .first();
    await recent.locator(":scope > summary").tap();
    await recent.getByText("세부 항목 1개", { exact: true }).tap();
    assert.equal(
      await recent.getByRole("link", { name: "세부 항목 원본 열기" }).getAttribute("href"),
      `/app/${spaceId}/day?date=${universeAnchor}&record=${universeChildKey}&from=universe`,
    );
    await recent.getByText("지난 주 검토 내용이 근거", { exact: true }).waitFor();
    await recent.getByRole("button", { name: "관계 편집", exact: true }).tap();
    const editRelation = page.getByRole("dialog", { name: "관계 편집" });
    await editRelation.getByLabel("연결 유형").selectOption("contradicts");
    await editRelation.getByLabel("연결 방향").selectOption("swap");
    await editRelation.getByLabel("관계 메모").fill("웹에서 수정한 관계 메모");
    await editRelation.getByRole("button", { name: "저장", exact: true }).tap();
    await editRelation.waitFor({ state: "hidden" });
    await recent.getByText("웹에서 수정한 관계 메모", { exact: true }).waitFor({ state: "attached" });
    await recent.locator(":scope > summary").tap();
    await recent.getByText("웹에서 수정한 관계 메모", { exact: true }).waitFor();
    await recent.getByText("반대 근거 · 이 항목으로", { exact: true }).waitFor();
    await recent.getByRole("button", { name: "주간 검토 메모", exact: true }).tap();
    await detail.getByRole("heading", { name: "주간 검토 메모" }).waitFor();
    const memo = detail.getByRole("link", { name: "원본 열기" });
    assert.equal(await memo.getAttribute("href"), `/app/${spaceId}/notes?date=2025-12-29#memo-text-box`);
    await detail.getByRole("button", { name: "근거 묶음에 담기", exact: true }).tap();
    await detail.getByRole("button", { name: "관계 편집", exact: true }).tap();
    page.once("dialog", (confirmation) => confirmation.accept());
    await editRelation.getByRole("button", { name: "연결 삭제", exact: true }).tap();
    await editRelation.waitFor({ state: "hidden" });
    await detail.getByRole("button", { name: "관계 편집", exact: true }).waitFor({ state: "detached" });
    await detail.getByRole("heading", { name: "주간 검토 메모" }).waitFor();
    await detail.getByRole("button", { name: "연결 삭제 취소", exact: true }).tap();
    await detail.getByText("웹에서 수정한 관계 메모", { exact: true }).waitFor();
    await detail.getByRole("button", { name: "직접 연결 추가", exact: true }).tap();
    const addRelation = page.getByRole("dialog", { name: "직접 연결 추가" });
    await addRelation.getByLabel("연결 대상 검색").fill("최신 세부 점검");
    await addRelation.getByLabel("연결 대상", { exact: true }).selectOption(universeChildKey);
    await addRelation.getByLabel("연결 유형").selectOption("follow-up");
    await addRelation.getByLabel("관계 메모").fill("휴대폰에서 추가한 연결");
    await addRelation.getByRole("button", { name: "저장", exact: true }).tap();
    await addRelation.waitFor({ state: "hidden" });
    await detail.getByText("휴대폰에서 추가한 연결", { exact: true }).waitFor();
    await detail.getByRole("button", { name: "연결 변경 실행 취소", exact: true }).tap();
    await detail.getByText("휴대폰에서 추가한 연결", { exact: true }).waitFor({ state: "detached" });
    await detail.getByRole("button", { name: "연결 변경 다시 실행", exact: true }).tap();
    await detail.getByText("휴대폰에서 추가한 연결", { exact: true }).waitFor();
    await detail.getByRole("button", { name: "닫기", exact: true }).tap();
    await detail.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "근거 묶음", exact: true }).tap();
    const pack = page.getByRole("dialog", { name: "근거 묶음", exact: true });
    await pack.getByLabel("질문").fill("검토 내용의 근거는 무엇인가요?");
    assert.match(await pack.getByLabel("미리보기").inputValue(), /주간 검토 메모/);
    const [evidence] = await Promise.all([
      page.waitForEvent("download"),
      pack.getByRole("button", { name: "Markdown 다운로드" }).tap(),
    ]);
    const evidenceText = await readFile(await evidence.path(), "utf8");
    assert.match(evidenceText, /검토 내용의 근거는 무엇인가요\?/);
    assert.match(evidenceText, /주간 검토 메모/);
    await pack.getByRole("button", { name: "닫기", exact: true }).tap();
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 320);

    await page.setViewportSize({ width: 768, height: 840 });
    await selected.click();
    await detail.getByRole("heading", { name: "날짜별 기록 2개" }).waitFor();
    assert.equal(await detail.evaluate((dialog) => dialog.matches(":modal")), false);
    assert.equal(await list.isVisible(), true);
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 768);
    await page.goto(`${origin}/app/${spaceId}/knowledge?date=${universeAnchor}&card=${universeCardKey}`);
    const sources = page.locator(".knowledge-sources");
    await sources.getByRole("heading", { name: "출처 5개" }).waitFor();
    await page.getByRole("button", { name: "지식 카드 편집", exact: true }).click();
    const editCard = page.getByRole("dialog", { name: "지식 카드 편집" });
    await editCard.getByLabel("본문", { exact: true }).fill("서로 다른 원문을 비교합니다.");
    await editCard.getByLabel("상태", { exact: true }).selectOption("archived");
    await editCard.getByRole("button", { name: "저장", exact: true }).click();
    await editCard.waitFor({ state: "hidden" });
    await page.getByText("서로 다른 원문을 비교합니다.", { exact: true }).waitFor();
    await page.getByText(/길잡이 · 보관/).waitFor();
    const expected = ["위치 변경", "내용 변경", "원문 없음", "일치", "비교 제한"];
    assert.deepEqual(await sources.locator(".source-state").allTextContents(), expected);
    await sources.getByText("내용 변경", { exact: true }).click();
    await sources.getByText("이전 세부 점검", { exact: true }).waitFor();
    await sources.getByText("최신 세부 점검", { exact: true }).last().waitFor();
    await sources.getByRole("link", { name: "원본 열기", exact: true }).click();
    await page.waitForURL((url) => url.searchParams.get("record") === universeChildKey);
    const record = page.getByRole("dialog", { name: "기록 상세" });
    await record.getByText("최신 세부 점검", { exact: true }).waitFor();
    await record.getByRole("link", { name: "운영 점검 길잡이" }).waitFor();
    assert.equal(
      (await page.locator(`[data-record-key="${universeEntryKey}"]`).textContent()).includes("지식 카드"),
      true,
    );
  },
);

test("web settings require a session and the recent workspace scope belongs to the authorized account", async (t) => {
  const { request } = await fixture(t, { weeklyLayout: true });
  async function signIn(address) {
    const issued = await request("/api/auth/code", { payload: { email: address, agreed: true, version } });
    return cookies(await request("/api/auth/verify", { payload: { code }, cookies: cookies(issued) }));
  }
  assert.equal((await request("/settings/web")).headers.get("location"), "/login");
  const guide = await request("/help");
  assert.equal(guide.status, 200);
  assert.match(await guide.text(), /웹 이용 가이드/);
  const release = await (await request("/healthz")).json();
  assert.match(release.version, /^\d+\.\d+\.\d+$/);
  assert.equal((await request("/assets/wordmark-dark.svg")).status, 200);
  for (const asset of ["exceljs", "sqljs", "date-fns"])
    assert.match(await (await request(`/assets/${asset}-license.txt`)).text(), /MIT/);
  const owner = await signIn(email);
  const foreign = await signIn(secondEmail);
  const settings = await request("/settings/web", { cookies: owner });
  assert.match(await settings.text(), /v\d+\.\d+\.\d+/);
  const ownList = await (await request("/api/spaces", { cookies: owner })).json();
  const otherList = await (await request("/api/spaces", { cookies: foreign })).json();
  assert.notEqual(ownList.orderScope, otherList.orderScope);
  const header = `/api/spaces/${spaceId}/header`;
  const normal = await (await request(header, { cookies: owner })).json();
  assert.equal(normal.startScope, undefined);
  const selected = await (await request(header + "?start=1", { cookies: owner })).json();
  assert.equal(selected.startScope, ownList.orderScope);
  assert.equal((await request(header + "?start=1", { cookies: foreign })).status, 404);
});

test(
  "Chromium applies web preferences across pages and copies only safe diagnostics at phone width",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const { origin } = await fixture(t, { weeklyLayout: true });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const context = await browser.newContext({ viewport: { width: 320, height: 840 }, hasTouch: true });
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (error) => t.diagnostic(String(error)));
    async function signIn(address) {
      await page.getByLabel("이메일", { exact: true }).fill(address);
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "인증번호 받기" }).tap();
      await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
      await page.getByRole("button", { name: "로그인", exact: true }).tap();
      await page.waitForURL("**/spaces");
    }
    await page.goto(origin + "/login");
    assert.equal(await page.locator("html").getAttribute("data-theme"), "signature");
    await signIn(email);
    await page.getByRole("button", { name: "안내 닫기" }).tap();
    await page.reload();
    await page.getByRole("link", { name: "검증 일지", exact: true }).waitFor();
    assert.equal(await page.getByRole("link", { name: "웹 둘러보기", exact: true }).count(), 0);
    await page.getByRole("button", { name: "검증 일지 목록에서 숨기기" }).tap();
    assert.equal(await page.getByRole("link", { name: "검증 일지", exact: true }).count(), 0);
    await page.reload();
    await page.getByText("숨긴 워크스페이스", { exact: true }).tap();
    await page.getByRole("button", { name: "검증 일지 목록에 다시 표시" }).tap();
    await page.getByRole("link", { name: "검증 일지", exact: true }).waitFor();
    await page.getByRole("link", { name: "웹 설정", exact: true }).tap();

    const theme = page.locator("#web-theme");
    await theme.getByText("다크", { exact: true }).tap();
    await page.locator('html[data-theme="dark"]').waitFor();
    await theme.getByText("라이트", { exact: true }).tap();
    await page.locator('html[data-theme="light"]').waitFor();
    await page.emulateMedia({ colorScheme: "light" });
    await theme.getByText("시스템 설정", { exact: true }).tap();
    await page.locator('html[data-theme="light"]').waitFor();
    await page.emulateMedia({ colorScheme: "dark" });
    await page.locator('html[data-theme="dark"]').waitFor();
    await page.locator("#web-start").getByText("칸반", { exact: true }).tap();
    await page.getByText("시작 화면을 저장했습니다.", { exact: true }).waitFor();
    const dark = await page.locator("main").evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.equal(dark, "rgb(35, 35, 34)");
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 320);
    await page.getByRole("link", { name: "워크스페이스 관리", exact: true }).tap();
    const space = page.getByRole("link", { name: "검증 일지", exact: true });
    assert.equal(await space.getAttribute("href"), `/app/${spaceId}/kanban`);
    await space.tap();
    await page.waitForURL("**/kanban");
    await page.getByText("동기화됨", { exact: true }).waitFor();
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    const footer = page.locator("footer");
    assert.deepEqual(await footer.getByRole("navigation").getByRole("link").allTextContents(), [
      "웹 이용 가이드",
      "데스크톱 앱 다운로드",
      "이용약관",
      "개인정보 처리방침",
    ]);
    assert.equal(
      await footer.getByRole("link", { name: "데스크톱 앱 다운로드" }).getAttribute("href"),
      "/download",
    );
    assert.equal(
      await footer.locator(".site-maker-dark").evaluate((img) => img.getBoundingClientRect().height),
      40,
    );
    await page.getByRole("link", { name: "검증 일지", exact: true }).tap();
    const picker = page.getByRole("dialog", { name: "워크스페이스" });
    const other = picker.getByRole("link", { name: "빈 검증 공간", exact: true });
    assert.equal(await other.getAttribute("href"), `/app/${emptySpaceId}/kanban`);
    assert.deepEqual((await picker.getByRole("link").allTextContents()).filter(Boolean), [
      "검증 일지",
      "빈 검증 공간",
      "신규 워크스페이스",
      "워크스페이스 관리",
    ]);
    await picker.getByRole("button", { name: "닫기" }).tap();
    await page.getByRole("link", { name: "더 보기", exact: true }).tap();
    await page.getByRole("link", { name: "웹 설정", exact: true }).tap();
    await page.getByRole("button", { name: "연결 확인", exact: true }).tap();
    await page.getByText("연결 확인을 마쳤습니다.", { exact: true }).waitFor();
    assert.match(await page.locator("#web-sync").textContent(), /^동기화됨 · /);
    await page.getByRole("button", { name: "진단 복사" }).tap();
    await page.getByText("연결 진단을 복사했습니다.", { exact: true }).waitFor();
    const report = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(report, /웹 서비스 연결됨\n워크스페이스 목록 조회됨/);
    assert.doesNotMatch(report, /example.invalid|검증 일지|22222222|Bearer|access-/);

    await page.route("**/healthz", (route) => route.abort());
    await page.getByRole("button", { name: "연결 확인", exact: true }).tap();
    await page.locator("#web-server").getByText("연결 확인 필요", { exact: true }).waitFor();
    await page.unroute("**/healthz");
    await page.setViewportSize({ width: 768, height: 840 });
    assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), 768);
    await page.locator("footer").getByRole("link", { name: "웹 이용 가이드", exact: true }).click();
    await page.getByText("카드 이동 예시", { exact: true }).click();
    await page.getByText("TODO의 ‘운영 점검’ 카드 상세", { exact: false }).waitFor();

    await page.goto(origin + "/spaces");
    await page.getByRole("link", { name: "최근 워크스페이스 열기 · 검증 일지", exact: true }).waitFor();
    await page.getByRole("button", { name: "로그아웃", exact: true }).click();
    await page.waitForURL("**/login");
    await signIn(secondEmail);
    await page.getByText("워크스페이스가 없습니다", { exact: true }).waitFor();
    assert.equal(await page.getByRole("link", { name: /최근 워크스페이스 열기/ }).count(), 0);
    assert.doesNotMatch(await page.locator("main").textContent(), /검증 일지/);
  },
);

test(
  "Chromium keeps the v2 board context, editor draft and insight sources across responsive layouts",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const taskDocument = JSON.parse(libraryRows.find((r) => r.table === "week_note").value.doc);
    taskDocument.boxes.find(({ id }) => id === "link-box").y = 420;
    const taskBoard = {
      table: "cabi_board",
      key: hash(["cabi_board", ["board-a"]]),
      value: {
        id: "board-a",
        category_id: "category-a",
        revision: 1,
        format_version: 2,
        doc: JSON.stringify(taskDocument),
      },
    };
    const { origin, changeFromDesktop } = await fixture(t, {
      weeklyLayout: true,
      memoDeletionEnabled: true,
      additionalBoardRecords: [
        taskBoard,
        {
          table: "cabi_entry_link",
          key: hash(["cabi_entry_link", ["board-a", "text-box", "entry-a"]]),
          value: { board_id: "board-a", box_id: "text-box", entry_id: "entry-a" },
        },
      ],
    });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 880 } });
    page.setDefaultTimeout(8000);
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).click();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await page.waitForURL("**/spaces");
    const route = (view) => origin + "/app/" + spaceId + "/" + view + "?date=" + fixtureDate;
    await page.goto(route("week"));
    const grid = page.getByRole("table", { name: "업무와 요일별 주간 기록" });
    const entry = grid.locator('[data-record-key="' + itemKey + '"]');
    await entry.press("F2");
    const draft = page.locator(".board-inline-editor");
    const text = draft.getByRole("textbox", { name: "본문", exact: true });
    await text.fill("브라우저 수정본");
    changeFromDesktop("동시에 바뀐 원본");
    await text.press("Enter");
    await draft.getByText("동시에 바뀐 원본", { exact: true }).waitFor();
    assert.equal(await text.inputValue(), "브라우저 수정본");
    await draft.getByRole("button", { name: "내 입력으로 다시 편집" }).click();
    await text.press("Enter");
    await entry.getByText("브라우저 수정본", { exact: true }).waitFor();
    const history = page.getByRole("group", { name: "기록 변경 이력" });
    await history.getByRole("button", { name: "실행 취소", exact: true }).click();
    await entry.getByText("동시에 바뀐 원본", { exact: true }).waitFor();
    await history.getByRole("button", { name: "다시 실행", exact: true }).click();
    await entry.getByText("브라우저 수정본", { exact: true }).waitFor();
    changeFromDesktop("다른 기기의 최종 기록");
    await history.getByRole("button", { name: "실행 취소", exact: true }).click();
    await entry.getByText("다른 기기의 최종 기록", { exact: true }).waitFor();
    await page.getByText("다른 기기에서 이 기록을 변경했습니다.", { exact: false }).waitFor();
    await entry.press("F2");
    await text.fill("브라우저 수정본");
    await text.press("Enter");
    await entry.getByText("브라우저 수정본", { exact: true }).waitFor();
    await entry.press("F2");
    await text.fill("로그인 복귀 후 확인할 초안");
    await page.route("**/text", (route) => route.fulfill({ status: 401, json: { error: "UNAUTHORIZED" } }), {
      times: 1,
    });
    await text.press("Enter");
    const reauth = page.getByRole("dialog", { name: "로그인 후 편집 계속" });
    await reauth.waitFor();
    assert.equal(await page.locator("#journal-content").textContent(), "");
    await reauth.getByRole("button", { name: "로그인 확인" }).click();
    const restored = page.locator("#record-dialog").getByRole("textbox", { name: "본문", exact: true });
    assert.equal(await restored.inputValue(), "로그인 복귀 후 확인할 초안");
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#record-close").click();
    await page.locator("#record-dialog").waitFor({ state: "hidden" });
    const add = grid.getByRole("button", { name: "프로젝트 " + fixtureDate + " 기록 추가", exact: true });
    await add.click();
    const quick = page.locator("#quick-entry");
    await quick.locator("[data-entry-parent]").fill("본 항목");
    await quick.locator("[data-entry-parent]").press("Enter");
    await quick.locator("[data-entry-parent]").last().fill("세부 항목");
    await quick.locator("[data-entry-parent]").last().press("Tab");
    assert.equal(await quick.locator("[data-entry-child]").inputValue(), "세부 항목");
    await quick.locator("[data-entry-child]").press("Shift+Tab");
    assert.equal(await quick.locator("[data-entry-parent]").last().inputValue(), "세부 항목");
    page.once("dialog", (dialog) => dialog.accept());
    await page.keyboard.press("Escape");
    await quick.waitFor({ state: "hidden" });
    for (const width of [320, 390, 640, 768, 984, 1100, 1440]) {
      await page.setViewportSize({ width, height: 880 });
      await (width >= 640 ? grid : page.getByRole("group", { name: "요일 선택" })).waitFor();
      assert.equal(await page.locator("html").evaluate((el) => el.scrollWidth), width);
    }
    const column = grid.getByRole("separator", { name: "업무 열 너비 조절" });
    await grid.getByRole("button", { name: "브라우저 수정본", exact: true }).press("Shift+F10");
    const boardMenu = page.getByRole("menu", { name: "기록 작업" });
    await boardMenu.getByRole("menuitem", { name: "기록 상세" }).waitFor();
    await page.keyboard.press("Escape");
    await boardMenu.waitFor({ state: "hidden" });
    await column.focus();
    const original = Number(await column.getAttribute("aria-valuenow"));
    await column.press("ArrowRight");
    await page.reload();
    assert.equal(Number(await column.getAttribute("aria-valuenow")), original + 10);
    await column.dblclick();
    assert.equal(await column.getAttribute("aria-valuetext"), "자동");
    await page.getByRole("button", { name: "연간 기록", exact: true }).click();
    const yearMap = page.getByRole("dialog", { name: "연간 기록" });
    assert.ok((await yearMap.locator("button[data-density]").count()) >= 52);
    const recordedWeek = yearMap.locator("button[aria-current=date]");
    await recordedWeek.click();
    await yearMap.waitFor({ state: "hidden" });
    assert.ok(new URL(page.url()).searchParams.has("date"));
    for (const view of ["important", "search", "summary", "export"]) {
      await page.goto(route(view));
      const board = page.locator("#board-context");
      await board.getByText("브라우저 수정본", { exact: true }).waitFor();
      const background = await board.boundingBox();
      const panel = await page.locator(".workbench-surface").boundingBox();
      if (view === "important") assert.ok(panel.x + panel.width <= background.x + 1);
      else if (view === "export")
        assert.ok(
          panel.x > background.x && panel.x < background.x + background.width && panel.y > background.y,
        );
      else assert.ok(background.x + background.width <= panel.x + 1);
    }
    await page.goto(route("cabinet") + "&material=" + taskBoard.key);
    const boardPreview = page.getByRole("region", { name: "업무 메모보드" });
    await boardPreview.locator("#memo-text-box").getByText("주간 검토 메모", { exact: true }).waitFor();
    await boardPreview.getByRole("link", { name: "브라우저 수정본", exact: true }).waitFor();
    await boardPreview.locator(".memo-connection[marker-end]").waitFor({ state: "attached" });
    await page.getByRole("button", { name: "관계선 관리" }).click();
    const relations = page.getByRole("dialog", { name: "메모 관계선 관리" });
    await relations.getByLabel("관계선", { exact: true }).selectOption("memo-edge");
    await relations.getByLabel("이름표").fill("웹 관계선");
    await relations.getByLabel("선 모양").selectOption("dash");
    await relations.getByRole("button", { name: "저장", exact: true }).click();
    await relations.waitFor({ state: "hidden" });
    await boardPreview.locator(".memo-connection[stroke-dasharray]").waitFor({ state: "attached" });
    await boardPreview.locator(".memo-connection-label").getByText("웹 관계선").waitFor();
    await page.getByRole("button", { name: "여러 객체 선택", exact: true }).click();
    const movingBoxes = ["#memo-text-box", "#memo-link-box"];
    for (const selector of movingBoxes) await boardPreview.locator(selector + " .memo-multi-opt").click();
    assert.equal(await boardPreview.locator("[data-memo-selected]").count(), 2);
    await boardPreview
      .locator(movingBoxes[0])
      .getByRole("button", { name: "위치 이동", exact: true })
      .press("ArrowRight");
    await page.waitForFunction(
      () => document.querySelector("#memo-text-box")?.style.getPropertyValue("--memo-x") === "8px",
    );
    for (const selector of movingBoxes) {
      assert.equal(
        await boardPreview.locator(selector).evaluate((card) => card.style.getPropertyValue("--memo-x")),
        "8px",
      );
    }
    await boardPreview.locator(".memo-connection-label").getByText("웹 관계선").waitFor();
    await page.getByRole("button", { name: "여러 객체 선택", exact: true }).click();
    for (const selector of movingBoxes) await boardPreview.locator(selector + " .memo-multi-opt").click();
    page.once("dialog", (confirmation) => confirmation.accept());
    await page.getByRole("button", { name: "선택한 객체 삭제", exact: true }).click();
    await boardPreview.locator("#memo-text-box").waitFor({ state: "detached" });
    await boardPreview.locator("#memo-link-box").waitFor({ state: "detached" });
    assert.equal(await boardPreview.locator(".memo-connection").count(), 0);
    await boardPreview.locator("#memo-image-box").waitFor({ state: "attached" });
    await page.getByRole("button", { name: "객체 삭제 취소", exact: true }).click();
    await boardPreview.locator("#memo-text-box").waitFor();
    await boardPreview.getByRole("link", { name: "브라우저 수정본", exact: true }).waitFor();
    await boardPreview.locator(".memo-connection").waitFor({ state: "attached" });
    await page.goto(route("day"));
    const divider = page.getByRole("separator", { name: "주간 메모 너비 조절" });
    await divider.waitFor();
    const originalWidth = Number(await divider.getAttribute("aria-valuenow"));
    await divider.press("ArrowRight");
    assert.equal(Number(await divider.getAttribute("aria-valuenow")), originalWidth + 10);
    await page.reload();
    assert.equal(Number(await divider.getAttribute("aria-valuenow")), originalWidth + 10);
    const edge = await divider.boundingBox();
    await page.mouse.move(edge.x + edge.width / 2, edge.y + 20);
    await page.mouse.down();
    await page.mouse.move(edge.x + edge.width / 2 + 30, edge.y + 20, { steps: 4 });
    await page.mouse.up();
    assert.equal(Number(await divider.getAttribute("aria-valuenow")), originalWidth + 40);
    await divider.dblclick();
    assert.equal(Number(await divider.getAttribute("aria-valuenow")), originalWidth);
    await page.goto(origin + "/app/" + spaceId + "/notes?date=2025-12-29");
    await page.getByRole("button", { name: "글 상자 추가" }).click();
    const memo = page.getByRole("dialog", { name: "글 상자 추가" });
    await memo.getByRole("textbox", { name: "메모 본문" }).fill("웹에서 작성한 메모");
    await memo.getByRole("button", { name: "저장", exact: true }).click();
    await page.getByText("웹에서 작성한 메모", { exact: true }).waitFor();
    await page.getByRole("button", { name: "링크 카드 추가" }).click();
    const memoLink = page.getByRole("dialog", { name: "링크 카드 추가" });
    await memoLink.getByLabel("링크 주소").fill("https://example.invalid/parity");
    await memoLink.getByLabel("제목", { exact: true }).fill("검증용 웹 링크");
    await memoLink.getByRole("button", { name: "저장", exact: true }).click();
    await page.getByRole("heading", { name: "검증용 웹 링크" }).waitFor();
    await page.getByRole("button", { name: "서식 메모 작성" }).click();
    const rich = page.getByRole("dialog", { name: "서식 메모 작성" });
    const formatted = rich.getByRole("textbox", { name: "메모 본문", exact: true });
    await formatted.fill("서식을 유지하는 검증 메모");
    await formatted.press("Control+a");
    await rich.getByRole("button", { name: "굵게", exact: true }).click();
    await formatted.locator("strong").getByText("서식을 유지하는 검증 메모").waitFor();
    await rich.getByRole("button", { name: "저장", exact: true }).click();
    await page.locator(".memo-rich-content strong").getByText("서식을 유지하는 검증 메모").waitFor();
    await page.reload();
    await page.getByText("웹에서 작성한 메모", { exact: true }).waitFor();
    await page.getByRole("heading", { name: "검증용 웹 링크" }).waitFor();
    const filePicker = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Markdown 가져오기", exact: true }).click();
    await (
      await filePicker
    ).setFiles([
      { name: "one.md", mimeType: "text/markdown", buffer: Buffer.from("# 첫 번째 가져오기") },
      {
        name: "two.md",
        mimeType: "text/markdown",
        buffer: Buffer.from("[원문 안내](https://example.invalid/memo)"),
      },
    ]);
    await page.getByText("Markdown 메모 2개를 가져왔습니다.", { exact: true }).waitFor();
    const memoCanvas = page.locator(".memo-spatial");
    await memoCanvas.getByRole("link", { name: "원문 안내", exact: true }).waitFor({ state: "attached" });
    await memoCanvas.dispatchEvent("drop", {
      clientX: 150,
      clientY: 300,
      dataTransfer: await page.evaluateHandle(() => {
        const transfer = new DataTransfer();
        transfer.items.add(new globalThis.File(["# 파일 끌어 놓기 확인"], "drop.markdown"));
        return transfer;
      }),
    });
    await page.getByText("Markdown 메모 1개를 가져왔습니다.", { exact: true }).waitFor();
    await page.reload();
    await memoCanvas.getByText("첫 번째 가져오기", { exact: true }).waitFor({ state: "attached" });
    await memoCanvas.getByText("파일 끌어 놓기 확인", { exact: true }).waitFor({ state: "attached" });
    await page.goto(route("universe"));
    const filterWidth = page.getByRole("separator", { name: "Universe 필터 너비 조절" });
    await filterWidth.waitFor();
    const initialFilter = Number(await filterWidth.getAttribute("aria-valuenow"));
    await filterWidth.press("ArrowRight");
    assert.equal(Number(await filterWidth.getAttribute("aria-valuenow")), initialFilter + 10);
    const timebar = page.getByRole("region", { name: "Universe 시간 막대" });
    await timebar.getByRole("button", { name: "년", exact: true }).click();
    await timebar.getByRole("button", { name: /12월 · 기록/ }).click();
    assert.equal(new URL(page.url()).searchParams.get("period"), "month");
    await page.goto(route("summary") + "&tab=progress&work=category-a");
    await page.waitForURL("**/insights?**");
    await page.getByRole("navigation", { name: "프로젝트 경과 지도" }).waitFor();
    const timelineQuery = page.getByRole("searchbox", { name: "타임라인 검색" });
    await timelineQuery.fill("수정본");
    await page.locator(".progress-results mark").getByText("수정본", { exact: true }).waitFor();
    await timelineQuery.fill("");
    await page.getByRole("combobox", { name: "경과 지도 단위" }).selectOption("month");
    assert.match(
      await page
        .getByRole("navigation", { name: "프로젝트 경과 지도" })
        .getByRole("link")
        .first()
        .textContent(),
      /^\d{4}-\d{2}$/,
    );
    const insightDivider = page.getByRole("separator", { name: "인사이트 업무 목록 너비 조절" });
    const insightWidth = Number(await insightDivider.getAttribute("aria-valuenow"));
    await insightDivider.press("ArrowRight");
    assert.equal(Number(await insightDivider.getAttribute("aria-valuenow")), insightWidth + 10);
    await page.getByRole("link", { name: "브라우저 수정본", exact: true }).waitFor();
    const linkedMemo = page.locator(".progress-results").getByText("연결된 메모 1개", { exact: true });
    await linkedMemo.click();
    await page.locator(".insight-linked-memos[open]").getByText("주간 검토 메모", { exact: true }).waitFor();
    await page.getByRole("button", { name: "활동", exact: true }).click();
    const activityGrid = page.getByRole("table", { name: "업무별 기록 밀도" });
    await activityGrid.waitFor();
    await activityGrid.locator('.heat-dot[tabindex="0"]').press("ArrowRight");
    assert.equal(
      await activityGrid
        .locator("tbody tr")
        .first()
        .locator(".heat-dot")
        .nth(1)
        .evaluate((cell) => cell === document.activeElement),
      true,
    );
    await page.getByText("기록이 있는 날짜 목록", { exact: true }).click();
    const source = page.locator(".insight-fallback a").first();
    assert.ok((await source.getAttribute("href")).includes("/day?date="));
    await page.getByRole("button", { name: "연간 · 주별" }).click();
    await page.getByRole("button", { name: "이전 기간" }).click();
    assert.equal(await page.getByRole("button", { name: "다음 기간" }).isEnabled(), true);
  },
);

test(
  "Chromium inserts long images in weekly memos and Cabi.NET boards and safely retries a lost commit",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const taskBoard = {
      table: "cabi_board",
      key: hash(["cabi_board", ["upload-board"]]),
      value: {
        id: "upload-board",
        category_id: "category-a",
        revision: 1,
        format_version: 2,
        doc: JSON.stringify({ v: 1, boxes: [] }),
      },
    };
    const { origin, completeMemoUpload, loseNextImageCommitReply } = await fixture(t, {
      weeklyLayout: true,
      memoImagesEnabled: true,
      additionalBoardRecords: [taskBoard],
    });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 860 }, hasTouch: true });
    page.setDefaultTimeout(12000);
    let uploads = 0;
    await page.route("**/v2/memo-image/content", async (route) => {
      const headers = {
        "access-control-allow-origin": origin,
        "access-control-allow-methods": "PUT",
        "access-control-allow-headers": "content-type,x-wjb-upload",
      };
      const request = route.request();
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      assert.equal(request.method(), "PUT");
      assert.equal(request.headers().authorization, undefined);
      assert.equal(request.headers().cookie, undefined);
      completeMemoUpload(request.headers()["x-wjb-upload"], request.postDataBuffer());
      uploads++;
      return route.fulfill({ status: 200, headers, json: { state: "ready" } });
    });
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).click();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await page.waitForURL("**/spaces");
    await page.goto(origin + "/app/" + spaceId + "/notes?date=2026-01-12");
    await page.getByRole("button", { name: "이미지 추가", exact: true }).waitFor();
    const long = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 16500;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "navy";
      ctx.fillRect(200, 12000, 400, 45);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    loseNextImageCommitReply();
    const granted = page.waitForResponse(
      (response) => response.url().endsWith("/memo-image-grant") && response.ok(),
    );
    await page.locator('input[type=file][accept^="image/png"]').setInputFiles({
      name: "scroll.png",
      mimeType: "image/png",
      buffer: Buffer.from(long, "base64"),
    });
    await page.getByRole("button", { name: "이미지 추가 재시도", exact: true }).click();
    const { ticket } = await (await granted).json();
    const movedTicket = await page.request.post(
      origin + "/api/spaces/" + emptySpaceId + "/memo-image-commit",
      {
        headers: { origin },
        data: { ticket },
      },
    );
    assert.equal(movedTicket.status(), 400);
    await page.getByText("이미지를 추가했습니다.", { exact: true }).waitFor();
    assert.equal(uploads, 1);
    const image = page.getByRole("img", { name: "주간 메모 첨부 이미지", exact: true });
    assert.equal(await image.count(), 1);
    await image.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector(".note-image")?.naturalHeight > 0);
    assert.deepEqual(await image.evaluate((node) => [node.naturalWidth, node.naturalHeight]), [1200, 16500]);
    const full = await page.request.get(new URL(await image.getAttribute("src"), origin).href);
    assert.equal(full.headers()["content-type"], "image/jpeg");

    await page.setViewportSize({ width: 1100, height: 900 });
    await page.goto(origin + "/app/" + spaceId + "/cabinet?date=2026-01-12&material=" + taskBoard.key);
    const board = page.getByRole("region", { name: "업무 메모보드" });
    await board.waitFor();
    await board.evaluate((host) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 36;
      canvas.toBlob((blob) => {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new window.File([blob], "board.png", { type: "image/png" }));
        dataTransfer.items.add(new window.File([blob], "second.png", { type: "image/png" }));
        host.dispatchEvent(new window.DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }));
      });
    });
    await board.getByRole("img", { name: "주간 메모 첨부 이미지" }).last().waitFor();
    assert.equal(await board.getByRole("img", { name: "주간 메모 첨부 이미지" }).count(), 2);
    assert.equal(uploads, 3);
  },
);

test("online planning previews a task template, applies its signed batch once and rejects stale previews", async (t) => {
  const { request, changeFromDesktop } = await fixture(t, {
    weeklyLayout: true,
    journalPlanningEnabled: true,
  });
  const issued = await request("/api/auth/code", { payload: { email, agreed: true, version } });
  const owner = cookies(await request("/api/auth/verify", { cookies: cookies(issued), payload: { code } }));
  const endpoint = "/api/spaces/" + spaceId + "/journal-plan";
  const plan = () =>
    request(endpoint, {
      cookies: owner,
      payload: {
        action: "template-import",
        date: "2026-01-12",
        text: "# 업무: 검증\n## 할 일\n- 점검",
      },
    });
  const first = await (await plan()).json();
  assert.match(first.summary, /점검|검증/);
  assert.deepEqual(
    first.preview.map(({ text }) => text),
    ["점검"],
  );
  changeFromDesktop("먼저 저장한 다른 기기 기록");
  const commit = (ticket) => request(endpoint, { cookies: owner, payload: { action: "commit", ticket } });
  assert.equal((await commit(first.ticket)).status, 409);
  const next = await (await plan()).json();
  assert.equal((await commit(next.ticket)).status, 200);
  assert.equal((await commit(next.ticket)).status, 200);
});

test("online workspace archiving is account-scoped and restoring reopens the same records", async (t) => {
  const { request, store } = await fixture(t, { workspaceArchiveEnabled: true });
  const signIn = async (email) => {
    const issued = await request("/api/auth/code", { payload: { email, agreed: true, version } });
    return cookies(await request("/api/auth/verify", { cookies: cookies(issued), payload: { code } }));
  };
  const owner = await signIn(email);
  const foreign = await signIn(secondEmail);
  const target = "/api/spaces/" + spaceId;
  assert.equal((await request(target + "/archive", { cookies: foreign, payload: {} })).status, 404);
  assert.equal((await request(target + "/archive", { cookies: owner, payload: {} })).status, 200);
  assert.equal((await request(target + "/archive", { cookies: owner, payload: {} })).status, 200);
  assert.equal(await store.isSpaceArchived(secondId, spaceId), false);
  const listing = await (await request("/api/spaces", { cookies: owner })).json();
  assert.equal(listing.spaces.length, 0);
  assert.equal(listing.archivedSpaces[0].id, spaceId);
  assert.equal(
    (await request("/app/" + spaceId + "/week", { cookies: owner })).headers.get("location"),
    "/spaces?notice=space-archived",
  );
  assert.equal((await request(target + "/records?manifest=" + manifest, { cookies: owner })).status, 409);
  assert.equal((await request(target + "/restore", { cookies: foreign, payload: {} })).status, 404);
  assert.equal((await request(target + "/restore", { cookies: owner, payload: {} })).status, 200);
  const data = await (await request(target + "/changes?after=0", { cookies: owner })).json();
  assert.equal(data.records[0].value.text, "데스크탑 최신 기록");
  assert.equal((await (await request("/api/spaces", { cookies: owner })).json()).archivedSpaces.length, 0);
});

test(
  "Chromium browses two Universe spaces and creates a knowledge card from an online memo",
  { skip: !process.env.WJB_TEST_CHROMIUM },
  async (t) => {
    const { origin } = await fixture(t, { weeklyLayout: true, journalPlanningEnabled: true });
    const browser = await chromium.launch({ executablePath: process.env.WJB_TEST_CHROMIUM });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 860 }, hasTouch: true });
    page.setDefaultTimeout(10000);
    await page.goto(origin + "/login");
    await page.getByLabel("이메일", { exact: true }).fill(email);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "인증번호 받기" }).click();
    await page.getByLabel("인증번호 1번째 자리", { exact: true }).fill(code);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await page.waitForURL("**/spaces");
    await page.goto(origin + "/app/" + spaceId + "/universe");
    await page.getByRole("button", { name: "여러 공간 지도", exact: true }).click();
    const map = page.getByRole("dialog", { name: "여러 공간 지도" });
    await map.getByRole("checkbox", { name: "빈 검증 공간" }).check();
    await map.getByRole("button", { name: "선택한 공간 보기" }).click();
    await map.getByText(/2개 공간 · 연결 항목/).waitFor();
    await map
      .getByRole("button", { name: /주간 검토 메모/ })
      .first()
      .click();
    assert.match(
      await map.getByRole("link", { name: "원본 열기" }).first().getAttribute("href"),
      new RegExp("/app/" + spaceId + "/notes"),
    );
    await map.getByRole("button", { name: "지도", exact: true }).click();
    await map.locator("canvas").first().waitFor();
    await map.getByRole("button", { name: "닫기" }).click();

    await page.getByRole("button", { name: "지식 카드 만들기", exact: true }).click();
    const card = page.getByRole("dialog", { name: "지식 카드 만들기" });
    await card.getByLabel("제목", { exact: true }).fill("웹 지식 카드");
    await card.getByLabel("출처 검색").fill("주간 검토 메모");
    await card.getByRole("button", { name: "검색", exact: true }).click();
    await card
      .getByLabel("출처 선택")
      .locator("option")
      .filter({ hasText: "주간 검토 메모" })
      .waitFor({ state: "attached" });
    await card.getByRole("button", { name: "출처 추가", exact: true }).click();
    await card.getByRole("button", { name: "저장" }).click();
    await page.getByRole("heading", { name: "웹 지식 카드" }).waitFor();
    await page.getByRole("heading", { name: "출처 1개" }).waitFor();
  },
);
