// 웹 Production 자동 승격(web/production.md "자동 승격"). GitHub Actions web-promote.yml에서 실행한다.
// 순서: 같은 커밋의 CI 성공 확인 → Vercel Production 빌드 READY 대기 → 승격 전 확인(/healthz revision·로그인 화면)
//       → 이미 공개 중이면 끝 → 승격 → 공개 주소 /healthz revision 확인.
// 비밀값(토큰·우회 키)은 출력하지 않는다.
import process from "node:process";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function pickDeployment(deployments, sha, branch) {
  return (deployments ?? [])
    .filter(
      (item) => item?.meta?.githubCommitSha === sha && (!branch || item.meta.githubCommitRef === branch),
    )
    .sort((a, b) => (b.createdAt ?? b.created ?? 0) - (a.createdAt ?? a.created ?? 0))[0];
}

export function deploymentState(deployment) {
  return deployment?.readyState ?? deployment?.state ?? "UNKNOWN";
}

export function ciVerdict(runs, name = "CI") {
  const mine = (runs ?? []).filter((run) => run.name === name);
  if (mine.some((run) => run.status === "completed" && run.conclusion === "success")) return "success";
  if (mine.some((run) => run.status !== "completed")) return "pending";
  return mine.length ? "failure" : "missing";
}

export function healthMatches(health, sha) {
  return health?.status === "ok" && health?.app === "work-journey-board-web" && health?.revision === sha;
}

export function vercelQuery(team) {
  if (!team) return "";
  return team.startsWith("team_") ? `teamId=${encodeURIComponent(team)}` : `slug=${encodeURIComponent(team)}`;
}

async function waitFor(label, check, { timeoutMs, everyMs, log }) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const result = await check();
    if (result.done) return result.value;
    if (Date.now() > until) throw new Error(`${label}: 시간 초과 (${result.note ?? "대기 중"})`);
    log(`${label}: ${result.note ?? "대기 중"}`);
    await sleep(everyMs);
  }
}

