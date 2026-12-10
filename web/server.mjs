/* global AbortController, Buffer, URL, fetch, process */
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { pathToFileURL } from "node:url";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import categoryColors from "../src/shared/category-colors.json" with { type: "json" };
import { createDevUpstream, WebError } from "./upstream.mjs";
import { connectWebDatabase, createSessionStore } from "./session-store.mjs";
import { pageFor } from "./pages.mjs";
import { createWorkspaceAccess, workspaceIdPattern, workspaceViews } from "./workspace.mjs";
import { workspaceSprite } from "./.vercel/generated/workspace-look.mjs";
import { createSpace } from "./create-space.mjs";
import { checkAccountParams } from "./.vercel/generated/account-validation.mjs";

const { version: appVersion, desktopVersion } = JSON.parse(
  readFileSync(new URL("./.vercel/generated/release.json", import.meta.url), "utf8"),
);
const termsVersion = "web-dev-2026-11-27";
const challengeAge = 60 * 60;
const sessionAge = 12 * 60 * 60;
const deviceAge = 365 * 24 * 60 * 60;
const jsonLimit = 2048;
const cookieNames = {
  challenge: "__Host-wjb_challenge",
  session: "__Host-wjb_session",
  device: "__Host-wjb_device",
};
const nonce = () => randomBytes(32).toString("base64url");
const pagePolicy =
  "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const assets = new Map(
  [
    ["/assets/style.css", ["text/css; charset=utf-8", "./public/style.css"]],
    ["/assets/web-design.css", ["text/css; charset=utf-8", "./public/web-design.css"]],
    ["/assets/theme-early.js", ["text/javascript; charset=utf-8", "./.vercel/generated/theme-early.js"]],
    ["/assets/web-preferences.js", ["text/javascript; charset=utf-8", "./public/web-preferences.js"]],
    ["/assets/web-settings.js", ["text/javascript; charset=utf-8", "./public/web-settings.js"]],
    ["/assets/admin-settings.js", ["text/javascript; charset=utf-8", "./public/admin-settings.js"]],
    ["/assets/panel-resize.js", ["text/javascript; charset=utf-8", "./public/panel-resize.js"]],
    ["/assets/rail-width.js", ["text/javascript; charset=utf-8", "./public/rail-width.js"]],
    ["/assets/cabi-note-editor.js", ["text/javascript; charset=utf-8", "./public/cabi-note-editor.js"]],
    ["/assets/progress-summary.js", ["text/javascript; charset=utf-8", "./public/progress-summary.js"]],
    ["/assets/app.js", ["text/javascript; charset=utf-8", "./public/app.js"]],
    ["/assets/add-work.js", ["text/javascript; charset=utf-8", "./public/add-work.js"]],
    ["/assets/workspace.js", ["text/javascript; charset=utf-8", "./public/workspace.js"]],
    ["/assets/materials.js", ["text/javascript; charset=utf-8", "./public/materials.js"]],
    ["/assets/note-anchor.js", ["text/javascript; charset=utf-8", "./public/note-anchor.js"]],
    ["/assets/universe.js", ["text/javascript; charset=utf-8", "./public/universe.js"]],
    ["/assets/universe-edit.js", ["text/javascript; charset=utf-8", "./public/universe-edit.js"]],
    ["/assets/universe-map.js", ["text/javascript; charset=utf-8", "./public/universe-map.js"]],
    ["/assets/universe-data.js", ["text/javascript; charset=utf-8", "./.vercel/generated/universe-data.js"]],
    ["/assets/search.js", ["text/javascript; charset=utf-8", "./public/search.js"]],
    ["/assets/search-data.js", ["text/javascript; charset=utf-8", "./.vercel/generated/search-data.js"]],
    ["/assets/kanban.js", ["text/javascript; charset=utf-8", "./public/kanban.js"]],
    ["/assets/kanban-tools.js", ["text/javascript; charset=utf-8", "./public/kanban-tools.js"]],
    ["/assets/cabinet-tools.js", ["text/javascript; charset=utf-8", "./public/cabinet-tools.js"]],
    ["/assets/sync-save.js", ["text/javascript; charset=utf-8", "./public/sync-save.js"]],
    ["/assets/status-tone.js", ["text/javascript; charset=utf-8", "./public/status-tone.js"]],
    ["/assets/web-icons.js", ["text/javascript; charset=utf-8", "./web-icons.mjs"]],
    ["/assets/date-echo.js", ["text/javascript; charset=utf-8", "./public/date-echo.js"]],
    ["/assets/web-back.js", ["text/javascript; charset=utf-8", "./public/web-back.js"]],
    ["/assets/otp-input.js", ["text/javascript; charset=utf-8", "./public/otp-input.js"]],
    ["/assets/kanban-data.js", ["text/javascript; charset=utf-8", "./.vercel/generated/kanban-data.js"]],
    ["/assets/journal-export.js", ["text/javascript; charset=utf-8", "./public/journal-export.js"]],
    ["/assets/weekly-summary.js", ["text/javascript; charset=utf-8", "./public/weekly-summary.js"]],
    ["/assets/space-display.js", ["text/javascript; charset=utf-8", "./public/space-display.js"]],
    ["/assets/workspace-settings.js", ["text/javascript; charset=utf-8", "./public/workspace-settings.js"]],
    ["/assets/calendar-settings.js", ["text/javascript; charset=utf-8", "./public/calendar-settings.js"]],
    ["/assets/delete-confirm.js", ["text/javascript; charset=utf-8", "./public/delete-confirm.js"]],
    ["/assets/quick-entry.js", ["text/javascript; charset=utf-8", "./public/quick-entry.js"]],
    ["/assets/entry-transfer.js", ["text/javascript; charset=utf-8", "./public/entry-transfer.js"]],
    ["/assets/entry-structure.js", ["text/javascript; charset=utf-8", "./public/entry-structure.js"]],
    ["/assets/entry-history.js", ["text/javascript; charset=utf-8", "./public/entry-history.js"]],
    ["/assets/board-columns.js", ["text/javascript; charset=utf-8", "./public/board-columns.js"]],
    ["/assets/board-drag.js", ["text/javascript; charset=utf-8", "./public/board-drag.js"]],
    ["/assets/board-menu.js", ["text/javascript; charset=utf-8", "./public/board-menu.js"]],
    ["/assets/evidence-pack.js", ["text/javascript; charset=utf-8", "./public/evidence-pack.js"]],
    ["/assets/entry-bulk.js", ["text/javascript; charset=utf-8", "./public/entry-bulk.js"]],
    ["/assets/day-mark.js", ["text/javascript; charset=utf-8", "./public/day-mark.js"]],
    ["/assets/calendar-data.js", ["text/javascript; charset=utf-8", "./.vercel/generated/calendar-data.js"]],
    ["/assets/cabinet-data.js", ["text/javascript; charset=utf-8", "./.vercel/generated/cabinet-data.js"]],
    ["/assets/note-edge.js", ["text/javascript; charset=utf-8", "./.vercel/generated/note-edge.js"]],
    ["/assets/category-settings.js", ["text/javascript; charset=utf-8", "./public/category-settings.js"]],
    ["/assets/category-order.js", ["text/javascript; charset=utf-8", "./public/category-order.js"]],
    ["/assets/category-lifecycle.js", ["text/javascript; charset=utf-8", "./public/category-lifecycle.js"]],
    ["/assets/tag-filter.js", ["text/javascript; charset=utf-8", "./public/tag-filter.js"]],
    ["/assets/tag-management.js", ["text/javascript; charset=utf-8", "./public/tag-management.js"]],
    ["/assets/new-space.js", ["text/javascript; charset=utf-8", "./public/new-space.js"]],
    ["/assets/cabi-markdown.js", ["text/javascript; charset=utf-8", "./.vercel/generated/cabi-markdown.js"]],
    ["/assets/cabi-document.css", ["text/css; charset=utf-8", "./.vercel/generated/cabi-document.css"]],
    ["/assets/memo-document.js", ["text/javascript; charset=utf-8", "./.vercel/generated/memo-document.js"]],
    ["/assets/memo-export.js", ["text/javascript; charset=utf-8", "./.vercel/generated/memo-export.js"]],
    [
      "/assets/note-image-data.js",
      ["text/javascript; charset=utf-8", "./.vercel/generated/note-image-data.js"],
    ],
    ["/assets/note-image-view.js", ["text/javascript; charset=utf-8", "./public/note-image-view.js"]],
    [
      "/assets/memo-image-data.js",
      ["text/javascript; charset=utf-8", "./.vercel/generated/memo-image-data.js"],
    ],
    ["/assets/memo-image-upload.js", ["text/javascript; charset=utf-8", "./public/memo-image-upload.js"]],
    ["/assets/journal-plan.js", ["text/javascript; charset=utf-8", "./public/journal-plan.js"]],
    ["/assets/knowledge-plan.js", ["text/javascript; charset=utf-8", "./public/knowledge-plan.js"]],
    ["/assets/universe-spaces.js", ["text/javascript; charset=utf-8", "./public/universe-spaces.js"]],
    [
      "/assets/context-menu-policy.js",
      ["text/javascript; charset=utf-8", "./.vercel/generated/context-menu-policy.js"],
    ],
    ["/assets/memo-markdown.js", ["text/javascript; charset=utf-8", "./.vercel/generated/memo-markdown.js"]],
    [
      "/assets/memo-export-controls.js",
      ["text/javascript; charset=utf-8", "./public/memo-export-controls.js"],
    ],
    ["/assets/memo-document.css", ["text/css; charset=utf-8", "../src/ui/note/prosemirror.css"]],
    ["/assets/workbench.css", ["text/css; charset=utf-8", "./public/workbench.css"]],
    ["/assets/workspace.css", ["text/css; charset=utf-8", "./public/workspace.css"]],
    ["/assets/workspace-theme.css", ["text/css; charset=utf-8", "./public/desktop-tokens.css"]],
    ["/assets/gowun-dodum.woff2", ["font/woff2", "../src/shared/fonts/GowunDodum-Regular.woff2"]],
    ["/assets/sanbonjini-m1.svg", ["image/svg+xml", "../src/shared/brand/sanbonjini/m1-en-color.svg"]],
    ["/assets/sanbonjini-m1-dark.svg", ["image/svg+xml", "../src/shared/brand/sanbonjini/m1-en-reverse.svg"]],
    [
      "/assets/fluent-emoji-license.txt",
      ["text/plain; charset=utf-8", "../public/licenses/FluentEmoji-MIT.txt"],
    ],
    [
      "/assets/gowun-dodum-license.txt",
      ["text/plain; charset=utf-8", "../public/licenses/GowunDodum-OFL-1.1.txt"],
    ],
    [
      "/assets/pretendard-variable.woff2",
      ["font/woff2", "./node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2"],
    ],
    [
      "/assets/pretendard-license.txt",
      ["text/plain; charset=utf-8", "../public/licenses/Pretendard-OFL-1.1.txt"],
    ],
    ["/assets/tiptap-license.txt", ["text/plain; charset=utf-8", "./node_modules/@tiptap/core/LICENSE.md"]],
    [
      "/assets/prosemirror-license.txt",
      ["text/plain; charset=utf-8", "./node_modules/prosemirror-model/LICENSE"],
    ],
    ["/assets/exceljs-license.txt", ["text/plain; charset=utf-8", "./node_modules/exceljs/LICENSE"]],
    ["/assets/sqljs-license.txt", ["text/plain; charset=utf-8", "./node_modules/sql.js/LICENSE"]],
    ["/assets/date-fns-license.txt", ["text/plain; charset=utf-8", "./node_modules/date-fns/LICENSE.md"]],
    ["/assets/icon.svg", ["image/svg+xml", "../site/icon.svg"]],
    ["/assets/wordmark.svg", ["image/svg+xml", "../site/wordmark.svg"]],
  ].map(([route, [type, path]]) => [route, { type, body: readFileSync(new URL(path, import.meta.url)) }]),
);
assets.set("/assets/wordmark-dark.svg", {
  type: "image/svg+xml",
  body: assets
    .get("/assets/wordmark.svg")
    .body.toString("utf8")
    .replace('fill="currentColor"', 'fill="#f0efec"'),
});
assets.set("/assets/workspace-palette.css", {
  type: "text/css; charset=utf-8",
  body: Object.entries(categoryColors)
    .flatMap(([key, { light, dark }]) => [
      `[data-work-color="${key}"]{--work-color:${light}}`,
      `:root[data-theme="dark"] [data-work-color="${key}"]{--work-color:${dark}}`,
    ])
    .join("\n"),
});
assets.set("/assets/workspace-icons.svg", { type: "image/svg+xml", body: workspaceSprite });
const exportAssets = new Map([
  ["/assets/cabi-document.js", "./.vercel/generated/cabi-document.js"],
  ["/assets/universe-scene.js", "./.vercel/generated/universe-scene.js"],
  ["/assets/export-worker.js", "./.vercel/generated/export-worker.js"],
  ["/assets/export-excel.js", "./.vercel/generated/export-excel.js"],
  ["/assets/summary-data.js", "./.vercel/generated/summary-data.js"],
  ["/assets/important-data.js", "./.vercel/generated/important-data.js"],
  ["/assets/category-data.js", "./.vercel/generated/category-data.js"],
  ["/assets/entry-links.js", "./.vercel/generated/entry-links.js"],
  ["/assets/tag-data.js", "./.vercel/generated/tag-data.js"],
  ["/assets/sync-key.js", "./.vercel/generated/sync-key.js"],
]);

