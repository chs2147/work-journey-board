// E-2 서버 동기화 전송(서버 전용, docs/v2-design/90) — wjb_v2_workspace_sync(push/pull/asset_declare). 환경변수를 읽지 않는다.
import { GatewayError, readLimited, serverKeyHeaders, serverKeyKind } from "../v2-gateway/io.mjs";
import { isAllowedProjectRef } from "../v2-cloud/cloud-environment.mjs";
import { checkCabinetCommand } from "./cabinet-command.mjs";
import { checkKanbanCommand } from "./kanban-command.mjs";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha = /^[0-9a-f]{64}$/;
const errors = new Set([
  "SYNC_INVALID_REQUEST",
  "SYNC_INVALID_CHANGE",
  "SYNC_ACCESS_DENIED",
  "SYNC_NOT_FOUND",
  "SYNC_IDEMPOTENCY_MISMATCH",
  "SYNC_INLINE_IMAGE",
  "SYNC_ASSET_NOT_READY",
  "SYNC_ASSET_CONFLICT",
  "SYNC_CURSOR_AHEAD",
  "SYNC_LIMIT",
  "SYNC_TAG_CONFLICT",
  "SYNC_CATEGORY_ORDER_CONFLICT",
  "SYNC_CATEGORY_LIFECYCLE_CONFLICT",
  "SYNC_ENTRY_STRUCTURE_CONFLICT",
  "SYNC_ENTRY_BULK_STATE_CONFLICT",
  "SYNC_KANBAN_MANAGE_CONFLICT",
  "SYNC_CABINET_MANAGE_CONFLICT",
  "SYNC_MEMO_DELETE_CONFLICT",
  // G 운영 준비(96): 기록 한도·안전선·정지 — 보낸 것은 서버에 들어가지 않고 이 기기 대기열에 남는다
  "QUOTA_ACCOUNT_RECORDS",
  "QUOTA_ACCOUNT_IMAGES",
  "QUOTA_PROJECT",
  "ACCOUNT_SUSPENDED",
]);
export const SYNC_ACTIONS = Object.freeze(["push", "pull", "asset_declare"]);
/** 한 요청 본문 한도(서버 함수 1.1MB와 같음) */
export const SYNC_BODY_LIMIT = 1_100_000;
const keys = (o, k) =>
  o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).sort().join() === [...k].sort().join();

const relationEnd = (end) =>
  keys(end, ["kind", "id", "week"]) &&
  ["category", "tag", "entry", "note", "cabinet"].includes(end.kind) &&
  typeof end.id === "string" &&
  [...end.id].length >= 1 &&
  [...end.id].length <= 128 &&
  !end.id.includes("\0") &&
  (end.kind === "note"
    ? typeof end.week === "string" && /^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/.test(end.week)
    : end.week === null);

function checkUniverseRelation(command) {
  const action = command?.action;
  if (!["create", "update", "delete", "restore"].includes(action)) return false;
  if (action === "create") {
    if (
      !keys(command, ["action", "from", "to", "type", "note"]) ||
      !relationEnd(command.from) ||
      !relationEnd(command.to) ||
      ["kind", "id", "week"].every((field) => command.from[field] === command.to[field])
    )
      return false;
  } else if (
    !keys(
      command,
      action === "update"
        ? ["action", "key", "baseRev", "type", "note", "swap"]
        : ["action", "key", "baseRev"],
    ) ||
    typeof command.key !== "string" ||
    !sha.test(command.key) ||
    !Number.isSafeInteger(command.baseRev) ||
    command.baseRev < 0 ||
    (action === "update" && typeof command.swap !== "boolean")
  )
    return false;
  return (
    action === "delete" ||
    action === "restore" ||
    (["related", "follow-up", "supports", "contradicts", "supersedes"].includes(command.type) &&
      typeof command.note === "string" &&
      [...command.note].length <= 200 &&
      !command.note.includes("\0"))
  );
}