export async function promote(env, { fetch = globalThis.fetch, log = console.log, timing = {} } = {}) {
  const sha = env.SHA;
  if (!/^[0-9a-f]{40}$/.test(sha ?? "")) throw new Error("SHA가 40자리 커밋 해시가 아닙니다.");
  for (const key of ["VERCEL_TOKEN", "VERCEL_PROJECT", "VERCEL_TEAM", "PUBLIC_ORIGIN", "GITHUB_REPOSITORY"]) {
    if (!env[key]) throw new Error(`${key}이(가) 설정되지 않았습니다.`);
  }
  const vercel = (path, init = {}) =>
    fetch("https://api.vercel.com" + path, {
      ...init,
      headers: { authorization: `Bearer ${env.VERCEL_TOKEN}`, ...init.headers },
    });
  const team = vercelQuery(env.VERCEL_TEAM);
  const every = timing.everyMs ?? 20000;

  // 1. 같은 커밋의 CI(web-service-v1에서 돈 것 포함)가 성공했는지
  await waitFor(
    "CI",
    async () => {
      const response = await fetch(
        `https://api.github.com/repos/${env.GITHUB_REPOSITORY}/actions/runs?head_sha=${sha}&per_page=100`,
        { headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: "application/vnd.github+json" } },
      );
      if (!response.ok) throw new Error(`CI 조회 실패 (${response.status})`);
      const verdict = ciVerdict((await response.json()).workflow_runs);
      if (verdict === "success") return { done: true };
      if (verdict === "failure") throw new Error("이 커밋의 CI가 실패했습니다. 승격하지 않습니다.");
      return { done: false, note: verdict === "missing" ? "CI 실행을 찾는 중" : "CI 진행 중" };
    },
    { timeoutMs: timing.ciMs ?? 110 * 60000, everyMs: every * 3, log },
  );
  log("CI 성공 확인");

  // 2. Vercel Production 빌드 READY
  const deployment = await waitFor(
    "Vercel 빌드",
    async () => {
      const response = await vercel(
        `/v7/deployments?projectId=${encodeURIComponent(env.VERCEL_PROJECT)}&target=production&sha=${sha}&limit=20&${team}`,
      );
      if (!response.ok) throw new Error(`Vercel 배포 조회 실패 (${response.status})`);
      const found = pickDeployment((await response.json()).deployments, sha, env.BRANCH);
      const state = deploymentState(found);
      if (state === "READY") return { done: true, value: found };
      if (["ERROR", "CANCELED"].includes(state)) throw new Error(`Vercel 빌드가 ${state} 상태입니다.`);
      return { done: false, note: found ? `상태 ${state}` : "배포를 찾는 중" };
    },
    { timeoutMs: timing.buildMs ?? 25 * 60000, everyMs: every, log },
  );
  const id = deployment.uid ?? deployment.id;
  log(`Vercel 배포 ${id} READY`);

  // 3. 승격 전 확인: 그 배포 주소에서 /healthz revision과 로그인 화면
  const bypass = env.VERCEL_AUTOMATION_BYPASS_SECRET
    ? { "x-vercel-protection-bypass": env.VERCEL_AUTOMATION_BYPASS_SECRET }
    : {};
  const base = "https://" + deployment.url;
  const health = await fetch(base + "/healthz", { headers: bypass });
  if (!health.ok) throw new Error(`승격 전 /healthz 실패 (${health.status}) — 보호 우회 키를 확인해 주세요.`);
  if (!healthMatches(await health.json(), sha))
    throw new Error("승격 전 /healthz의 revision이 커밋과 다릅니다.");
  const login = await fetch(base + "/login", { headers: bypass });
  if (!login.ok || !(await login.text()).includes("웹 로그인"))
    throw new Error("승격 전 로그인 화면을 확인하지 못했습니다.");
  log("승격 전 확인 통과(/healthz revision·로그인 화면)");

  // 4. 이미 공개 중이면 끝
  const publicHealth = async () => {
    try {
      const response = await fetch(env.PUBLIC_ORIGIN + "/healthz", {
        headers: { "cache-control": "no-cache" },
      });
      return response.ok ? await response.json() : null;
    } catch {
      return null;
    }
  };
  if (healthMatches(await publicHealth(), sha)) {
    log("이미 공개 주소에 이 커밋이 연결돼 있습니다.");
    return { id, promoted: false };
  }

  // 5. 승격 — 승격 API는 프로젝트 이름·팀 slug가 아니라 ID를 받으므로 프로젝트를 조회해 ID로 바꾼다
  const projectResponse = await vercel(`/v9/projects/${encodeURIComponent(env.VERCEL_PROJECT)}?${team}`);
  if (!projectResponse.ok) throw new Error(`Vercel 프로젝트 조회 실패 (${projectResponse.status})`);
  const project = await projectResponse.json();
  const projectId = deployment.projectId ?? project.id;
  const teamId = project.accountId?.startsWith("team_")
    ? `teamId=${encodeURIComponent(project.accountId)}`
    : team;
  const promoted = await vercel(
    `/v10/projects/${encodeURIComponent(projectId)}/promote/${encodeURIComponent(id)}?${teamId}`,
    { method: "POST" },
  );
  if (![200, 201, 202].includes(promoted.status)) {
    const detail = await promoted.json().then(
      (body) => body?.error?.code ?? body?.error?.message ?? "",
      () => "",
    );
    throw new Error(`승격 요청 실패 (${promoted.status}${detail ? " " + detail : ""})`);
  }
  log("승격 요청 완료");

  // 6. 공개 주소 확인
  await waitFor(
    "공개 주소",
    async () =>
      healthMatches(await publicHealth(), sha) ? { done: true } : { done: false, note: "revision 반영 대기" },
    { timeoutMs: timing.publicMs ?? 10 * 60000, everyMs: Math.min(every, 15000), log },
  );
  log(`공개 주소 ${env.PUBLIC_ORIGIN} = ${sha.slice(0, 7)}`);
  return { id, promoted: true };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  promote(process.env).then(
    (result) => console.log(result.promoted ? "승격 완료" : "변경 없음"),
    (error) => {
      console.error(error.message);
      process.exitCode = 1;
    },
  );
}