function cookie(prefix, value = "", age = 0) {
  return `${cookieNames[prefix]}=${value}; Max-Age=${age}; Path=/; Secure; HttpOnly; SameSite=Lax`;
}
function readCookie(request, prefix) {
  const name = cookieNames[prefix] + "=";
  const value = request.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(name))
    ?.slice(name.length);
  return /^[\w-]{43}$/.test(value ?? "") ? value : null;
}
function browserDevice(account, browser) {
  const bytes = createHash("sha256").update(account).update(":").update(browser).digest();
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.subarray(0, 16).toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
function normalizeEmail(email) {
  if (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw new WebError("INVALID_EMAIL", 400);
  }
  return email.trim().toLowerCase();
}

function exactLength(expected) {
  let bytes = 0;
  return new Transform({
    transform(chunk, _, next) {
      bytes += chunk.length;
      if (bytes > expected) return next(new Error("ASSET_LENGTH_MISMATCH"));
      next(null, chunk);
    },
    flush(next) {
      next(bytes === expected ? null : new Error("ASSET_LENGTH_MISMATCH"));
    },
  });
}
async function readJson(request, limit = jsonLimit) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] ?? ""))
    throw new WebError("INVALID_REQUEST", 415);
  if (Number(request.headers["content-length"]) > limit) throw new WebError("INVALID_REQUEST", 413);

  let body;
  try {
    body = request.body; // The Vercel Node.js helper may already have read the stream.
  } catch {
    throw new WebError("INVALID_REQUEST", 400);
  }
  if (body === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > limit) throw new WebError("INVALID_REQUEST", 413);
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks);
  }

  const raw = Buffer.isBuffer(body) || typeof body === "string" ? body : JSON.stringify(body);
  if (Buffer.byteLength(raw) > limit) throw new WebError("INVALID_REQUEST", 413);
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new WebError("INVALID_REQUEST", 400);
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WebError("INVALID_REQUEST", 400);
  return value;
}