export function checkSyncParams(action, p) {
  if (!p || typeof p !== "object" || Array.isArray(p) || !uuid.test(p.workspaceId)) return false;
  if (action === "pull")
    return (
      keys(p, ["workspaceId", "after", "limit"]) &&
      typeof p.after === "string" &&
      /^(0|[1-9][0-9]{0,17})$/.test(p.after) &&
      Number.isInteger(p.limit) &&
      p.limit >= 1 &&
      p.limit <= 1000
    );
  if (action === "asset_declare")
    return (
      keys(p, ["workspaceId", "objectId", "sha256", "bytes"]) &&
      uuid.test(p.objectId) &&
      sha.test(p.sha256) &&
      Number.isInteger(p.bytes) &&
      p.bytes >= 1 &&
      p.bytes <= 10 * 1024 * 1024
    );
  if (action === "push") {
    if (keys(p, ["workspaceId", "opId", "journalPlan"])) {
      const plan = p.journalPlan;
      return (
        keys(plan, ["head", "changes"]) &&
        typeof plan.head === "string" &&
        /^(0|[1-9][0-9]{0,17})$/.test(plan.head) &&
        checkSyncParams("push", { workspaceId: p.workspaceId, opId: p.opId, changes: plan.changes })
      );
    }
    if (keys(p, ["workspaceId", "opId", "memoRestore"]))
      return (
        typeof p.opId === "string" &&
        uuid.test(p.opId) &&
        typeof p.memoRestore === "string" &&
        uuid.test(p.memoRestore)
      );
    if (keys(p, ["workspaceId", "opId", "universeRelation"]))
      return typeof p.opId === "string" && uuid.test(p.opId) && checkUniverseRelation(p.universeRelation);
    if (keys(p, ["workspaceId", "opId", "memoDelete"])) {
      const command = p.memoDelete;
      return (
        typeof p.opId === "string" &&
        uuid.test(p.opId) &&
        keys(command, ["table", "key", "baseRev", "objects"]) &&
        ["week_note", "cabi_board"].includes(command.table) &&
        typeof command.key === "string" &&
        sha.test(command.key) &&
        Number.isSafeInteger(command.baseRev) &&
        command.baseRev >= 0 &&
        Array.isArray(command.objects) &&
        command.objects.length >= 1 &&
        command.objects.length <= 100 &&
        command.objects.every(
          (object) => typeof object === "string" && object.length >= 1 && object.length <= 128,
        ) &&
        new Set(command.objects).size === command.objects.length
      );
    }
    if (keys(p, ["workspaceId", "opId", "cabinetManage"]))
      return typeof p.opId === "string" && uuid.test(p.opId) && checkCabinetCommand(p.cabinetManage);
    if (keys(p, ["workspaceId", "opId", "kanbanManage"]))
      return typeof p.opId === "string" && uuid.test(p.opId) && checkKanbanCommand(p.kanbanManage);
    if (keys(p, ["workspaceId", "opId", "entryBulkState"])) {
      const command = p.entryBulkState;
      return (
        typeof p.opId === "string" &&
        uuid.test(p.opId) &&
        (keys(command, ["action", "head", "keys"]) ||
          (command?.scope === "kanban" && keys(command, ["action", "head", "keys", "scope"]))) &&
        ["complete", "reopen"].includes(command.action) &&
        typeof command.head === "string" &&
        /^(0|[1-9][0-9]{0,17})$/.test(command.head) &&
        Array.isArray(command.keys) &&
        command.keys.length >= 1 &&
        command.keys.length <= 500 &&
        command.keys.every((key) => typeof key === "string" && sha.test(key)) &&
        new Set(command.keys).size === command.keys.length
      );
    }
    if (keys(p, ["workspaceId", "opId", "entryStructure"])) {
      const command = p.entryStructure;
      const target = command?.target;
      const place = command?.action === "place";
      return (
        typeof p.opId === "string" &&
        uuid.test(p.opId) &&
        keys(
          command,
          place ? ["key", "baseRev", "head", "action", "target"] : ["key", "baseRev", "head", "action"],
        ) &&
        typeof command.key === "string" &&
        sha.test(command.key) &&
        Number.isSafeInteger(command.baseRev) &&
        command.baseRev >= 0 &&
        typeof command.head === "string" &&
        /^(0|[1-9][0-9]{0,17})$/.test(command.head) &&
        ["indent", "outdent", "up", "down", "delete", "place"].includes(command.action) &&
        (!place ||
          (keys(target, ["date", "category", "anchor", "after"]) &&
            typeof target.date === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(target.date) &&
            typeof target.category === "string" &&
            sha.test(target.category) &&
            (target.anchor === null || (typeof target.anchor === "string" && sha.test(target.anchor))) &&
            typeof target.after === "boolean"))
      );
    }
    if (keys(p, ["workspaceId", "opId", "categoryLifecycle"])) {
      const change = p.categoryLifecycle;
      return (
        typeof p.opId === "string" &&
        uuid.test(p.opId) &&
        keys(change, ["key", "action", "head", "date"]) &&
        typeof change.key === "string" &&
        sha.test(change.key) &&
        ["archive", "restart", "delete"].includes(change.action) &&
        typeof change.head === "string" &&
        /^(0|[1-9][0-9]{0,17})$/.test(change.head) &&
        typeof change.date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(change.date)
      );
    }
    if (keys(p, ["workspaceId", "opId", "categoryOrder"])) {
      const order = p.categoryOrder;
      return (
        typeof p.opId === "string" &&
        uuid.test(p.opId) &&
        keys(order, ["key", "before", "head"]) &&
        typeof order.key === "string" &&
        sha.test(order.key) &&
        (order.before === null || (typeof order.before === "string" && sha.test(order.before))) &&
        order.key !== order.before &&
        typeof order.head === "string" &&
        /^(0|[1-9][0-9]{0,17})$/.test(order.head)
      );
    }
    if (keys(p, ["workspaceId", "opId", "tagManage"])) {
      const tag = p.tagManage;
      if (
        !tag ||
        typeof p.opId !== "string" ||
        !uuid.test(p.opId) ||
        typeof tag.head !== "string" ||
        !/^(0|[1-9][0-9]{0,17})$/.test(tag.head)
      )
        return false;
      const base = ["action", "head"];
      const hasName = typeof tag.name === "string" && tag.name.length >= 1 && tag.name.length <= 20;
      const hasKey = typeof tag.key === "string" && sha.test(tag.key);
      switch (tag.action) {
        case "create":
          return hasName && keys(tag, [...base, "name"]);
        case "rename":
          return hasKey && hasName && keys(tag, [...base, "key", "name"]);
        case "move":
          return hasKey && ["up", "down"].includes(tag.direction) && keys(tag, [...base, "key", "direction"]);
        case "delete":
          return hasKey && keys(tag, [...base, "key"]);
        default:
          return false;
      }
    }
    if (keys(p, ["workspaceId", "opId", "entryTransfer"])) {
      const transfer = p.entryTransfer;
      return (
        typeof p.opId === "string" &&
        uuid.test(p.opId) &&
        keys(transfer, ["key", "baseRev", "head", "date", "mode"]) &&
        typeof transfer.key === "string" &&
        sha.test(transfer.key) &&
        Number.isSafeInteger(transfer.baseRev) &&
        transfer.baseRev >= 0 &&
        typeof transfer.head === "string" &&
        /^(0|[1-9][0-9]{0,17})$/.test(transfer.head) &&
        typeof transfer.date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(transfer.date) &&
        ["move", "copy"].includes(transfer.mode)
      );
    }
    if (keys(p, ["workspaceId", "opId", "kanbanMove"])) {
      const move = p.kanbanMove;
      return (
        typeof p.opId === "string" &&
        uuid.test(p.opId) &&
        keys(move, ["key", "baseRev", "to"]) &&
        typeof move.key === "string" &&
        sha.test(move.key) &&
        Number.isSafeInteger(move.baseRev) &&
        move.baseRev >= 0 &&
        typeof move.to === "string" &&
        [...move.to].length >= 1 &&
        [...move.to].length <= 64
      );
    }
    return (
      keys(p, ["workspaceId", "opId", "changes"]) &&
      uuid.test(p.opId) &&
      Array.isArray(p.changes) &&
      p.changes.length >= 1 &&
      p.changes.length <= 500 &&
      p.changes.every(
        (c) =>
          keys(c, ["table", "key", "baseRev", "value"]) &&
          typeof c.table === "string" &&
          /^[a-z][a-z0-9_]{0,62}$/.test(c.table) &&
          sha.test(c.key) &&
          (c.baseRev === null || (Number.isSafeInteger(c.baseRev) && c.baseRev >= 0)) &&
          (c.value === null || (typeof c.value === "object" && !Array.isArray(c.value))),
      )
    );
  }
  return false;
}

