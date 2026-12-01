// 바뀐 파일의 채널 영향 보고(docs/channel-sync-policy.md 1·2절, docs/web-design-layer.md 5절).
//   node scripts/channel-report.mjs [기준=origin/main]          기준과 갈라진 뒤 바뀐 파일 + 작업 트리 변경을 분류해 출력
//   node scripts/channel-report.mjs [기준] --web-only           웹 전용이 아닌 변경(공유·데스크탑·서버)이 있으면 실패(웹 디자인·배치 작업용)
//   node scripts/channel-report.mjs [기준] --desktop-only       웹·공유·서버 변경이 있으면 실패(데스크탑 UX/UI 작업용, channel-sync-policy 5-1절)
// 공유 파일 목록은 웹 빌드가 만든 web/.vercel/generated/desktop-inputs.json(웹이 실제로 묶거나 읽는 저장소 파일)이다.
// 먼저 `npm run build --prefix web`. 외부 통신 없음.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tokenStatus } from "./web-tokens.mjs";

const SERVER = [
  /^web\/supabase\//,
  /^poc\/v2-gateway\//,
  /^poc\/v2-migration\/sync-rpc/,
  /^poc\/v2-migration\/postgres\//,
  /^poc\/v2-migration\/.*-contract\.json$/,
];
const DESKTOP = [/^src\//, /^src-tauri\//, /^public\//, /^index\.html$/, /^vite\.config\./, /^tests\//];

/** @returns {{ web: string[], server: string[], shared: string[], desktop: string[], other: string[] }} */
export function classify(paths, shared) {
  const out = { web: [], server: [], shared: [], desktop: [], other: [] };
  for (const path of paths) {
    if (SERVER.some((re) => re.test(path))) out.server.push(path);
    else if (shared.has(path)) out.shared.push(path);
    else if (path.startsWith("web/")) out.web.push(path);
    else if (DESKTOP.some((re) => re.test(path))) out.desktop.push(path);
    else out.other.push(path);
  }
  return out;
}

export const desktopImpact = (c) => c.shared.length + c.desktop.length + c.server.length > 0;
export const webImpact = (c) => c.shared.length + c.web.length + c.server.length > 0;

function changedFiles(base) {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).split("\n").filter(Boolean);
  return [
    ...new Set([
      ...git("diff", "--name-only", `${base}...HEAD`),
      ...git("diff", "--name-only", "HEAD"),
      ...git("ls-files", "--others", "--exclude-standard"),
    ]),
  ].sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const base = args.find((a) => !a.startsWith("--")) ?? "origin/main";
  const manifest = new URL("../web/.vercel/generated/desktop-inputs.json", import.meta.url);
  if (!existsSync(manifest)) {
    console.error("web/.vercel/generated/desktop-inputs.json이 없습니다. 먼저 npm run build --prefix web");
    process.exit(2);
  }
  const c = classify(changedFiles(base), new Set(JSON.parse(readFileSync(manifest, "utf8"))));
  const groups = [
    ["웹 전용(W) — 데스크탑 영향 없음", c.web],
    ["공유(C) — 데스크탑과 웹이 함께 쓰는 파일: 데스크탑에도 반영됨", c.shared],
    ["서버 계약(S) — 두 채널이 호출하는 서버 SQL·계약", c.server],
    ["데스크탑 전용(D)", c.desktop],
    ["기타(문서·CI·도구)", c.other],
  ];
  console.log(`채널 영향 보고 · 기준 ${base}`);
  for (const [title, list] of groups) {
    if (!list.length) continue;
    console.log(`\n${title} ${list.length}개`);
    for (const path of list) console.log(`  ${path}`);
  }
  console.log(
    `\n판정: 데스크탑 영향 ${desktopImpact(c) ? "있음 — 공유·서버·데스크탑 변경을 CI web·DEV 검증판으로 확인" : "없음"}`,
  );
  console.log(`판정: 웹 영향 ${webImpact(c) ? "있음" : "없음"}`);
  const tokens = tokenStatus();
  console.log(
    tokens.same
      ? "데스크탑 토큰 = 웹 고정 사본"
      : "데스크탑 토큰이 웹 고정 사본과 다름 — 웹 화면은 그대로이며, 웹에 반영하려면 node scripts/web-tokens.mjs pull(웹 작업)",
  );
  if (args.includes("--desktop-only") && webImpact(c)) {
    console.error("--desktop-only: 웹·공유·서버 변경이 있습니다(위 목록)");
    process.exit(1);
  }
  if (args.includes("--web-only") && desktopImpact(c)) {
    console.error("--web-only: 웹 전용이 아닌 변경이 있습니다(위 공유·서버·데스크탑 목록)");
    process.exit(1);
  }
}