export function createWebHandler({
  origin,
  publicOrigin,
  upstream,
  store,
  now = Date.now,
  revision = "local",
  openBeta = false,
  vercel = false,
  workspaceArchiveEnabled = false,
  workspaceKey = randomBytes(32),
}) {
  const workspaces = createWorkspaceAccess(upstream, workspaceKey);
  const workspaceApi = new RegExp(
    `^/api/spaces/(${workspaceIdPattern})/(header|records|changes|entries|category-create|category|category-order|category-lifecycle|tags|text|state|entry-history|move|kanban-manage|cabinet-manage|cabi-note|cabi-note-order|memo-board|memo-image-grant|memo-image-commit|cabi-note-manage|transfer|entry-structure|entry-bulk-state|day-mark|calendar|summary|appearance|universe-edit|journal-plan|archive|restore|delete)$`,
  );
  const noteImageApi = new RegExp(`^/api/spaces/(${workspaceIdPattern})/note-image/([a-zA-Z0-9_-]{50,512})$`);
  const workspacePage = new RegExp(`^/app/(${workspaceIdPattern})/(${workspaceViews})$`);
  const originsByHost = new Map();
  for (const value of publicOrigin === undefined ? [origin] : [origin, publicOrigin]) {
    const parsed = new URL(value);
    if (
      value !== parsed.origin ||
      !["https:", "http:"].includes(parsed.protocol) ||
      (parsed.protocol === "http:" && !["localhost", "127.0.0.1"].includes(parsed.hostname))
    ) {
      throw Error("DEV_WEB_ORIGIN_REQUIRED");
    }
    originsByHost.set(parsed.host, value);
  }

  const json = (res, status, body) => {
    res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
  };
  const redirect = (res, location) => res.writeHead(303, { location }).end();
  const revoke = async (access) => upstream.logout(access).catch(() => undefined);
  const limit = async (prefix, id, seconds, maximum) => {
    if ((await store.limit(prefix, id, seconds)) > maximum) throw new WebError("TRY_LATER", 429);
  };
  const activeSession = (session) =>
    session && session.value.expiresAt > now() && session.value.termsVersion === termsVersion;
  async function loadSession(key) {
    const current = key && (await store.getSession(key));
    if (!activeSession(current)) throw new WebError("SIGN_IN_REQUIRED", 401);
    return current;
  }
  async function sessionFor(key) {
    const current = await loadSession(key);
    if (current.value.accessUntil > now() + 30000) return current;
    const lock = nonce();
    if (!(await store.claimRefresh(key, current.generation, lock))) {
      const latest = await loadSession(key);
      if (latest.value.accessUntil > now() + 30000) return latest;
      if (await store.expireRefresh(key, latest.generation)) throw new WebError("SIGN_IN_REQUIRED", 401);
      throw new WebError("RETRY_SESSION", 503);
    }

    let next;
    try {
      next = await upstream.refresh(current.value.refresh);
      if (next.accountId !== current.value.accountId) throw new WebError("SIGN_IN_REQUIRED", 401);
      const session = await store.finishRefresh(key, current.generation, lock, { ...current.value, ...next });
      if (session) return session;
    } catch {
      // A timeout may have consumed the provider's refresh token.
      // Remove this generation so another instance never replays the token.
      await store.dropSession(key, current.generation).catch(() => undefined);
    }
    if (next) await revoke(next.access);
    throw new WebError("SIGN_IN_REQUIRED", 401);
  }

  async function withSession(key, run, { selfDelete = false } = {}) {
    const session = await sessionFor(key);
    let result;
    try {
      result = await run(session.value);
    } catch (error) {
      if (error.status === 401) {
        const removed = await store.dropSession(key, session.generation);
        if (!removed && activeSession(await store.getSession(key))) throw new WebError("RETRY_SESSION", 503);
      }
      throw error;
    }
    if (!selfDelete) {
      const present = await loadSession(key);
      if (present.value.accountId !== session.value.accountId) throw new WebError("SIGN_IN_REQUIRED", 401);
    }
    return result;
  }
  function confirmDeletion(payload, expected, normalize = (value) => value.trim()) {
    if (
      Object.keys(payload).length !== 1 ||
      typeof payload.confirmation !== "string" ||
      normalize(payload.confirmation) !== normalize(expected)
    )
      throw new WebError("CONFIRMATION_REQUIRED", 400);
  }

  async function deleteSpace(session, id, payload) {
    const space = (await upstream.list(session)).find((item) => item.id === id);
    if (!space) throw new WebError("SPACE_NOT_FOUND", 404);
    confirmDeletion(payload, space.name);
    await upstream.deleteSpace(session, id);
    return { removed: true };
  }

  async function archiveSpace(session, id, archived) {
    if (!workspaceArchiveEnabled) throw new WebError("SPACE_ARCHIVE_UNAVAILABLE", 503);
    if (!(await upstream.list(session)).some((item) => item.id === id))
      throw new WebError("SPACE_NOT_FOUND", 404);
    await store.setSpaceArchive(session.accountId, id, archived);
    return { archived };
  }

  async function deleteAccount(request, res, key) {
    const payload = await readJson(request);
    // Auth cleanup can remove the session row before the gateway returns.
    const accountId = await withSession(
      key,
      async (session) => {
        confirmDeletion(payload, session.email, (value) => value.trim().toLowerCase());
        await upstream.deleteAccount(session);
        return session.accountId;
      },
      { selfDelete: true },
    );
    res.setHeader("set-cookie", [cookie("session"), cookie("challenge")]);
    await store.dropAccountSessions(accountId);
    return json(res, 200, { removed: true });
  }

  async function sendNoteImage(res, key, id, token) {
    const abort = new AbortController();
    res.once("close", () => abort.abort());
    try {
      const { response, bytes, mime } = await withSession(key, (session) =>
        workspaces.noteImage(session, id, token, abort.signal),
      );
      const source = Readable.fromWeb(response.body);
      res.writeHead(200, { "content-type": mime, "cross-origin-resource-policy": "same-origin" });
      await pipeline(source, exactLength(bytes), res);
    } finally {
      abort.abort();
    }
  }

  async function sendCode(request, res) {
    const { email, agreed, version } = await readJson(request);
    const address = normalizeEmail(email);
    if (agreed !== true || version !== termsVersion) throw new WebError("CONSENT_REQUIRED", 400);
    // Vercel supplies this header at its edge. Direct Node requests use the socket address.
    const clientIp = vercel ? request.headers["x-vercel-forwarded-for"] : request.socket.remoteAddress;
    if (typeof clientIp !== "string" || !isIP(clientIp)) throw new WebError("UNAVAILABLE", 503);
    await limit("otp-source", clientIp, 3600, 8);
    // Return the same response for known and unknown addresses, even when the address limit is reached.
    if ((await store.limit("otp-email", address, 900)) <= 3) {
      // Only provider calls spend the delivery budget shared with desktop sign-in.
      await limit("otp-global", "all", 3600, 20);
      await upstream.send(address);
    }
    const previous = readCookie(request, "challenge");
    if (previous) await store.takeChallenge(previous);
    const id = nonce();
    await store.putChallenge(id, { email: address, termsVersion }, challengeAge);
    res.setHeader("set-cookie", cookie("challenge", id, challengeAge));
    return json(res, 202, { sent: true });
  }
  async function verifyCode(request, res) {
    const { code } = await readJson(request);
    if (typeof code !== "string" || !/^\d{8}$/.test(code)) throw new WebError("CODE_REJECTED", 400);
    const id = readCookie(request, "challenge");
    const challenge = id && (await store.getChallenge(id));
    if (!challenge || challenge.termsVersion !== termsVersion) throw new WebError("CODE_REJECTED", 400);
    await limit("otp-verify", challenge.email, 900, 8);
    await limit("otp-verify-global", "all", 900, 90);
    const tokens = await upstream.verify(challenge.email, code);
    try {
      if (!(await store.takeChallenge(id)) || normalizeEmail(tokens.email) !== challenge.email) {
        throw new WebError("CODE_REJECTED", 400);
      }
      await upstream.check(tokens);
      const browser = readCookie(request, "device") ?? id;
      const deviceId = browserDevice(tokens.accountId, browser);
      await upstream.register(tokens.access, deviceId);
      const key = nonce();
      await store.saveLogin(
        key,
        { ...tokens, deviceId, termsVersion, expiresAt: now() + sessionAge * 1000 },
        sessionAge,
      );
      res.setHeader("set-cookie", [
        cookie("challenge"),
        cookie("session", key, sessionAge),
        cookie("device", browser, deviceAge),
      ]);
      return json(res, 200, { signedIn: true });
    } catch (error) {
      await revoke(tokens.access);
      throw error;
    }
  }
  async function logout(request, res, key) {
    await readJson(request);
    const session = key && (await store.takeSession(key));
    const challenge = readCookie(request, "challenge");
    if (challenge) await store.takeChallenge(challenge);
    res.setHeader("set-cookie", [cookie("session"), cookie("challenge")]);
    if (session) {
      const { access, refresh, accessUntil } = session.value;
      if (accessUntil > now()) await revoke(access);
      else if (!session.refreshing)
        await upstream
          .refresh(refresh)
          .then((tokens) => revoke(tokens.access))
          .catch(() => undefined);
    }
    return json(res, 200, { signedIn: false });
  }

  return async (request, res) => {
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "no-referrer");
    res.setHeader("x-robots-tag", "noindex, nofollow");
    res.setHeader("content-security-policy", pagePolicy);
    try {
      const { pathname: path, searchParams } = new URL(request.url, origin);
      const key = readCookie(request, "session");
      const space = path.match(workspaceApi);
      const image = path.match(noteImageApi);
      if (
        workspaceArchiveEnabled &&
        (space || image) &&
        (!space || !["archive", "restore"].includes(space[2]))
      ) {
        const session = (await loadSession(key)).value;
        if (await store.isSpaceArchived(session.accountId, (space ?? image)[1]))
          throw new WebError("SPACE_ARCHIVED", 409);
      }
      const view = path.match(workspacePage);
      if (request.method === "GET") {
        const asset = assets.get(path);
        if (asset) {
          res.writeHead(200, { "content-type": asset.type });
          return res.end(asset.body);
        }
        if (exportAssets.has(path)) {
          const script = readFileSync(new URL(exportAssets.get(path), import.meta.url));
          res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
          return res.end(script);
        }
        if (path === "/healthz") {
          return json(res, 200, {
            status: "ok",
            app: "work-journey-board-web",
            channel: openBeta ? "open-beta" : "development",
            revision,
            version: appVersion,
          });
        }
        if (path === "/api/spaces") {
          const result = await withSession(key, async (session) => {
            const all = await upstream.list(session);
            const archived = workspaceArchiveEnabled
              ? await store.archivedSpaces(session.accountId)
              : new Set();
            return {
              email: session.email,
              spaces: all.filter(({ id }) => !archived.has(id)),
              ...(workspaceArchiveEnabled && { archivedSpaces: all.filter(({ id }) => archived.has(id)) }),
              orderScope: workspaces.spaceOrderScope(session),
            };
          });
          return json(res, 200, result);
        }
        if (path === "/api/account") {
          const result = await withSession(key, async (session) => ({
            email: session.email,
            usage: await upstream.accountUsage(session),
          }));
          return json(res, 200, result);
        }
        if (path === "/api/admin") {
          const result = await withSession(key, (session) => upstream.adminOverview(session));
          return json(res, 200, result);
        }
        if (path === "/settings/admin") {
          try {
            const usage = await withSession(key, (session) => upstream.accountUsage(session));
            if (usage.admin !== true) return redirect(res, "/settings/account");
          } catch (error) {
            if (error instanceof WebError && error.status === 401) return redirect(res, "/login");
            throw error;
          }
        }
        if (image) return await sendNoteImage(res, key, image[1], image[2]);
        if (space?.[2] === "cabi-note") {
          const result = await withSession(key, (session) =>
            workspaces.readCabiNote(session, space[1], searchParams.get("note")),
          );
          return json(res, 200, result);
        }
        if (space && ["header", "records", "changes"].includes(space[2])) {
          const [, id, type] = space;
          const result = await withSession(key, (session) =>
            type === "header"
              ? workspaces.open(session, id, searchParams.get("view"), {
                  searchNavigation: searchParams.get("navigation") === "search",
                  startNavigation: searchParams.get("start") === "1",
                })
              : workspaces[type](session, id, searchParams),
          );
          return json(res, 200, result);
        }
        if (path.startsWith("/api/spaces/")) await loadSession(key);
        const webPage =
          path === "/app" ||
          path.startsWith("/app/") ||
          path === "/settings" ||
          path.startsWith("/settings/");
        const protectedEntry = [
          "/settings/account",
          "/settings/admin",
          "/settings/web",
          "/spaces/new",
        ].includes(path);
        if (path === "/" || path === "/spaces" || path === "/login" || webPage || protectedEntry) {
          const stored = key && (await store.getSession(key));
          const active = activeSession(stored);
          if (path === "/" || (webPage && !view && !protectedEntry))
            return redirect(res, active ? "/spaces" : "/login");
          if ((view || protectedEntry) && !active) return redirect(res, "/login");
          if (
            view &&
            workspaceArchiveEnabled &&
            (await store.isSpaceArchived(stored.value.accountId, view[1]))
          )
            return redirect(res, "/spaces?notice=space-archived");
          if (view?.[2] === "summary" && searchParams.get("tab") === "progress") {
            searchParams.delete("tab");
            const query = searchParams.toString();
            return redirect(res, `/app/${view[1]}/insights${query ? "?" + query : ""}`);
          }
          if (path === "/spaces" && !active) return redirect(res, "/login");
          if (path === "/login" && active) return redirect(res, "/spaces");
        }
        const page = pageFor(path, termsVersion, view, {
          version: appVersion,
          revision,
          openBeta,
          desktopVersion,
        });
        if (page) {
          if (view && ["day", "week", "notes", "cabinet"].includes(view[2])) {
            const memoPolicy = pagePolicy.replace("img-src 'self'", "img-src 'self' data:");
            res.setHeader(
              "content-security-policy",
              upstream.memoImageOrigin
                ? memoPolicy.replace("connect-src 'self'", "connect-src 'self' " + upstream.memoImageOrigin)
                : memoPolicy,
            );
          }
          res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
          return res.end(page);
        }
      }
      if (request.method === "POST") {
        const allowedOrigin = originsByHost.get(request.headers.host);
        if (
          !allowedOrigin ||
          request.headers.origin !== allowedOrigin ||
          request.headers["sec-fetch-site"] === "cross-site"
        )
          throw new WebError("ORIGIN_REQUIRED", 403);
        const write = {
          entries: workspaces.createEntries,
          "category-create": (session, id, payload) =>
            workspaces.createEntries(session, id, { ...payload, entries: [], startSeq: 1 }, true),
          category: workspaces.saveCategory,
          "category-order": workspaces.reorderCategories,
          "category-lifecycle": workspaces.changeCategoryLifecycle,
          tags: workspaces.manageTag,
          text: workspaces.saveEntry,
          state: workspaces.setEntryState,
          "entry-history": workspaces.restoreEntry,
          transfer: workspaces.transferEntry,
          "entry-structure": workspaces.changeEntryStructure,
          "entry-bulk-state": workspaces.changeEntryBulkState,
          move: workspaces.moveCard,
          "kanban-manage": workspaces.manageKanban,
          "cabinet-manage": workspaces.manageCabinet,
          "cabi-note": workspaces.saveCabiNote,
          "cabi-note-order": workspaces.saveCabiOrder,
          "memo-board": workspaces.saveMemoBoard,
          "memo-image-grant": (session, id, payload) =>
            workspaces.grantMemoImage(session, id, payload, allowedOrigin),
          "memo-image-commit": workspaces.commitMemoImage,
          "journal-plan": workspaces.planJournal,
          archive: (session, id) => archiveSpace(session, id, true),
          restore: (session, id) => archiveSpace(session, id, false),
          "universe-edit": workspaces.saveUniverseText,
          "cabi-note-manage": workspaces.manageCabiNote,
          "day-mark": workspaces.saveDayMark,
          calendar: workspaces.saveCalendar,
          summary: workspaces.saveSummary,
          appearance: workspaces.saveAppearance,
          delete: deleteSpace,
        };
        if (space && Object.hasOwn(write, space[2])) {
          const limit = {
            entries: 300000,
            "category-create": 300000,
            category: 300000,
            "entry-bulk-state": 40000,
            "entry-history": 125000,
            "kanban-manage": 15000,
            "cabinet-manage": 40000,
            "cabi-note": 300000,
            "cabi-note-order": 550000,
            "memo-board": 180000,
            "memo-image-grant": 24000,
            "memo-image-commit": 400000,
            "journal-plan": 950000,
            "universe-edit": 65000,
            "cabi-note-manage": 220000,
            summary: 250000,
            appearance: 400000,
            calendar: 400000,
            delete: jsonLimit,
          };
          const payload = await readJson(request, limit[space[2]] ?? 30000);
          const action = write[space[2]];
          const result = await withSession(key, (session) => action(session, space[1], payload));
          return json(res, 200, result);
        }
        if (path === "/api/spaces/create") {
          const payload = await readJson(request, 4096);
          const result = await withSession(key, (session) => createSpace(upstream, session, payload, now));
          return json(res, 201, result);
        }
        if (["/api/admin/register", "/api/admin/update", "/api/admin/delete"].includes(path)) {
          const payload = await readJson(request);
          const result = await withSession(key, async (session) => {
            if (path === "/api/admin/register") {
              if (!checkAccountParams("admin_invite", payload)) throw new WebError("INVALID_EMAIL", 400);
              return upstream.adminRegister(session, payload.email);
            }
            if (path === "/api/admin/update") {
              if (!checkAccountParams("admin_set", payload)) throw new WebError("INVALID_REQUEST", 400);
              return upstream.adminSet(session, payload);
            }
            const { userId, confirmation, ...rest } = payload;
            if (!checkAccountParams("admin_set", { userId }) || Object.keys(rest).length)
              throw new WebError("INVALID_REQUEST", 400);
            const { accounts } = await upstream.adminOverview(session);
            const account = accounts.find((item) => item.userId === userId);
            if (!account) throw new WebError("ACCOUNT_NOT_FOUND", 404);
            if (account.admin || account.userId === session.accountId)
              throw new WebError("ACCOUNT_DELETE_FORBIDDEN", 403);
            confirmDeletion({ confirmation }, account.email ?? account.userId);
            return upstream.adminDelete(session, userId);
          });
          return json(res, 200, result);
        }
        if (path === "/api/account/delete") return await deleteAccount(request, res, key);
        if (path === "/api/auth/code" || path === "/api/auth/verify") {
          const session = key && (await store.getSession(key));
          if (activeSession(session)) throw new WebError("SIGN_OUT_FIRST", 409);
          return await (path.endsWith("/code") ? sendCode(request, res) : verifyCode(request, res));
        }
        if (path === "/api/auth/logout") return await logout(request, res, key);
      }
      return json(res, 404, { error: "NOT_FOUND" });
    } catch (error) {
      if (res.headersSent || res.destroyed) return res.destroy();
      return json(res, error instanceof WebError ? error.status : 503, {
        error: error instanceof WebError ? error.message : "UNAVAILABLE",
      });
    }
  };
}