export function createWorkspaceSyncRPC({ projectRef, serviceRoleKey, fetchTransport }) {
  if (
    !isAllowedProjectRef(projectRef) ||
    !serverKeyKind(serviceRoleKey) ||
    typeof fetchTransport !== "function"
  )
    throw Error("SERVER_TRANSPORT_REQUIRED");
  const url = new URL(`https://${projectRef}.supabase.co/rest/v1/rpc/wjb_v2_workspace_sync`);
  return Object.freeze({
    async call(action, params, principal, deviceId) {
      if (
        !SYNC_ACTIONS.includes(action) ||
        !checkSyncParams(action, params) ||
        !uuid.test(principal?.userId) ||
        !uuid.test(principal?.sessionId) ||
        principal.role !== "authenticated" ||
        !uuid.test(deviceId)
      )
        throw new GatewayError("INVALID_RPC");
      const body = JSON.stringify({
        p_request: { action, params, userId: principal.userId, sessionId: principal.sessionId, deviceId },
      });
      let response;
      try {
        response = await fetchTransport(url, {
          method: "POST",
          headers: {
            ...serverKeyHeaders(serviceRoleKey),
            "content-type": "application/json",
            "cache-control": "no-store",
          },
          body,
          redirect: "error",
          signal: AbortSignal.timeout(20000),
        });
      } catch {
        throw new GatewayError("SYNC_UNAVAILABLE", 503);
      }
      if (!response.ok) {
        let code;
        try {
          const v = JSON.parse((await readLimited(response, 4096)).toString("utf8"));
          if (v.code === "P0001" && errors.has(v.message)) code = v.message;
          if (
            v.code === "23505" &&
            typeof v.message === "string" &&
            v.message.includes('"wjb_sync_tag_name"')
          )
            code = "SYNC_TAG_NAME_EXISTS";
        } catch {
          /* 알 수 없는 응답은 아래 고정 오류 */
        }
        if (code)
          throw new GatewayError(
            code,
            code === "SYNC_ACCESS_DENIED"
              ? 403
              : code === "SYNC_NOT_FOUND"
                ? 404
                : /^SYNC_INVALID/.test(code)
                  ? 400
                  : 409,
          );
        throw new GatewayError("SYNC_UNAVAILABLE", 503);
      }
      try {
        const v = JSON.parse((await readLimited(response, 1_200_000, { timeoutMs: 20000 })).toString("utf8"));
        if (!v || typeof v !== "object" || Array.isArray(v)) throw Error();
        return v;
      } catch {
        throw new GatewayError("SYNC_UNAVAILABLE", 503);
      }
    },
  });
}
