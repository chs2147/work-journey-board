/* global URL */
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { buildEmptySpace } from "./empty-space-build.mjs";

const output = new URL("./.vercel/output/", import.meta.url);
const bundle = new URL("functions/web.func/", output);
const runtimeFiles = [
  "api/index.js",
  "package.json",
  "server.mjs",
  "pages.mjs",
  "session-store.mjs",
  "upstream.mjs",
  "public/app.js",
  "public/web-preferences.js",
  "public/web-settings.js",
  "public/style.css",
  "public/workspace.css",
  "workspace.mjs",
  "universe-records.mjs",
  "public/universe.js",
  "materials.mjs",
  "public/workspace.js",
  "public/materials.js",
  "public/search.js",
  "public/kanban.js",
  "public/kanban-tools.js",
  "public/cabinet-tools.js",
  "public/sync-save.js",
  "public/journal-export.js",
  "public/weekly-summary.js",
  "public/space-display.js",
  "public/workspace-settings.js",
  "public/delete-confirm.js",
  "public/quick-entry.js",
  "public/entry-transfer.js",
  "public/entry-structure.js",
  "public/board-drag.js",
  "public/entry-bulk.js",
  "public/day-mark.js",
  "public/category-settings.js",
  "public/category-order.js",
  "public/category-lifecycle.js",
  "public/tag-filter.js",
  "public/tag-management.js",
  "create-space.mjs",
  "public/new-space.js",
];

function copy(source, destination) {
  const target = fileURLToPath(new URL(destination, bundle));
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(new URL(source, import.meta.url), target);
}

rmSync(output, { recursive: true, force: true });
const worker = ".vercel/generated/export-worker.js";
const buildOptions = {
  nodePaths: [fileURLToPath(new URL("./node_modules/", import.meta.url))],
  bundle: true,
  target: ["es2022"],
  minify: true,
};
await Promise.all(
  [
    ["export-worker.mjs", worker, "browser", "iife"],
    ["summary-data.mjs", ".vercel/generated/summary-data.js", "browser", "esm"],
    ["theme-early.mjs", ".vercel/generated/theme-early.js", "browser", "iife"],
    ["../src/domain/important.ts", ".vercel/generated/important-data.js", "browser", "esm"],
    ["../src/domain/categories.ts", ".vercel/generated/category-data.js", "browser", "esm"],
    ["../src/domain/links.ts", ".vercel/generated/entry-links.js", "browser", "esm"],
    ["../src/domain/tags.ts", ".vercel/generated/tag-data.js", "browser", "esm"],
    ["kanban-data.mjs", ".vercel/generated/kanban-data.js", "browser", "esm"],
    ["calendar-data.mjs", ".vercel/generated/calendar-data.js", "browser", "esm"],
    ["universe-data.mjs", ".vercel/generated/universe-data.js", "browser", "esm"],
    ["universe-source.mjs", ".vercel/generated/universe-source.mjs", "node", "esm"],
    ["search-data.mjs", ".vercel/generated/search-data.js", "browser", "esm"],
    ["../poc/v2-sync/hash-core.mjs", ".vercel/generated/sync-key.js", "browser", "esm"],
    ["note-text.mjs", ".vercel/generated/note-text.mjs", "node", "esm"],
    ["workspace-look.mjs", ".vercel/generated/workspace-look.mjs", "node", "esm"],
  ].map(async ([entry, path, platform, format]) => {
    const glyphOptions =
      entry === "workspace-look.mjs"
        ? {
            jsx: "transform",
            tsconfigRaw: { compilerOptions: { jsx: "react" } },
            jsxFactory: "workspaceSvgElement",
            jsxFragment: "workspaceSvgFragment",
            inject: [fileURLToPath(new URL("./svg-runtime.mjs", import.meta.url))],
            loader: { ".css": "empty" },
          }
        : {};
    await build({
      ...buildOptions,
      ...glyphOptions,
      entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
      format,
      platform,
      outfile: fileURLToPath(new URL(path, import.meta.url)),
    });
    copy(path, "web/" + path);
  }),
);
const release = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const releasePath = ".vercel/generated/release.json";
writeFileSync(new URL(releasePath, import.meta.url), JSON.stringify({ version: release.version }));
copy(releasePath, "web/" + releasePath);
for (const path of ["exceljs/LICENSE", "sql.js/LICENSE", "date-fns/LICENSE.md"])
  copy("node_modules/" + path, "web/node_modules/" + path);
const excel = ".vercel/generated/export-excel.js";
const emptySpace = ".vercel/generated/empty-space.cjs";
await buildEmptySpace(new URL(emptySpace, import.meta.url), buildOptions);
copy(emptySpace, "web/" + emptySpace);
copyFileSync(
  new URL("./node_modules/exceljs/dist/exceljs.min.js", import.meta.url),
  new URL(excel, import.meta.url),
);
copy(excel, "web/" + excel);
for (const file of runtimeFiles) copy(file, "web/" + file);
for (const file of ["icon.svg", "wordmark.svg"]) copy("../site/" + file, "site/" + file);
for (const file of ["tokens.css", "category-colors.json", "fonts/GowunDodum-Regular.woff2"])
  copy("../src/shared/" + file, "src/shared/" + file);
for (const file of ["GowunDodum-OFL-1.1.txt", "FluentEmoji-MIT.txt"])
  copy("../public/licenses/" + file, "public/licenses/" + file);
copy("../poc/v2-cloud/cloud-environment.mjs", "poc/v2-cloud/cloud-environment.mjs");
copy("../poc/v2-sync/hash-core.mjs", "poc/v2-sync/hash-core.mjs");
copy("../poc/v2-migration/kanban-command.mjs", "poc/v2-migration/kanban-command.mjs");
copy("../poc/v2-migration/cabinet-command.mjs", "poc/v2-migration/cabinet-command.mjs");
cpSync(new URL("./node_modules/postgres/", import.meta.url), new URL("web/node_modules/postgres/", bundle), {
  recursive: true,
});

writeFileSync(
  new URL(".vc-config.json", bundle),
  JSON.stringify({
    runtime: "nodejs24.x",
    handler: "web/api/index.js",
    launcherType: "Nodejs",
    maxDuration: 60,
    regions: ["icn1"],
    shouldAddHelpers: true,
  }),
);
writeFileSync(
  new URL("config.json", output),
  JSON.stringify({ version: 3, routes: [{ src: "^/.*$", dest: "/web" }] }),
);
