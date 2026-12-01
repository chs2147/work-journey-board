// 릴리스 노트(improve-1027v3-spec 5절, 공통 규칙 3-6).
//   node scripts/release-notes.mjs check                  현재 package.json 버전의 노트·README 제목이 있는지(ci.yml)
//   node scripts/release-notes.mjs body <버전> --out <파일>  GitHub 릴리스 본문 = 노트 + 설치 파일 표(build-desktop.yml)
// --root <폴더>로 저장소 위치를 바꿀 수 있다(테스트용). 외부 통신 없음.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** 이 판부터 노트가 반드시 있어야 한다(그 전 릴리스는 고치지 않는다) */
const FIRST = "0.2.16";
/** 이 판부터 노트에 '## 가이드' 절(바뀐 이용 가이드 장면 또는 "변경 없음")이 있어야 한다(features-1102-spec F6) */
const FIRST_GUIDE = "1.3.0";
/** 이 판부터 노트에 '## 코칭' 절(바뀐 기능 둘러보기 투어 또는 "변경 없음")이 있어야 한다(coaching-spec D10) */
const FIRST_COACH = "1.53.0";
/** 이 판부터 노트에 '## 채널' 절(항목별 공통·데스크탑·웹 표시 또는 "데스크탑 변경 없음" 등)이 있어야 한다(channel-sync-policy 7절) */
const FIRST_CHANNEL = "1.56.0";
/** 이 판부터 macOS 설치 파일을 같은 릴리스에 함께 올린다(macos-spec 4-2) */
const FIRST_MAC = "1.6.0";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const root = opt("--root") ?? process.cwd();
const [cmd, verArg] = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));

const cmp = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};
const notesPath = (v) => join(root, "docs", "release-notes", `v${v}.md`);
const readmeHeading = (v) =>
  readFileSync(join(root, "README.md"), "utf8")
    .split("\n")
    .find((l) => l.startsWith(`### v${v} (`));

