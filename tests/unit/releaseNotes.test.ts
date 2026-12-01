// 릴리스 노트 검사·본문 만들기(scripts/release-notes.mjs, improve-1027v3-spec 5절) — 임시 폴더의 가짜 저장소로.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = resolve(__dirname, "../../scripts/release-notes.mjs");

function repo(version: string, opts: { notes?: string; readme?: string }) {
  const dir = mkdtempSync(join(tmpdir(), "relnotes-"));
  writeFileSync(join(dir, "package.json"), JSON.stringify({ version }));
  writeFileSync(join(dir, "README.md"), opts.readme ?? "## Version History\n");
  if (opts.notes !== undefined) {
    mkdirSync(join(dir, "docs", "release-notes"), { recursive: true });
    writeFileSync(join(dir, "docs", "release-notes", `v${version}.md`), opts.notes);
  }
  return dir;
}
const run = (dir: string, ...args: string[]) =>
  spawnSync(process.execPath, [SCRIPT, ...args, "--root", dir], { encoding: "utf8" });

const NOTES = "# 가상 개선 묶음\n\n## 새 기능\n- 가상 기능\n\n## 주의\n- 데이터 형식: 변경 없음\n";
const README = "## Version History\n### v0.2.16 (2026-10-28) — 가상 개선 묶음\n- 가상 기능\n";

describe("release-notes check", () => {
  it("규칙 적용 전 판(0.2.15)은 건너뜀", () => {
    expect(run(repo("0.2.15", {}), "check").status).toBe(0);
  });
  it("노트·README 제목이 있으면 통과", () => {
    expect(run(repo("0.2.16", { notes: NOTES, readme: README }), "check").status).toBe(0);
  });
  it("1.3.0부터는 '## 가이드' 절(바뀐 장면 또는 변경 없음)이 있어야 통과", () => {
    const readme = "## Version History\n### v1.3.0 (2026-11-02) — 가상\n- 가상\n";
    const no = run(repo("1.3.0", { notes: NOTES, readme }), "check");
    expect(no.status).toBe(1);
    expect(no.stderr).toContain("'## 가이드' 절이 없습니다");
    const ok = run(repo("1.3.0", { notes: `${NOTES}\n## 가이드\n- 변경 없음\n`, readme }), "check");
    expect(ok.status).toBe(0);
  });
  it("1.53.0부터는 '## 코칭' 절(바뀐 투어 또는 변경 없음)도 있어야 통과(coaching-spec D10)", () => {
    const readme = "## Version History\n### v1.53.0 (2026-11-26) — 가상\n- 가상\n";
    const guide = `${NOTES}\n## 가이드\n- 변경 없음\n`;
    const no = run(repo("1.53.0", { notes: guide, readme }), "check");
    expect(no.status).toBe(1);
    expect(no.stderr).toContain("'## 코칭' 절이 없습니다");
    const ok = run(repo("1.53.0", { notes: `${guide}\n## 코칭\n- 변경 없음\n`, readme }), "check");
    expect(ok.status).toBe(0);
    const old = run(repo("1.52.1", { notes: guide, readme: readme.replace("1.53.0", "1.52.1") }), "check");
    expect(old.status).toBe(0);
  });
  it("1.56.0부터는 '## 채널' 절(공통·데스크탑·웹 표시)도 있어야 통과(channel-sync-policy 7절)", () => {
    const readme = "## Version History\n### v1.56.0 (2026-12-01) — 가상\n- 가상\n";
    const coach = `${NOTES}\n## 가이드\n- 변경 없음\n\n## 코칭\n- 변경 없음\n`;
    const no = run(repo("1.56.0", { notes: coach, readme }), "check");
    expect(no.status).toBe(1);
    expect(no.stderr).toContain("'## 채널' 절이 없습니다");
    const ok = run(repo("1.56.0", { notes: `${coach}\n## 채널\n- 공통: 가상 기능\n`, readme }), "check");
    expect(ok.status).toBe(0);
    const old = run(repo("1.55.2", { notes: coach, readme: readme.replace("1.56.0", "1.55.2") }), "check");
    expect(old.status).toBe(0);
  });
  it("노트 없음 · 주의 절 없음 · README 제목 없음 = 실패", () => {
    const a = run(repo("0.2.16", { readme: README }), "check");
    expect(a.status).toBe(1);
    expect(a.stderr).toContain("노트 파일이 없습니다");
    const b = run(repo("0.2.16", { notes: "# 요약\n\n## 새 기능\n- 가상\n" }), "check");
    expect(b.status).toBe(1);
    expect(b.stderr).toContain("'## 주의' 절이 없습니다");
    expect(b.stderr).toContain("README Version History");
  });
});

