/* global AbortSignal, Response, URL, process */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer, request as send } from "node:http";

// Load the deployment bundle in CI as well as in Vercel's build environment.
import handler from "./.vercel/output/functions/web.func/web/api/index.js";

const environment = process.env.VERCEL_ENV;
if (["preview", "production"].includes(environment)) {
  const production = environment === "production";
  const origin = new URL(process.env.WJB_WEB_ORIGIN);
  assert.equal(origin.protocol, "https:");
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const app = `http://127.0.0.1:${server.address().port}`;
    const request = (path, options = {}) =>
      new Promise((resolve, reject) => {
        const request = send(
          app + path,
          {
            method: options.method,
            signal: AbortSignal.timeout(15000),
            headers: { host: origin.host, ...options.headers },
          },
          async (res) => {
            try {
              let body = "";
              res.setEncoding("utf8");
              for await (const chunk of res) body += chunk;
              resolve(new Response(body, { status: res.statusCode, headers: res.headers }));
            } catch (error) {
              reject(error);
            }
          },
        );
        request.on("error", reject);
        request.end(options.body);
      });

    const root = await request("/");
    assert.equal(root.status, 303, "Vercel entry must lead to the product login");
    assert.equal(root.headers.get("location"), "/login");
    const login = await request("/login");
    assert.equal(login.status, 200);
    const loginHtml = await login.text();
    assert.match(loginHtml, /인증번호 받기/);
    if (production) assert.match(loginHtml, /class="channel">Open Beta</);
    if (production) {
      const downloads = await request("/download");
      assert.equal(downloads.status, 200);
      const page = await downloads.text();
      const version = /WorkJourneyBoard_(\d+\.\d+\.\d+)_setup\.exe/.exec(page)?.[1];
      assert.ok(version, "The public download page must offer a Windows installer");
      assert.ok(page.includes(`WorkJourneyBoard_${version}_mac.dmg`));
      assert.ok(page.includes(`/v${version}/SHA256SUMS.txt`));
    }
    const workbench = await request("/assets/workbench.css");
    assert.equal(workbench.status, 200, "The workspace stylesheet must be available to browsers");
    assert.match(workbench.headers.get("content-type") ?? "", /^text\/css/);
    assert.match(await workbench.text(), /\.workbench\s*\{/);
    const health = await (await request("/healthz")).json();
    assert.equal(health.channel, production ? "open-beta" : "development");
    const wrongOrigin = await request("/api/auth/code", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://example.invalid" },
      body: "{}",
    });
    assert.equal(wrongOrigin.status, 403);
    assert.deepEqual(await wrongOrigin.json(), { error: "ORIGIN_REQUIRED" });
    const sameOrigin = await request("/api/auth/code", {
      method: "POST",
      headers: { "content-type": "application/json", origin: origin.origin },
      body: JSON.stringify({ email: "production-check@example.invalid", agreed: false }),
    });
    assert.equal(sameOrigin.status, 400, "The configured origin must reach the consent validation");
    assert.deepEqual(await sameOrigin.json(), { error: "CONSENT_REQUIRED" });

    // An unknown session ID exercises the real pooler and the session table without writing data.
    const unknown = randomBytes(32).toString("base64url");
    const spaces = await request("/api/spaces", { headers: { cookie: `__Host-wjb_session=${unknown}` } });
    assert.equal(
      spaces.status,
      401,
      `${environment} must reach its session store and reject an unknown session`,
    );
    assert.deepEqual(await spaces.json(), { error: "SIGN_IN_REQUIRED" });
    process.stdout.write(`${environment} login, origin policy and session database verified.\n`);
  } finally {
    server.close();
  }
}