function problems(v) {
  const out = [];
  const p = notesPath(v);
  if (!existsSync(p)) out.push(`노트 파일이 없습니다: docs/release-notes/v${v}.md`);
  else {
    const text = readFileSync(p, "utf8");
    if (!/^# \S/.test(text.trimStart())) out.push("노트 첫 줄은 '# 한 줄 요약'이어야 합니다");
    if (!/^## 주의\s*$/m.test(text))
      out.push("노트에 '## 주의' 절이 없습니다(데이터 형식·되돌려 설치·외부 통신)");
    if (cmp(v, FIRST_GUIDE) >= 0 && !/^## 가이드\s*\n+\s*\S/m.test(text))
      out.push(
        "노트에 '## 가이드' 절이 없습니다(바뀐 이용 가이드 장면 또는 '변경 없음' — docs/guide/map.md)",
      );
    if (cmp(v, FIRST_COACH) >= 0 && !/^## 코칭\s*\n+\s*\S/m.test(text))
      out.push(
        "노트에 '## 코칭' 절이 없습니다(바뀐 기능 둘러보기 투어 또는 '변경 없음' — docs/coaching-spec.md 8절)",
      );
    if (cmp(v, FIRST_CHANNEL) >= 0 && !/^## 채널\s*\n+\s*\S/m.test(text))
      out.push(
        "노트에 '## 채널' 절이 없습니다(항목별 공통·데스크탑·웹 표시 — docs/channel-sync-policy.md 7절)",
      );
  }
  if (!readmeHeading(v)) out.push(`README Version History에 '### v${v} (날짜) — 요약' 제목이 없습니다`);
  return out;
}

/** 정식 판 = 1.0.0 이상이고 -rc 같은 꼬리표가 없는 판(release-phase2-spec 4절) — 워크플로도 같은 규칙 */
const isFormal = (v) => /^\d+\.\d+\.\d+$/.test(v) && Number(v.split(".")[0]) >= 1;

/** 판 꼬리표(package.json `releaseLabel`, 예: "Open Beta") — 지금 package.json 판일 때만 붙인다 */
function releaseLabel(v) {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  return pkg.version === v && typeof pkg.releaseLabel === "string" ? pkg.releaseLabel.trim() : "";
}

function body(v) {
  const formal = isFormal(v);
  const label = releaseLabel(v);
  const head = [
    `**Work Journey Board v${v}${label ? ` ${label}` : ""}**${formal ? "" : " (개발 중 사전 릴리스)"}`,
    "",
  ];
  if (existsSync(notesPath(v))) {
    const text = readFileSync(notesPath(v), "utf8").replace(/\r\n/g, "\n").trim();
    const [first, ...rest] = text.split("\n");
    const title = first.replace(/^#\s*/, "").trim();
    const date = readmeHeading(v)?.match(/^### v\S+ \(([^)]+)\)/)?.[1];
    head.push(
      `**${title}**${date ? ` — ${date}` : ""}`,
      "",
      rest.join("\n").trim().replace(/^## /gm, "### "),
      "",
    );
  }
  return [
    ...head,
    "### 설치 파일",
    "",
    "| 파일 | 용도 |",
    "|---|---|",
    `| \`WorkJourneyBoard_${v}_setup.exe\` | 기본 설치 파일(현재 사용자 전용, WebView2 없으면 자동 설치) |`,
    // 오프라인판은 요청할 때만 수동 실행으로 같은 릴리스에 더한다(2026-11-01 사용자 지시) — 정식 판도 "있을 때만"
    `| \`WorkJourneyBoard_${v}_setup_offline.exe\` | (있을 때만) WebView2 오프라인 설치판(약 220MB) — 인터넷이 막힌 PC용 |`,
    ...(cmp(v, FIRST_MAC) >= 0
      ? [
          `| \`WorkJourneyBoard_${v}_mac.dmg\` | macOS 13 이상(인텔·애플 실리콘 공용) — 열어서 앱을 응용 프로그램 폴더로 끌어 놓기 |`,
        ]
      : []),
    cmp(v, FIRST_MAC) >= 0
      ? "| `SHA256SUMS*.txt` | 무결성 확인: 윈도우 `certutil -hashfile <파일> SHA256` · 맥 `shasum -a 256 <파일>` |"
      : "| `SHA256SUMS*.txt` | 무결성 확인: `certutil -hashfile <파일> SHA256` |",
    "",
    "앱은 새 판 확인·내려받기(GitHub)에 인터넷을 씁니다. 기록·메모는 온라인 워크스페이스에 로그인했을 때만 그 공간의 서버와 동기화하고, 그 밖에는 어디에도 보내지 않습니다.",
    "",
  ].join("\n");
}

const version = verArg ?? JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
if (cmd === "check") {
  if (cmp(version, FIRST) < 0) {
    console.log(`v${version}: 노트 규칙 적용 전 판 — 건너뜀`);
  } else {
    const errs = problems(version);
    if (errs.length) {
      for (const e of errs) console.error(`✗ ${e}`);
      process.exit(1);
    }
    console.log(`✓ v${version} 릴리스 노트 확인`);
  }
} else if (cmd === "body") {
  const out = opt("--out");
  const errs = cmp(version, FIRST) < 0 ? [] : problems(version);
  if (errs.length) {
    for (const e of errs) console.error(`✗ ${e}`);
    process.exit(1);
  }
  const md = body(version);
  if (out) writeFileSync(out, md, "utf8");
  else process.stdout.write(md);
} else if (cmd === "label") {
  // 워크플로용: 릴리스 제목에 붙일 판 꼬리표(없으면 빈 문자열)
  process.stdout.write(releaseLabel(version));
} else if (cmd === "formal") {
  // 워크플로용: 정식 판이면 true(GitHub 릴리스를 정식으로 + 오프라인판 함께)
  process.stdout.write(isFormal(version) ? "true" : "false");
} else {
  console.error("사용법: release-notes.mjs check | body <버전> --out <파일> | formal [버전] | label [버전]");
  process.exit(2);
}
