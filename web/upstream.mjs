/* global AbortSignal, URL */
import { CLOUD_TARGETS } from "../poc/v2-cloud/cloud-environment.mjs";
import { workspaceLook } from "./.vercel/generated/workspace-look.mjs";

const gateway = "/functions/v1/wjb-gateway/v2";
const metrics = ["images", "spaces", "records"];
const count = (value) => Number.isSafeInteger(value) && value >= 0;
function accountUsage(data) {
  if (
    !metrics.every(
      (key) => count(data?.used?.[key]) && (data?.limits?.[key] === null || count(data?.limits?.[key])),
    ) ||
    typeof data?.suspended !== "boolean"
  )
    throw new WebError("UNAVAILABLE", 503);
  return {
    used: Object.fromEntries(metrics.map((key) => [key, data.used[key]])),
    limits: Object.fromEntries(metrics.map((key) => [key, data.limits[key]])),
    suspended: data.suspended,
    admin: data.admin === true,
    unlimited: data.unlimited === true,
    canDeleteAccount: data.admin === false,
  };
}
const uuid = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

export class WebError extends Error {
  constructor(code, status) {
    super(code);
    this.status = status;
  }
}

export function createDevUpstream({
  projectRef,
  publicKey,
  fetch,
  now = Date.now,
  entryTransferEnabled = false,
  tagManagementEnabled = false,
  categoryOrderEnabled = false,
  categoryLifecycleEnabled = false,
  entryStructureEnabled = false,
  entryBoardToolsEnabled = false,
  kanbanManagementEnabled = false,
  cabinetManagementEnabled = false,
  memoDeletionEnabled = false,
  universeRelationEnabled = false,
  memoImagesEnabled = false,
  journalPlanningEnabled = false,
}) {
  if (
    projectRef !== CLOUD_TARGETS.development.projectRef ||
    !/^sb_publishable_[\w-]+$/.test(publicKey ?? "")
  ) {
    throw Error("DEV_AUTH_CONFIGURATION_REQUIRED");
  }
  const origin = `https://${projectRef}.supabase.co`;
  async function request(path, { body, access, method = "POST", timeoutMs = 8000 } = {}) {
    const response = await fetch(new URL(path, origin), {
      method,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        apikey: publicKey,
        ...(access ? { authorization: `Bearer ${access}` } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const value = response.status === 204 ? null : await response.json().catch(() => null);
    return { status: response.status, value };
  }
  function tokens({ status, value }, failure) {
    if ([400, 401, 403, 404, 422].includes(status)) throw new WebError(failure, 401);
    if (status === 429) throw new WebError("TRY_LATER", 429);
    if (
      status !== 200 ||
      !uuid.test(value?.user?.id) ||
      typeof value.user.email !== "string" ||
      typeof value.access_token !== "string" ||
      typeof value.refresh_token !== "string" ||
      !Number.isFinite(value.expires_in) ||
      value.expires_in <= 0
    )
      throw new WebError("UNAVAILABLE", 503);
    return {
      accountId: value.user.id.toLowerCase(),
      email: value.user.email,
      access: value.access_token,
      refresh: value.refresh_token,
      accessUntil: now() + value.expires_in * 1000,
    };
  }
  function gatewayValue({ status, value }) {
    if ([401, 403].includes(status)) throw new WebError("SIGN_IN_REQUIRED", 401);
    if (status !== 200 || !value || typeof value !== "object") throw new WebError("UNAVAILABLE", 503);
    return value;
  }
  async function workspaceCall(session, action, params) {
    const result = await request(gateway + action, {
      access: session.access,
      body: { deviceId: session.deviceId, params },
    });
    if (result.status === 404) throw new WebError("SPACE_NOT_FOUND", 404);
    if (result.value?.error === "ACCOUNT_SUSPENDED") throw new WebError("READ_ONLY", 403);
    if (
      params.kanbanMove ||
      params.kanbanManage ||
      params.cabinetManage ||
      params.memoDelete ||
      params.memoRestore ||
      params.journalPlan ||
      params.universeRelation ||
      params.entryTransfer ||
      params.tagManage ||
      params.categoryOrder ||
      params.categoryLifecycle ||
      params.entryStructure ||
      params.entryBulkState ||
      [
        "weekly_summary",
        "app_meta",
        "category",
        "entry_item",
        "day_mark",
        "cabi_note",
        "note_asset",
        "cabi_asset",
      ].includes(params.changes?.[0]?.table)
    ) {
      if (["SYNC_LIMIT", "QUOTA_ACCOUNT_RECORDS", "QUOTA_PROJECT"].includes(result.value?.error))
        throw new WebError("SPACE_LIMIT", 409);
      if (result.value?.error === "SYNC_INVALID_CHANGE") throw new WebError("SPACE_CHANGED", 409);
    }
    if (result.value?.error === "SYNC_TAG_NAME_EXISTS") throw new WebError("TAG_NAME_EXISTS", 409);
    if (result.value?.error === "SYNC_MEMO_DELETE_CONFLICT") throw new WebError("MEMO_BOARD_CONFLICT", 409);
    if (result.value?.error === "SYNC_ASSET_NOT_READY") throw new WebError("MEMO_IMAGE_NOT_READY", 409);
    if (result.status === 409) throw new WebError("SPACE_CHANGED", 409);
    return gatewayValue(result);
  }
  async function adminCall(session, action, params) {
    const response = await request(gateway + "/account/" + action, {
      access: session.access,
      body: { deviceId: session.deviceId, params },
      timeoutMs: 25000,
    });
    const code = response.value?.error;
    if (code === "ACCOUNT_NOT_ADMIN") throw new WebError("ADMIN_REQUIRED", 403);
    if (code === "ACCOUNT_ADMIN_FIXED") throw new WebError("ACCOUNT_DELETE_FORBIDDEN", 403);
    if (code === "ACCOUNT_INVALID_REQUEST" || code === "INVALID_RPC")
      throw new WebError("INVALID_REQUEST", 400);
    if (code === "ACCOUNT_NOT_FOUND") throw new WebError("ACCOUNT_NOT_FOUND", 404);
    return gatewayValue(response);
  }
  async function lifecycle({ access, deviceId }, action, params) {
    const result = await request(`${gateway}/lifecycle/${action}`, {
      access,
      body: { deviceId, params },
      timeoutMs: 35000,
    });
    if (result.status === 404 && result.value?.error === "LIFE_NOT_FOUND")
      throw new WebError("SPACE_NOT_FOUND", 404);
    if (result.status === 403 && result.value?.error === "ACCOUNT_ADMIN_FIXED")
      throw new WebError("ACCOUNT_DELETE_FORBIDDEN", 403);
    if (result.status === 404 && result.value?.error === "ACCOUNT_NOT_FOUND")
      throw new WebError("SIGN_IN_REQUIRED", 401);
    return gatewayValue(result);
  }
  return {
    entryTransferEnabled,
    tagManagementEnabled,
    categoryOrderEnabled,
    categoryLifecycleEnabled,
    entryStructureEnabled,
    entryBoardToolsEnabled,
    kanbanManagementEnabled,
    cabinetManagementEnabled,
    memoDeletionEnabled,
    universeRelationEnabled,
    memoImageOrigin: memoImagesEnabled ? origin : null,
    journalPlanningEnabled,
    async spaceCreation({ access, deviceId }, jobId, action, params) {
      const result = await request(`${gateway}/migrations/${jobId}/${action}`, {
        access,
        body: { deviceId, params },
      });
      const code = result.value?.error;
      if (result.status === 409) {
        if (code === "MIGRATION_UPLOAD_NOT_FOUND" && action === "upload_status")
          throw new WebError("SPACE_CREATION_NOT_STARTED", 409);
        if (
          ["QUOTA_ACCOUNT_SPACES", "QUOTA_ACCOUNT_RECORDS", "QUOTA_PROJECT", "MIGRATION_LIMIT"].includes(code)
        )
          throw new WebError("SPACE_LIMIT", 409);
        if (
          ["MIGRATION_PUBLISH_BUSY", "MIGRATION_PUBLISH_FENCED", "MIGRATION_UPLOAD_NOT_FOUND"].includes(code)
        )
          throw new WebError("SPACE_CREATION_PENDING", 409);
        if (["MIGRATION_IDEMPOTENCY_MISMATCH", "MIGRATION_OPERATION_CHANGED"].includes(code))
          throw new WebError("SPACE_REQUEST_CHANGED", 409);
        if (code === "MIGRATION_CANCELED") throw new WebError("SPACE_CREATION_CLOSED", 409);
        if (code === "ACCOUNT_SUSPENDED") throw new WebError("READ_ONLY", 403);
      }
      return gatewayValue(result);
    },
    async send(email) {
      // The provider can return different delivery statuses for registered addresses.
      await request("/auth/v1/otp", { body: { email, create_user: false } });
    },
    async verify(email, code) {
      return tokens(
        await request("/auth/v1/verify", { body: { type: "email", email, token: code } }),
        "CODE_REJECTED",
      );
    },
    async refresh(refresh) {
      return tokens(
        await request("/auth/v1/token?grant_type=refresh_token", { body: { refresh_token: refresh } }),
        "SIGN_IN_REQUIRED",
      );
    },
    async check(session) {
      const value = gatewayValue(await request(gateway + "/me", { method: "GET", access: session.access }));
      if (
        value.accountId !== session.accountId ||
        value.sessionActive !== true ||
        value.project !== "development"
      ) {
        throw new WebError("SIGN_IN_REQUIRED", 401);
      }
    },
    async register(access, deviceId) {
      const result = await request(gateway + "/devices", { access, body: { deviceId } });
      if (["DEVICE_LIMIT", "DEVICE_REVOKED"].includes(result.value?.error)) {
        throw new WebError(result.value.error, 409);
      }
      const value = gatewayValue(result);
      if (value.registered !== true || value.deviceId !== deviceId) throw new WebError("UNAVAILABLE", 503);
    },
    async list({ access, deviceId }) {
      const value = gatewayValue(
        await request(gateway + "/read/list", { access, body: { deviceId, params: {} } }),
      );
      if (!Array.isArray(value.workspaces)) throw new WebError("UNAVAILABLE", 503);
      return value.workspaces
        .filter((space) => uuid.test(space.workspaceId))
        .map((space) => ({ id: space.workspaceId, ...workspaceLook(space.workspace) }));
    },
    async accountUsage(session) {
      return accountUsage(await workspaceCall(session, "/account/usage", {}));
    },
    async adminOverview(session) {
      const usage = await workspaceCall(session, "/account/usage", {});
      if (usage.admin !== true) throw new WebError("ADMIN_REQUIRED", 403);
      const project = {};
      for (const key of ["images", "imagesLimit", "db", "dbLimit"]) {
        if (!count(usage.project?.[key])) throw new WebError("UNAVAILABLE", 503);
        project[key] = usage.project[key];
      }
      const data = await adminCall(session, "admin_list", {});
      if (!Array.isArray(data.accounts)) throw new WebError("UNAVAILABLE", 503);
      const accounts = data.accounts.map((account) => {
        if (!uuid.test(account?.userId) || (account.email !== null && typeof account.email !== "string"))
          throw new WebError("UNAVAILABLE", 503);
        return {
          ...accountUsage(account),
          userId: account.userId,
          email: account.email,
          custom: account.custom === true,
        };
      });
      return { project, accounts };
    },
    async adminRegister(session, email) {
      const result = await adminCall(session, "admin_invite", { email });
      if (result.invited !== true) throw new WebError("UNAVAILABLE", 503);
      return { registered: true, created: result.created === true };
    },
    async adminSet(session, payload) {
      await adminCall(session, "admin_set", payload);
      return { saved: true };
    },
    async adminDelete(session, userId) {
      const result = await lifecycle(session, "delete_account", { userId });
      if (result.userId !== userId || result.state !== "purging") throw new WebError("UNAVAILABLE", 503);
      return { removed: true };
    },
    async deleteSpace(session, workspaceId) {
      const result = await lifecycle(session, "delete_space", { workspaceId });
      if (result.workspaceId !== workspaceId || !["purging", "deleted"].includes(result.state))
        throw new WebError("UNAVAILABLE", 503);
    },
    async deleteAccount(session) {
      const result = await lifecycle(session, "delete_account", {});
      if (result.userId !== session.accountId || result.state !== "purging")
        throw new WebError("UNAVAILABLE", 503);
    },
    header: (session, workspaceId) => workspaceCall(session, "/read/header", { workspaceId }),
    records: (session, workspaceId, manifestHash, after, limit = 500) =>
      workspaceCall(session, "/read/records", { workspaceId, manifestHash, after, limit }),
    pull: (session, workspaceId, after, limit = 500) =>
      workspaceCall(session, "/sync/pull", { workspaceId, after, limit }),
    async readAsset(session, workspaceId, objectId, signal) {
      const response = await fetch(
        new URL(`${gateway}/workspaces/${workspaceId}/assets/${objectId}/content`, origin),
        {
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
          headers: {
            apikey: publicKey,
            authorization: `Bearer ${session.access}`,
            "x-wjb-device-id": session.deviceId,
            "x-wjb-generation": "1",
          },
        },
      );
      if (
        response.status === 200 &&
        response.body &&
        response.headers.get("content-type") === "application/octet-stream"
      ) {
        return response;
      }
      await response.body?.cancel();
      if (response.status === 401) throw new WebError("SIGN_IN_REQUIRED", 401);
      if ([403, 404, 409].includes(response.status)) throw new WebError("ASSET_NOT_FOUND", 404);
      throw new WebError("WORKSPACE_UNAVAILABLE", 503);
    },
    async grantMemoImage(session, params) {
      const result = await request(gateway + "/memo-image/grant", {
        access: session.access,
        body: { deviceId: session.deviceId, params },
        timeoutMs: 25000,
      });
      if (result.status === 404) throw new WebError("MEMO_IMAGE_UNAVAILABLE", 503);
      if (result.value?.error === "ACCOUNT_SUSPENDED") throw new WebError("READ_ONLY", 403);
      if (["UPLOAD_EXPIRED", "ASSET_CANCELED", "CLEANUP_PENDING"].includes(result.value?.error))
        throw new WebError("MEMO_IMAGE_NOT_READY", 409);
      if (result.status === 409 || result.status === 413) throw new WebError("MEMO_IMAGE_LIMIT", 409);
      const data = gatewayValue(result);
      if (
        typeof data.upload !== "string" ||
        !/^[A-Za-z0-9_-]{40,9000}$/.test(data.upload) ||
        typeof data.ready !== "boolean"
      )
        throw new WebError("MEMO_IMAGE_UNAVAILABLE", 503);
      return { ...data, url: origin + gateway + "/memo-image/content" };
    },
    pushEntry: (session, workspaceId, opId, key, baseRev, value) =>
      workspaceCall(session, "/sync/push", {
        workspaceId,
        opId,
        changes: [{ table: "entry_item", key, baseRev, value }],
      }),
    pushChanges: (session, workspaceId, opId, changes) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, changes }),
    moveCard: (session, workspaceId, opId, key, baseRev, to) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, kanbanMove: { key, baseRev, to } }),
    transferEntry: (session, workspaceId, opId, entryTransfer) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, entryTransfer }),
    manageTag: (session, workspaceId, opId, tagManage) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, tagManage }),
    reorderCategories: (session, workspaceId, opId, categoryOrder) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, categoryOrder }),
    changeCategoryLifecycle: (session, workspaceId, opId, categoryLifecycle) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, categoryLifecycle }),
    changeEntryStructure: (session, workspaceId, opId, entryStructure) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, entryStructure }),
    changeEntryBulkState: (session, workspaceId, opId, entryBulkState) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, entryBulkState }),
    manageCabinet: (session, workspaceId, opId, cabinetManage) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, cabinetManage }),
    deleteMemoObjects: (session, workspaceId, opId, memoDelete) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, memoDelete }),
    restoreMemoObjects: (session, workspaceId, opId, memoRestore) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, memoRestore }),
    applyJournalPlan: (session, workspaceId, opId, journalPlan) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, journalPlan }),
    manageUniverseRelation: (session, workspaceId, opId, universeRelation) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, universeRelation }),
    manageKanban: (session, workspaceId, opId, kanbanManage) =>
      workspaceCall(session, "/sync/push", { workspaceId, opId, kanbanManage }),
    async logout(access) {
      await request("/auth/v1/logout?scope=local", { access });
    },
  };
}