export function createConfiguredWebHandler(env) {
  const upstream = createDevUpstream({
    projectRef: env.WJB_SUPABASE_DEV_PROJECT_REF,
    publicKey: env.WJB_SUPABASE_DEV_PUBLISHABLE_KEY,
    entryTransferEnabled: env.WJB_WEB_ENTRY_TRANSFER_ENABLED === "1",
    tagManagementEnabled: env.WJB_WEB_TAG_MANAGEMENT_ENABLED === "1",
    categoryOrderEnabled: env.WJB_WEB_CATEGORY_ORDER_ENABLED === "1",
    categoryLifecycleEnabled: env.WJB_WEB_CATEGORY_LIFECYCLE_ENABLED === "1",
    entryStructureEnabled: env.WJB_WEB_ENTRY_STRUCTURE_ENABLED === "1",
    entryBoardToolsEnabled: env.WJB_WEB_ENTRY_BOARD_TOOLS_ENABLED === "1",
    cabinetManagementEnabled: env.WJB_WEB_CABINET_MANAGEMENT_ENABLED === "1",
    memoDeletionEnabled: env.WJB_WEB_MEMO_DELETION_ENABLED === "1",
    universeRelationEnabled: env.WJB_WEB_UNIVERSE_RELATION_ENABLED === "1",
    memoImagesEnabled: env.WJB_WEB_MEMO_IMAGES_ENABLED === "1",
    journalPlanningEnabled: env.WJB_WEB_JOURNAL_PLANNING_ENABLED === "1",
    kanbanManagementEnabled: env.WJB_WEB_KANBAN_MANAGEMENT_ENABLED === "1",
    fetch,
  });
  const production = env.VERCEL_ENV === "production";
  const sql = connectWebDatabase(env.WJB_WEB_DATABASE_URL, {
    projectRef: env.WJB_SUPABASE_DEV_PROJECT_REF,
    allowLocal: !env.VERCEL_ENV || env.VERCEL_ENV === "development",
    certificate: env.WJB_WEB_DB_CA,
    production,
  });
  const workspaceKey = Buffer.from(env.WJB_WEB_SESSION_KEY ?? "", "base64");
  const store = createSessionStore(sql, workspaceKey, { production });
  const revision = /^[0-9a-f]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA ?? "")
    ? env.VERCEL_GIT_COMMIT_SHA
    : "local";
  return createWebHandler({
    origin: env.WJB_WEB_ORIGIN,
    publicOrigin: env.WJB_WEB_PUBLIC_ORIGIN,
    upstream,
    store,
    revision,
    openBeta: production,
    vercel: ["preview", "production"].includes(env.VERCEL_ENV),
    workspaceKey,
    workspaceArchiveEnabled: env.WJB_WEB_WORKSPACE_ARCHIVE_ENABLED === "1",
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createServer(
    { requestTimeout: 20000, headersTimeout: 10000 },
    createConfiguredWebHandler(process.env),
  );
  server.listen(Number(process.env.PORT ?? 8080), "0.0.0.0", () =>
    process.stdout.write("Work Journey Board Web DEV ready\n"),
  );
}
