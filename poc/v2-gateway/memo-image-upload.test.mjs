import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { fixtureMetadata } from "./fixtures.mjs";
import { createGateway } from "./gateway.mjs";
import { createMemoImageUpload } from "./memo-image-upload.mjs";

const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const userId = id(1);
const sessionId = id(2);
const deviceId = id(3);
const workspaceId = id(4);
const origin = "https://wj-fixture.example";
const endpoint = "https://supabase-fixture.example/v2/memo-image/content";
const authorization = "Bearer fixture-session";
const principal = { userId, sessionId, role: "authenticated" };

test("web image upload takes a scoped grant and runs the existing private upload checks", async () => {
  let clock = Date.now();
  const metadata = fixtureMetadata({
    workspaces: new Map([[workspaceId, { userId, generation: "1" }]]),
    devices: new Map([[deviceId, { userId, sessionId }]]),
    clock: () => clock,
    quota: 10 * 1024 * 1024,
  });
  const stored = new Map();
  let suspended = false;
  const handler = createGateway({
    verifyAccessToken: async (token) => {
      assert.equal(token, "fixture-session");
      if (suspended) throw Object.assign(new Error("revoked"), { code: "ACCESS_REVOKED" });
      return principal;
    },
    metadata,
    storage: {
      async putIfAbsent(scope, bytes) {
        assert.ok(!stored.has(scope.assetId));
        stored.set(scope.assetId, bytes);
      },
      async get(scope) {
        return stored.get(scope.assetId);
      },
    },
  });
  const grants = createMemoImageUpload({
    secret: "test-only",
    handler,
    now: () => clock,
    declare: async ({ workspaceId: workspace, objectId }, who, device) => {
      assert.equal(workspace, workspaceId);
      assert.deepEqual(who, principal);
      assert.equal(device, deviceId);
      return { declared: true, objectId };
    },
  });
  const image = Buffer.alloc(5 * 1024 * 1024);
  Buffer.from("89504e470d0a1a0a", "hex").copy(image);
  function grant(bytes, objectId = id(5)) {
    return grants.grant(
      {
        workspaceId,
        objectId,
        mime: "image/png",
        bytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        origin,
      },
      principal,
      deviceId,
      authorization,
      endpoint,
    );
  }
  function send(ticket, bytes = image, caller = origin) {
    return grants.content(
      new Request(endpoint, {
        method: "PUT",
        headers: { "content-type": "application/octet-stream", "x-wjb-upload": ticket, origin: caller },
        body: bytes,
      }),
    );
  }

  const preflight = await grants.content(new Request(endpoint, { method: "OPTIONS", headers: { origin } }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  const { upload, ready } = await grant(image);
  assert.equal(ready, false);
  assert.ok(!Buffer.from(upload, "base64url").includes(authorization));
  assert.equal((await send(upload, image, "https://foreign.example")).status, 403);
  assert.equal((await send((upload[0] === "Z" ? "Y" : "Z") + upload.slice(1))).status, 403);
  const changed = Buffer.from(image);
  changed[changed.length - 1] = 1;
  assert.equal((await send(upload, changed)).status, 409);
  suspended = true;
  assert.equal((await send(upload)).status, 403);
  suspended = false;
  const response = await send(upload);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
  assert.deepEqual(await response.json(), { assetId: id(5), state: "ready" });
  assert.equal((await send(upload)).status, 200);
  assert.equal((await grant(image)).ready, true);
  assert.deepEqual(stored.get(id(5)), image);
  assert.equal(
    (
      await handler(
        new Request(
          "https://supabase-fixture.example/v2/workspaces/" + workspaceId + "/assets/" + id(5) + "/content",
          { headers: { origin, authorization } },
        ),
      )
    ).status,
    403,
  );

  const invalid = Buffer.from("not a PNG");
  const bad = await grant(invalid, id(6));
  assert.equal((await send(bad.upload, invalid)).status, 415);
  assert.equal(stored.size, 1);
  clock += 5 * 60 * 1000;
  assert.equal((await send(upload)).status, 403);
});