describe("release-notes body", () => {
  it("본문 = 머리 + 굵은 요약·날짜 + 절(### 로) + 설치 파일 표", () => {
    const dir = repo("0.2.16", { notes: NOTES, readme: README });
    const out = join(dir, "body.md");
    expect(run(dir, "body", "0.2.16", "--out", out).status).toBe(0);
    const md = readFileSync(out, "utf8");
    expect(
      md.startsWith(
        "**Work Journey Board v0.2.16** (개발 중 사전 릴리스)\n\n**가상 개선 묶음** — 2026-10-28\n",
      ),
    ).toBe(true);
    expect(md).toContain("### 새 기능\n- 가상 기능");
    expect(md).toContain("### 주의");
    expect(md).toContain("| `WorkJourneyBoard_0.2.16_setup.exe` |");
    expect(md.trimEnd().endsWith("그 밖에는 어디에도 보내지 않습니다.")).toBe(true);
  });
  it("노트가 빠진 새 판은 본문을 만들지 않고 실패", () => {
    expect(run(repo("0.2.16", { readme: README }), "body", "0.2.16").status).toBe(1);
  });
});

describe("정식 판(release-phase2-spec 4절)", () => {
  it("1.0.0 이상·꼬리표 없음만 정식 — 워크플로가 이 값으로 정식 릴리스·오프라인판을 정한다", () => {
    const formal = (v: string) => run(repo(v, {}), "formal", v).stdout;
    expect(formal("0.4.0")).toBe("false");
    expect(formal("1.0.0-rc.1")).toBe("false");
    expect(formal("1.0.0")).toBe("true");
    expect(formal("1.2.3")).toBe("true");
  });
  it("정식 판 본문은 '사전 릴리스' 표시가 없고, 오프라인판은 '있을 때만'(요청할 때만 만든다)", () => {
    const readme = "## Version History\n### v1.0.0 (2026-11-02) — 가상 정식\n- 가상\n";
    const out = run(repo("1.0.0", { notes: NOTES, readme }), "body", "1.0.0").stdout;
    expect(out).not.toContain("사전 릴리스");
    expect(out).toContain("| `WorkJourneyBoard_1.0.0_setup_offline.exe` | (있을 때만)");
    const pre = run(repo("0.2.16", { notes: NOTES, readme: README }), "body", "0.2.16").stdout;
    expect(pre).toContain("(개발 중 사전 릴리스)");
  });
  it("1.6.0부터 맥 설치 파일(DMG) 줄을 함께 적는다(macos-spec 4-2), 그 전 판은 없음", () => {
    const readme = "## Version History\n### v1.6.0 (2026-11-02) — 가상\n### v1.5.0 (2026-11-02) — 가상\n";
    const notes = `${NOTES}\n## 가이드\n- 변경 없음\n`;
    const mac = run(repo("1.6.0", { notes, readme }), "body", "1.6.0").stdout;
    expect(mac).toContain("| `WorkJourneyBoard_1.6.0_mac.dmg` | macOS 13 이상");
    expect(mac).toContain("shasum -a 256");
    const old = run(repo("1.5.0", { notes, readme }), "body", "1.5.0").stdout;
    expect(old).not.toContain("_mac.dmg");
  });
});
