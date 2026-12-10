/* global URL, process, fetch, AbortSignal */
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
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
  "web-icons.mjs",
  "session-store.mjs",
  "upstream.mjs",
  "public/app.js",
  "public/admin-settings.js",
  "public/rail-width.js",
  "public/panel-resize.js",
  "public/web-preferences.js",
  "public/web-settings.js",
  "public/style.css",
  "public/workspace.css",
  "public/workbench.css",
  "public/web-design.css",
  "public/desktop-tokens.css",
  "workspace.mjs",
  "universe-records.mjs",
  "public/universe.js",
  "public/universe-edit.js",
  "public/universe-map.js",
  "public/universe-spaces.js",
  "public/knowledge-plan.js",
  "public/evidence-pack.js",
  "materials.mjs",
  "cabi-note.mjs",
  "public/workspace.js",
  "public/materials.js",
  "public/memo-export-controls.js",
  "public/memo-image-upload.js",
  "public/note-image-view.js",
  "public/note-anchor.js",
  "public/search.js",
  "public/kanban.js",
  "public/kanban-tools.js",
  "public/cabinet-tools.js",
  "public/cabi-note-editor.js",
  "public/sync-save.js",
  "public/status-tone.js",
  "public/date-echo.js",
  "public/web-back.js",
  "public/otp-input.js",
  "public/journal-export.js",
  "public/journal-plan.js",
  "public/weekly-summary.js",
  "public/progress-summary.js",
  "public/space-display.js",
  "public/workspace-settings.js",
  "public/calendar-settings.js",
  "public/delete-confirm.js",
  "public/quick-entry.js",
  "public/add-work.js",
  "public/entry-transfer.js",
  "public/entry-structure.js",
  "public/entry-history.js",
  "public/board-drag.js",
  "public/board-menu.js",
  "public/board-columns.js",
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
  if (source.startsWith("../")) sharedInputs.add(source.slice(3));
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
  metafile: true,
};
// 웹이 가져다 쓰는 저장소 파일(데스크탑 공유 코드·자산) — docs/web-design-layer.md 4절, scripts/channel-report.mjs가 읽는다
const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const sharedInputs = new Set();
const recordInputs = (metafile) => {
  for (const input of Object.keys(metafile.inputs)) {
    const path = relative(repoRoot, resolve(process.cwd(), input.replace(/^[a-z-]+:/, ""))).replaceAll(
      "\\",
      "/",
    );
    if (!path.startsWith("web/") && !path.startsWith("..") && !path.includes("node_modules/"))
      sharedInputs.add(path);
  }
};
const cabiEditorDeps = {
  name: "cabi-editor-dependencies",
  setup(builder) {
    builder.onResolve({ filter: /^@tiptap\// }, (args) => {
      if (args.pluginData === "cabi-editor-dependencies") return;
      return builder.resolve(args.path, {
        kind: args.kind,
        resolveDir: fileURLToPath(new URL(".", import.meta.url)),
        pluginData: "cabi-editor-dependencies",
      });
    });
  },
};
const memoLink = {
  name: "memo-browser-link",
  setup(builder) {
    builder.onResolve({ filter: /^\.\.\/common\/openLink$/ }, (args) => {
      if (args.importer.endsWith("/src/ui/note/editorExtensions.ts"))
        return { path: "open-link", namespace: "memo-browser" };
    });
    builder.onLoad({ filter: /.*/, namespace: "memo-browser" }, () => ({
      contents: `export function openLink(raw) {
        try {
          const url = new URL(raw);
          if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password)
            window.open(url.href, "_blank", "noopener,noreferrer");
        } catch {}
      }`,
    }));
  },
};
await Promise.all(
  [
    ["export-worker.mjs", worker, "browser", "iife"],
    ["../poc/v2-migration/account-rpc.mjs", ".vercel/generated/account-validation.mjs", "node", "esm"],
    ["summary-data.mjs", ".vercel/generated/summary-data.js", "browser", "esm"],
    ["theme-early.mjs", ".vercel/generated/theme-early.js", "browser", "iife"],
    ["../src/domain/important.ts", ".vercel/generated/important-data.js", "browser", "esm"],
    ["../src/domain/categories.ts", ".vercel/generated/category-data.js", "browser", "esm"],
    ["../src/domain/links.ts", ".vercel/generated/entry-links.js", "browser", "esm"],
    ["../src/domain/tags.ts", ".vercel/generated/tag-data.js", "browser", "esm"],
    ["kanban-data.mjs", ".vercel/generated/kanban-data.js", "browser", "esm"],
    ["calendar-data.mjs", ".vercel/generated/calendar-data.js", "browser", "esm"],
    ["../src/domain/cabinet.ts", ".vercel/generated/cabinet-data.js", "browser", "esm"],
    ["../src/domain/noteEdge.ts", ".vercel/generated/note-edge.js", "browser", "esm"],
    ["universe-data.mjs", ".vercel/generated/universe-data.js", "browser", "esm"],
    ["universe-scene.mjs", ".vercel/generated/universe-scene.js", "browser", "esm"],
    ["universe-source.mjs", ".vercel/generated/universe-source.mjs", "node", "esm"],
    ["search-data.mjs", ".vercel/generated/search-data.js", "browser", "esm"],
    ["../poc/v2-sync/hash-core.mjs", ".vercel/generated/sync-key.js", "browser", "esm"],
    ["cabi-note-data.ts", ".vercel/generated/cabi-note.mjs", "node", "esm"],
    ["cabi-markdown.mjs", ".vercel/generated/cabi-markdown.js", "browser", "esm"],
    ["cabi-document.ts", ".vercel/generated/cabi-document.js", "browser", "esm"],
    ["memo-document.ts", ".vercel/generated/memo-document.js", "browser", "esm"],
    ["memo-document.ts", ".vercel/generated/memo-document.mjs", "node", "esm"],
    ["memo-export.ts", ".vercel/generated/memo-export.js", "browser", "esm"],
    ["note-image-data.ts", ".vercel/generated/note-image-data.js", "browser", "esm"],
    ["memo-image-data.ts", ".vercel/generated/memo-image-data.js", "browser", "esm"],
    ["journal-plan-data.mjs", ".vercel/generated/journal-plan-data.mjs", "node", "esm"],
    ["knowledge-plan-data.mjs", ".vercel/generated/knowledge-plan-data.mjs", "node", "esm"],
    ["../src/ui/common/contextMenuPolicy.ts", ".vercel/generated/context-menu-policy.js", "browser", "esm"],
    ["../src/domain/markdownNote.ts", ".vercel/generated/memo-markdown.js", "browser", "esm"],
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
    const result = await build({
      ...buildOptions,
      ...glyphOptions,
      ...(entry === "cabi-document.ts" || entry === "cabi-note-data.ts" ? { plugins: [cabiEditorDeps] } : {}),
      ...(entry === "memo-document.ts" ? { plugins: [cabiEditorDeps, memoLink] } : {}),
      entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
      format,
      platform,
      outfile: fileURLToPath(new URL(path, import.meta.url)),
    });
    recordInputs(result.metafile);
    copy(path, "web/" + path);
  }),
);
copy(".vercel/generated/cabi-document.css", "web/.vercel/generated/cabi-document.css");
copy("../src/ui/note/prosemirror.css", "src/ui/note/prosemirror.css");
const release = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
// 공개 웹 배포마다 main에서 게시한 공식 설치 파일 세트를 확인한다.
let desktopVersion = null;
if (process.env.VERCEL_ENV === "production") {
  const repository = "https://api.github.com/repos/chs2147/work-journey-board";
  const response = await fetch(repository + "/releases/latest", { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`공식 데스크톱 릴리스를 확인하지 못했습니다 (${response.status}).`);
  const latest = await response.json();
  const version = /^v(\d+\.\d+\.\d+)$/.exec(latest.tag_name)?.[1];
  const published = new Set(
    latest.assets?.filter((asset) => asset.state === "uploaded" && asset.size > 0).map((asset) => asset.name),
  );
  if (
    !version ||
    latest.draft ||
    latest.prerelease ||
    ![`WorkJourneyBoard_${version}_setup.exe`, `WorkJourneyBoard_${version}_mac.dmg`, "SHA256SUMS.txt"].every(
      (name) => published.has(name),
    )
  )
    throw new Error("공식 데스크톱 릴리스에 Windows·macOS 설치 파일 또는 SHA256SUMS.txt가 없습니다.");
  desktopVersion = version;
}
const releasePath = ".vercel/generated/release.json";
writeFileSync(
  new URL(releasePath, import.meta.url),
  JSON.stringify({ version: release.version, desktopVersion }),
);
copy(releasePath, "web/" + releasePath);
for (const path of [
  "exceljs/LICENSE",
  "sql.js/LICENSE",
  "date-fns/LICENSE.md",
  "@tiptap/core/LICENSE.md",
  "prosemirror-model/LICENSE",
  "pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
])
  copy("node_modules/" + path, "web/node_modules/" + path);
const excel = ".vercel/generated/export-excel.js";
const emptySpace = ".vercel/generated/empty-space.cjs";
recordInputs((await buildEmptySpace(new URL(emptySpace, import.meta.url), buildOptions)).metafile);
copy(emptySpace, "web/" + emptySpace);
copyFileSync(
  new URL("./node_modules/exceljs/dist/exceljs.min.js", import.meta.url),
  new URL(excel, import.meta.url),
);
copy(excel, "web/" + excel);
for (const file of runtimeFiles) copy(file, "web/" + file);
for (const file of ["icon.svg", "wordmark.svg"]) copy("../site/" + file, "site/" + file);
for (const file of ["category-colors.json", "fonts/GowunDodum-Regular.woff2"])
  copy("../src/shared/" + file, "src/shared/" + file);
for (const file of ["m1-en-color.svg", "m1-en-reverse.svg"])
  copy("../src/shared/brand/sanbonjini/" + file, "src/shared/brand/sanbonjini/" + file);
for (const file of ["GowunDodum-OFL-1.1.txt", "Pretendard-OFL-1.1.txt", "FluentEmoji-MIT.txt"])
  copy("../public/licenses/" + file, "public/licenses/" + file);
copy("../poc/v2-cloud/cloud-environment.mjs", "poc/v2-cloud/cloud-environment.mjs");
copy("../poc/v2-sync/hash-core.mjs", "poc/v2-sync/hash-core.mjs");
copy("../poc/v2-migration/kanban-command.mjs", "poc/v2-migration/kanban-command.mjs");
copy("../poc/v2-migration/cabinet-command.mjs", "poc/v2-migration/cabinet-command.mjs");
cpSync(new URL("./node_modules/postgres/", import.meta.url), new URL("web/node_modules/postgres/", bundle), {
  recursive: true,
});

// 런타임에 직접 읽는 공유 파일(번들·복사 밖): server.mjs의 업무 색 JSON, workspace.mjs·upstream.mjs의 poc 모듈
for (const path of ["src/shared/category-colors.json", "poc/v2-migration/kanban-command.mjs"])
  sharedInputs.add(path);
writeFileSync(
  new URL(".vercel/generated/desktop-inputs.json", import.meta.url),
  JSON.stringify([...sharedInputs].sort(), null, 2) + "\n",
);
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
