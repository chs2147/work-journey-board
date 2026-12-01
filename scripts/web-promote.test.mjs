import assert from "node:assert/strict";
import test from "node:test";
import { ciVerdict, healthMatches, pickDeployment, promote, vercelQuery } from "./web-promote.mjs";

const sha = "a".repeat(40);
const env = {
  SHA: sha,
  BRANCH: "web-service-v1-production",
  VERCEL_TOKEN: "token-for-test",
  VERCEL_PROJECT: "work-journey-board",
  VERCEL_TEAM: "example-team",
  VERCEL_AUTOMATION_BYPASS_SECRET: "bypass-for-test",
  PUBLIC_ORIGIN: "https://public.example.invalid",
  GITHUB_REPOSITORY: "owner/repo",
  GITHUB_TOKEN: "gh-for-test",
};
const ok = { status: "ok", app: "work-journey-board-web", revision: sha };
const json = (body, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => body,
  text: async () => "",
});
const text = (body, status = 200) => ({ ok: status < 400, status, text: async () => body });

function fakeFetch({
  ci = "success",
  build = "READY",
  deployHealth = ok,
  publicBefore = { ...ok, revision: "b".repeat(40) },
} = {}) {
  const calls = [];
  let promoted = false;
  const fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? "GET", headers: init.headers ?? {} });
    if (url.includes("api.github.com"))
      return json({ workflow_runs: [{ name: "CI", status: "completed", conclusion: ci }] });
    if (url.includes("/v7/deployments"))
      return json({
        deployments: [
          {
            uid: "dpl_old",
            url: "old.example.invalid",
            readyState: "READY",
            createdAt: 1,
            meta: { githubCommitSha: "c".repeat(40), githubCommitRef: env.BRANCH },
          },
          {
            uid: "dpl_new",
            url: "new.example.invalid",
            readyState: build,
            createdAt: 2,
            meta: { githubCommitSha: sha, githubCommitRef: env.BRANCH },
          },
        ],
      });
    if (url === "https://new.example.invalid/healthz") return json(deployHealth);
    if (url === "https://new.example.invalid/login") return text("<h1>웹 로그인</h1>");
    if (url.includes("/v9/projects/"))
      return json({ id: "prj_test", accountId: "team_test", name: "work-journey-board" });
    if (url.includes("/promote/")) {
      promoted = true;
      return json({}, 201);
    }
    if (url === env.PUBLIC_ORIGIN + "/healthz") return json(promoted ? ok : publicBefore);
    throw new Error("unexpected " + url);
  };
  return { fetch, calls };
}

const quiet = { log: () => {}, timing: { everyMs: 1, ciMs: 50, buildMs: 50, publicMs: 50 } };

test("helpers", () => {
  assert.equal(
    ciVerdict([
      { name: "CI", status: "completed", conclusion: "success" },
      { name: "CI", status: "completed", conclusion: "failure" },
    ]),
    "success",
  );
  assert.equal(ciVerdict([{ name: "CI", status: "in_progress" }]), "pending");
  assert.equal(ciVerdict([{ name: "Other", status: "completed", conclusion: "success" }]), "missing");
  assert.equal(ciVerdict([{ name: "CI", status: "completed", conclusion: "failure" }]), "failure");
  assert.equal(healthMatches(ok, sha), true);
  assert.equal(healthMatches({ ...ok, revision: "local" }, sha), false);
  assert.equal(vercelQuery("team_abc"), "teamId=team_abc");
  assert.equal(vercelQuery("my-team"), "slug=my-team");
  assert.equal(
    pickDeployment([{ meta: { githubCommitSha: sha, githubCommitRef: "other" } }], sha, env.BRANCH),
    undefined,
  );
});

test("promotes a READY build after CI, pre-checks and confirms the public revision", async () => {
  const { fetch, calls } = fakeFetch();
  assert.deepEqual(await promote(env, { fetch, ...quiet }), { id: "dpl_new", promoted: true });
  const promoteCall = calls.find(({ url }) => url.includes("/promote/"));
  assert.equal(promoteCall.method, "POST");
  assert.match(promoteCall.url, /\/v10\/projects\/prj_test\/promote\/dpl_new\?teamId=team_test$/);
  assert.match(
    calls.find(({ url }) => url.includes("/v9/projects/")).url,
    /\/v9\/projects\/work-journey-board\?slug=example-team$/,
  );
  const precheck = calls.find(({ url }) => url === "https://new.example.invalid/healthz");
  assert.equal(precheck.headers["x-vercel-protection-bypass"], "bypass-for-test");
  assert.equal(
    calls
      .filter(({ url }) => url.includes("api.vercel.com"))
      .every(({ headers }) => headers.authorization === "Bearer token-for-test"),
    true,
  );
});

test("does not promote when CI failed, the build failed or the pre-check revision differs", async () => {
  for (const [options, message] of [
    [{ ci: "failure" }, /CI가 실패/],
    [{ build: "ERROR" }, /ERROR/],
    [{ deployHealth: { ...ok, revision: "d".repeat(40) } }, /revision이 커밋과 다릅니다/],
  ]) {
    const { fetch, calls } = fakeFetch(options);
    await assert.rejects(promote(env, { fetch, ...quiet }), message);
    assert.equal(
      calls.some(({ url }) => url.includes("/promote/")),
      false,
    );
  }
});

test("skips promotion when the public domain already serves the commit", async () => {
  const { fetch, calls } = fakeFetch({ publicBefore: ok });
  assert.deepEqual(await promote(env, { fetch, ...quiet }), { id: "dpl_new", promoted: false });
  assert.equal(
    calls.some(({ url }) => url.includes("/promote/")),
    false,
  );
});

test("rejects a malformed commit and missing settings before any request", async () => {
  const { fetch, calls } = fakeFetch();
  await assert.rejects(promote({ ...env, SHA: "main" }, { fetch, ...quiet }), /40자리/);
  await assert.rejects(promote({ ...env, VERCEL_TOKEN: "" }, { fetch, ...quiet }), /VERCEL_TOKEN/);
  assert.equal(calls.length, 0);
});
