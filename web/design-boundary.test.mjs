/* global URL */
// 웹 디자인 레이어와 데스크탑의 경계(docs/web-design-layer.md). 먼저 `npm run build --prefix web`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { classify, desktopImpact, webImpact } from "../scripts/channel-report.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

function walk(dir, exts, out = []) {
  for (const entry of readdirSync(new URL(dir, root), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(path, exts, out);
    else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(path);
  }
  return out;
}

test("web pages load desktop tokens first, then the web layer, then web screens", () => {
  const pages = read("web/pages.mjs");
  const order = [
    "/assets/workspace-theme.css",
    "/assets/workspace-palette.css",
    "/assets/web-design.css",
    "/assets/workspace.css",
    "/assets/workbench.css",
  ].map((href) => pages.indexOf(`href="${href}"`));
  assert.ok(
    order.every((i) => i >= 0),
    "every stylesheet is linked",
  );
  assert.deepEqual(
    [...order].sort((a, b) => a - b),
    order,
    "stylesheets keep the layer order",
  );
});

test("the web layer and the fixed desktop-token copy are served from web/", () => {
  const server = read("web/server.mjs");
  assert.match(
    server,
    /"\/assets\/web-design\.css", \["text\/css; charset=utf-8", "\.\/public\/web-design\.css"\]/,
  );
  assert.match(
    server,
    /"\/assets\/workspace-theme\.css", \["text\/css; charset=utf-8", "\.\/public\/desktop-tokens\.css"\]/,
  );
  assert.doesNotMatch(
    server,
    /src\/shared\/tokens\.css/,
    "desktop tokens reach the web only through the copy",
  );
  assert.match(
    read("web/public/desktop-tokens.css"),
    /^\/\* desktop-tokens source=src\/shared\/tokens\.css sha256=[0-9a-f]{64} \*\/\n/,
  );
  for (const file of ["web/build.mjs", "web/server.mjs"]) {
    assert.doesNotMatch(
      read(file),
      /writeFileSync\([^)]*\.\.\/src\//,
      `${file} never writes desktop sources`,
    );
  }
});

test("Vercel ships the workspace stylesheet rendered after login", () => {
  assert.equal(
    read("web/.vercel/output/functions/web.func/web/public/workbench.css"),
    read("web/public/workbench.css"),
  );
});

test("desktop code, styles and shell never load anything from web/", () => {
  const files = [
    ...walk("src", [".ts", ".tsx", ".css", ".json"]),
    ...walk("src-tauri/src", [".rs"]),
    "index.html",
    "vite.config.ts",
    "src-tauri/tauri.conf.json",
  ];
  const reference = /(["'`(])(\.\.\/)+web\/|(["'`(])\/?web\/(public|pages|design|server|workspace)/;
  const offenders = files.filter((file) => reference.test(read(file)));
  assert.deepEqual(offenders, []);
});

test("the build manifest lists the desktop files the web consumes and nothing from web/", () => {
  const inputs = JSON.parse(read("web/.vercel/generated/desktop-inputs.json"));
  assert.ok(!inputs.includes("src/shared/tokens.css"), "desktop token edits do not reach the web build");
  for (const path of [
    "src/shared/theme.ts",
    "src/shared/palette.ts",
    "src/domain/week.ts",
    "src/export/excel.ts",
  ]) {
    assert.ok(inputs.includes(path), path);
  }
  assert.ok(inputs.every((path) => !path.startsWith("web/") && !path.startsWith("..")));
});

test("Vercel includes every shared file consumed by the web build", () => {
  const inputs = JSON.parse(read("web/.vercel/generated/desktop-inputs.json"));
  const ignored = execFileSync("git", ["ls-files", "--cached", "--ignored", "--exclude-from=.vercelignore"], {
    cwd: root,
    encoding: "utf8",
  });
  const excluded = new Set(ignored.split("\n"));
  assert.deepEqual(
    inputs.filter((path) => excluded.has(path)),
    [],
  );
});

test("channel report separates web-only work from changes that reach the desktop", () => {
  const shared = new Set(["src/shared/tokens.css", "src/domain/week.ts"]);
  const webOnly = classify(
    ["web/public/web-design.css", "web/pages.mjs", "docs/web-design-layer.md"],
    shared,
  );
  assert.equal(desktopImpact(webOnly), false);
  assert.equal(webImpact(classify(["src/ui/board/Board.tsx", "src/shared/tokens.css"], new Set())), false);
  assert.deepEqual(webOnly.web, ["web/public/web-design.css", "web/pages.mjs"]);
  const mixed = classify(
    [
      "src/shared/tokens.css",
      "src/ui/board/Board.tsx",
      "web/supabase/migrations/x.sql",
      "web/public/workspace.css",
    ],
    shared,
  );
  assert.deepEqual(mixed.shared, ["src/shared/tokens.css"]);
  assert.deepEqual(mixed.desktop, ["src/ui/board/Board.tsx"]);
  assert.deepEqual(mixed.server, ["web/supabase/migrations/x.sql"]);
  assert.equal(desktopImpact(mixed), true);
});
