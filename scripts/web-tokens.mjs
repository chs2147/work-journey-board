// 웹이 계승하는 데스크탑 토큰 고정 사본(docs/web-design-layer.md 1절, channel-sync-policy 5-1절 D7).
//   node scripts/web-tokens.mjs status   데스크탑 토큰(src/shared/tokens.css)이 웹 사본과 같은지 보고(차이가 있어도 성공)
//   node scripts/web-tokens.mjs pull     데스크탑 토큰을 웹 사본으로 가져옴 — 웹 전용(W) 작업으로 웹 화면을 확인한 뒤 커밋
// 데스크탑 토큰을 바꿔도 웹 화면은 pull 전까지 바뀌지 않는다. 외부 통신 없음.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SOURCE = new URL("../src/shared/tokens.css", import.meta.url);
const COPY = new URL("../web/public/desktop-tokens.css", import.meta.url);
const HEADER = /^\/\* desktop-tokens source=src\/shared\/tokens\.css sha256=([0-9a-f]{64}) \*\/\n/;

const sha256 = (text) => createHash("sha256").update(text).digest("hex");

/** @returns {{ same: boolean, copied: string | null, current: string }} */
export function tokenStatus() {
  const current = sha256(readFileSync(SOURCE, "utf8"));
  const match = readFileSync(COPY, "utf8").match(HEADER);
  return { same: match?.[1] === current, copied: match?.[1] ?? null, current };
}

export function pullTokens() {
  const source = readFileSync(SOURCE, "utf8");
  writeFileSync(
    COPY,
    `/* desktop-tokens source=src/shared/tokens.css sha256=${sha256(source)} */\n` +
      "/* 웹이 계승하는 데스크탑 디자인 토큰 고정 사본 — 직접 고치지 말고 web-design.css에서 덮어쓴다. 갱신: node scripts/web-tokens.mjs pull */\n" +
      source,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const command = process.argv[2];
  if (command === "pull") {
    pullTokens();
    console.log(
      "데스크탑 토큰을 web/public/desktop-tokens.css로 가져왔습니다. 웹 화면을 확인한 뒤 커밋하세요.",
    );
  } else if (command === "status") {
    const { same, copied, current } = tokenStatus();
    console.log(
      same
        ? "웹 토큰 사본 = 데스크탑 토큰(차이 없음)"
        : `데스크탑 토큰이 웹 사본과 다릅니다(사본 ${copied?.slice(0, 12) ?? "없음"} · 현재 ${current.slice(0, 12)}). 웹에 반영하려면 node scripts/web-tokens.mjs pull`,
    );
  } else {
    console.error("사용법: node scripts/web-tokens.mjs status|pull");
    process.exit(2);
  }
}
