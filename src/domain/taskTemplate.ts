// 업무 단위 가져오기 템플릿(improve-v28-spec 4절). 순수 함수 — UI·저장소·플랫폼을 가져오지 않는다.
// 평문 템플릿(`[업무]` 머리 + `[할 일]`·`[원문]`·`[링크]`)을 읽어 만들 계획을 세우고,
// 템플릿이 아닌 원문(메일·문서 일부)은 규칙으로 템플릿 초안을 만든다(AI 아님, D5).
import { isDueDate } from "./dueDate";
import { normalizeCategoryName } from "./categories";
import { normalizeTagName } from "./tags";
import type { DateStr } from "./week";
import type { PMNode } from "./note";

export const TASK_ITEMS_MAX = 50;
export const TASK_ORIGINAL_MAX = 20000;
export const TASK_LINKS_MAX = 20;
export const TASK_TAGS_MAX = 10;
export const TASK_TEMPLATES_MAX = 20;

export interface TaskPlanItem {
  text: string;
  depth: 0 | 1;
  flagged: boolean;
  dueDate: DateStr | null;
}

export interface TaskPlan {
  name: string;
  startDate: DateStr;
  dueDate: DateStr | null;
  important: boolean;
  tags: string[];
  items: TaskPlanItem[];
  /** `[원문]` — 비어 있으면 업무노트를 만들지 않는다 */
  original: string;
  links: { title: string; url: string }[];
}

export interface TemplateResult {
  /** template = `[업무]` 머리가 있음 · raw = 원문(초안을 만들 수 있음) · empty = 빈 글 */
  kind: "template" | "raw" | "empty";
  plan: TaskPlan | null;
  /** 추가를 막는 문제(업무 이름 없음 등) */
  problem: string | null;
  /** 넣지 않는 줄 등 알림 */
  warnings: string[];
}

/** 내 템플릿(공간 설정 `taskTemplates`) */
export interface TaskTemplate {
  id: string;
  name: string;
  body: string;
}

// 마크다운 형식(정본, `# 업무: …`·`## 할 일`…)과 예전 평문 형식(`[업무]`·`[할 일]`…)을 함께 읽는다
const SECTION_RE = /^\s*(?:\[(할\s*일|원문|링크)\]|#{2,3}\s*(할\s*일|원문|링크)\s*[:：]?)\s*$/;
const TASK_HEAD_RE = /^\s*(?:\[업무\]|#\s*업무\s*[:：]|#(?!#))\s*(.*)$/;
const MD_LINK_RE = /\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/i;
const KEYS = "시작일|마감일|중요|태그";
const URL_RE = /https?:\/\/[^\s<>"'()]+/i;
const BULLET_RE = /^(\s*)(?:[-*•·]|\d{1,2}[.)])\s+(.*)$/;
const pad = (n: number) => String(n).padStart(2, "0");

function validDate(y: number, m: number, d: number): DateStr | null {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const s = `${y}-${pad(m)}-${pad(d)}`;
  if (!isDueDate(s)) return null;
  const dt = new Date(y, m - 1, d);
  return dt.getMonth() === m - 1 ? s : null;
}

/** 월·일만 쓴 날짜의 연도: 기준일보다 6개월 넘게 앞이면 다음 해 */
function withYear(m: number, d: number, base: DateStr): DateStr | null {
  const y = Number(base.slice(0, 4)),
    bm = Number(base.slice(5, 7));
  return validDate(m < bm - 6 ? y + 1 : y, m, d);
}

/** `2026-12-05` · `2026.12.5` · `12/5` · `12월 5일` → 날짜(없으면 null) */
export function parseLooseDate(raw: string, base: DateStr): DateStr | null {
  const s = raw.trim();
  let m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?$/.exec(s);
  if (m) return validDate(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/.](\d{1,2})\.?$/.exec(s);
  if (m) return withYear(Number(m[1]), Number(m[2]), base);
  m = /^(\d{1,2})\s*월\s*(\d{1,2})\s*일$/.exec(s);
  if (m) return withYear(Number(m[1]), Number(m[2]), base);
  return null;
}

const shortDue = (d: DateStr) => `${d.slice(5, 7)}/${d.slice(8, 10)}`;

/** 할 일 줄 끝 `(마감 12/05)`·`★` 떼기 */
function itemMarks(text: string, base: DateStr): { text: string; due: DateStr | null; star: boolean } {
  let t = text.trim(),
    due: DateStr | null = null,
    star = false;
  for (let i = 0; i < 3; i++) {
    const s = /\s*★\s*$/.exec(t);
    if (s) {
      star = true;
      t = t.slice(0, s.index);
      continue;
    }
    const d = /\s*[(（]\s*마감\s*[:：]?\s*([^)）]+?)\s*[)）]\s*$/.exec(t);
    if (d) {
      const parsed = parseLooseDate(d[1]!, base);
      if (parsed) {
        due = parsed;
        t = t.slice(0, d.index);
        continue;
      }
    }
    break;
  }
  return { text: t.trim(), due, star };
}

function headerValue(line: string): [string, string] | null {
  const clean = line.replace(/^\s*(?:[-*•·]\s+)?/, "").replace(/\*\*/g, "");
  const m = /^\s*([^:：]{1,8})\s*[:：]\s*(.*)$/.exec(clean);
  return m ? [m[1]!.replace(/\s+/g, ""), m[2]!.trim()] : null;
}

/**
 * 붙여 넣은 글 손보기: 코드 블록 울타리(```) 줄을 빼고, 줄바꿈이 모두 빠진 한 줄 글(사내 AI 화면에서 복사할 때 흔함)은
 * 표식(`#`·`##`·`- [ ]`·`시작일:`…) 앞에서 줄을 되살린다.
 */
export function normalizeTemplateText(input: string): string {
  let t = input.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");
  t = t
    .split("\n")
    .filter((l) => !/^\s*(?:```|~~~)/.test(l))
    .join("\n");
  if ((t.trim().match(/\n/g) ?? []).length >= 2) return t;
  if (!/(?:^|\s)(?:#{1,3}\s|\[업무\])/.test(t)) return t;
  const sec = "(?:할\\s*일|원문|링크)";
  t = t
    .replace(/\s+(?=#{1,3}\s)/g, "\n")
    .replace(new RegExp(`\\s+(?=\\[(?:업무|${sec.slice(3, -1)})\\])`, "g"), "\n")
    .replace(new RegExp(`^(#{2,3}\\s*${sec}|\\[${sec}\\])[ \\t]+`, "gm"), "$1\n")
    .replace(new RegExp(`\\s+(?=(?:[-*]\\s+)?(?:${KEYS})\\s*[:：])`, "g"), "\n");
  // 할 일·링크 구역의 목록 줄 나누기(원문은 그대로)
  let section = "head";
  return t
    .split("\n")
    .flatMap((line) => {
      const m = SECTION_RE.exec(line);
      if (m) {
        section = (m[1] ?? m[2] ?? "").replace(/\s/g, "");
        return [line];
      }
      if (section !== "할일" && section !== "링크") return [line];
      return line.split(/\s+(?=[-*]\s)/).filter((x) => x.trim());
    })
    .join("\n");
}

/** 템플릿 글 읽기. today = 시작일이 없을 때의 날짜 */
export function parseTaskTemplate(input: string, today: DateStr): TemplateResult {
  const text = normalizeTemplateText(input);
  if (!text.trim()) return { kind: "empty", plan: null, problem: null, warnings: [] };
  const lines = text.split("\n");
  const headAt = lines.findIndex((l) => TASK_HEAD_RE.test(l));
  if (headAt < 0) return { kind: "raw", plan: null, problem: null, warnings: [] };

  const warnings: string[] = [];
  const skip = (l: string) => warnings.push(`넣지 않는 줄: “${l.trim().slice(0, 60)}”`);
  const plan: TaskPlan = {
    name: "",
    startDate: today,
    dueDate: null,
    important: false,
    tags: [],
    items: [],
    original: "",
    links: [],
  };
  let section: "head" | "items" | "original" | "links" = "head";
  let rawDue: string | null = null;
  const original: string[] = [];
  const items: { text: string; depth: 0 | 1; due: DateStr | null; star: boolean }[] = [];
  let problem: string | null = null;

  lines.forEach((line, i) => {
    if (i < headAt) {
      if (line.trim()) skip(line);
      return;
    }
    const sec = SECTION_RE.exec(line);
    if (sec) {
      const name = sec[1] ?? sec[2] ?? "";
      section = name.startsWith("할") ? "items" : name === "원문" ? "original" : "links";
      return;
    }
    if (section === "original") {
      original.push(line);
      return;
    }
    if (!line.trim()) return;
    if (section === "head") {
      const h = TASK_HEAD_RE.exec(line);
      if (h) {
        plan.name = h[1]!.trim();
        return;
      }
      const kv = headerValue(line);
      if (!kv) return skip(line);
      const [key, value] = kv;
      if (key === "시작일") {
        const d = value ? parseLooseDate(value, today) : null;
        if (d) plan.startDate = d;
        else if (value) warnings.push(`시작일을 읽지 못했습니다: “${value}” — 오늘로 넣습니다`);
      } else if (key === "마감일") rawDue = value || null;
      else if (key === "중요") plan.important = /^(예|네|y|yes|o|true|1|★)$/i.test(value);
      else if (key === "태그")
        plan.tags = [
          ...new Set(
            value
              .split(/[\s,，]+/)
              .map(normalizeTagName)
              .filter(Boolean),
          ),
        ];
      else skip(line);
      return;
    }
    if (section === "items") {
      const b = BULLET_RE.exec(line);
      if (!b) return skip(line);
      const indent = b[1]!.replace(/\t/g, "  ").length;
      const m = itemMarks(b[2]!.replace(/^\[[ xX]\]\s*/, "").replace(/\*\*/g, ""), plan.startDate);
      if (!m.text) return;
      items.push({ text: m.text, depth: indent >= 2 && items.length ? 1 : 0, due: m.due, star: m.star });
      return;
    }
    // links — 마크다운 링크 `[제목](주소)` 먼저
    const md = MD_LINK_RE.exec(line);
    if (md) {
      plan.links.push({ title: (md[1]!.trim() || md[2]!).slice(0, 200), url: md[2]! });
      return;
    }
    const u = URL_RE.exec(line);
    if (!u) return skip(line);
    const title = line
      .slice(0, u.index)
      .replace(/^\s*(?:[-*•·]|\d{1,2}[.)])\s*/, "")
      .replace(/[\s:：<-]+$/, "")
      .trim();
    plan.links.push({ title: (title || u[0]).slice(0, 200), url: u[0] });
  });

  if (rawDue) {
    plan.dueDate = parseLooseDate(rawDue, plan.startDate);
    if (!plan.dueDate) warnings.push(`마감일을 읽지 못했습니다: “${rawDue}”`);
  }
  const name = normalizeCategoryName(plan.name);
  if (!name)
    problem = plan.name.trim() ? "업무 이름은 1~40자여야 합니다" : "업무 이름(# 업무: …)을 적어 주세요";
  else plan.name = name;
  if (items.length > TASK_ITEMS_MAX)
    warnings.push(`할 일은 ${TASK_ITEMS_MAX}줄까지 — ${items.length - TASK_ITEMS_MAX}줄은 넣지 않습니다`);
  plan.items = items.slice(0, TASK_ITEMS_MAX).map((it) => {
    const due = it.depth === 0 ? (it.due ?? plan.dueDate) : null;
    return {
      text: it.text.slice(0, 2000),
      depth: it.depth,
      dueDate: due,
      // 마감이 있으면 ★도 함께(improve-1104v10 규칙)
      flagged: it.depth === 0 && (it.star || plan.important || !!due),
    };
  });
  if (plan.tags.length > TASK_TAGS_MAX) {
    warnings.push(`태그는 ${TASK_TAGS_MAX}개까지 넣습니다`);
    plan.tags = plan.tags.slice(0, TASK_TAGS_MAX);
  }
  if (plan.links.length > TASK_LINKS_MAX) {
    warnings.push(`링크는 ${TASK_LINKS_MAX}개까지 넣습니다`);
    plan.links = plan.links.slice(0, TASK_LINKS_MAX);
  }
  plan.original = original.join("\n").trim().slice(0, TASK_ORIGINAL_MAX);
  return { kind: "template", plan, problem, warnings };
}

/** 계획 → 템플릿 글(마크다운 — 초안·내 템플릿 저장에 같이 씀) */
export function formatTaskTemplate(p: TaskPlan): string {
  const out = [`# 업무: ${p.name}`, "", `- 시작일: ${p.startDate}`];
  if (p.dueDate) out.push(`- 마감일: ${p.dueDate}`);
  if (p.important) out.push("- 중요: 예");
  if (p.tags.length) out.push(`- 태그: ${p.tags.map((t) => `#${t}`).join(" ")}`);
  out.push("", "## 할 일", "");
  for (const it of p.items) {
    const due = it.dueDate && it.dueDate !== p.dueDate ? ` (마감 ${shortDue(it.dueDate)})` : "";
    out.push(`${it.depth ? "  " : ""}- [ ] ${it.text}${due}`);
  }
  out.push("", "## 원문", "", p.original, "", "## 링크", "");
  for (const l of p.links) out.push(l.title === l.url ? `- <${l.url}>` : `- [${l.title}](${l.url})`);
  return (
    out
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trimEnd() + "\n"
  );
}

/** 빈 템플릿(마크다운) */
export function blankTaskTemplate(today: DateStr): string {
  return [
    "# 업무: ",
    "",
    `- 시작일: ${today}`,
    "- 마감일: ",
    "- 중요: 아니오",
    "- 태그: ",
    "",
    "## 할 일",
    "",
    "- [ ] ",
    "  - [ ] ",
    "",
    "## 원문",
    "",
    "",
    "## 링크",
    "",
    "- [제목](https://)",
    "",
  ].join("\n");
}

/** 사내 AI에 붙여 넣을 지시문(클립보드 다리 — 앱은 보내지 않는다). 답은 마크다운 코드 블록 하나 또는 .md 파일로 */
export function taskTemplatePrompt(today: DateStr): string {
  return [
    "아래 [원문]을 읽고, 다음 마크다운 템플릿 형식 그대로 채워 주세요.",
    "답은 ```markdown 코드 블록 하나로만 쓰고(줄바꿈 유지), 블록 밖의 설명은 쓰지 마세요. 파일로 줄 수 있으면 .md 파일로 주세요.",
    "",
    "규칙:",
    "- `# 업무:` 뒤에 업무 이름(40자 이내)",
    `- 시작일·마감일: YYYY-MM-DD (모르면 시작일은 ${today}, 마감일은 비움)`,
    "- 중요: 예 또는 아니오 · 태그: #태그 여러 개",
    "- `## 할 일`: 해야 할 일을 `- [ ] ` 줄로, 세부는 두 칸 들여쓴 `- [ ] `. 날짜가 있으면 줄 끝에 (마감 MM/DD)",
    "- `## 원문`: 원문을 그대로",
    "- `## 링크`: 원문의 주소를 `- [제목](주소)` 줄로",
    "",
    "템플릿:",
    "```markdown",
    blankTaskTemplate(today).trimEnd(),
    "```",
    "",
    "[원문]",
    "(여기에 메일·문서 내용을 붙여 넣으세요)",
    "",
  ].join("\n");
}

/** 원문 줄의 날짜 표현(`12/5까지`·`12월 12일까지`·`(~12/5)`)을 떼어 마감으로 */
function rawDue(text: string, base: DateStr): { text: string; due: DateStr | null } {
  const patterns = [
    /\s*[(（]\s*~?\s*([^()（）]*?\d[^()（）]*?)\s*(?:까지)?\s*[)）]\s*$/,
    /\s*[-–—~,]?\s*((?:\d{4}[-./])?\d{1,2}[-./]\d{1,2}\.?|\d{1,2}\s*월\s*\d{1,2}\s*일)\s*까지\s*$/,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (!m) continue;
    const d = parseLooseDate(m[1]!.replace(/까지$/, "").trim(), base);
    if (d)
      return {
        text: text
          .slice(0, m.index)
          .replace(/[\s,–—-]+$/, "")
          .trim(),
        due: d,
      };
  }
  return { text: text.trim(), due: null };
}

/** 원문(메일·문서 일부) → 템플릿 초안(규칙만). 업무 이름 = 제목 줄 또는 첫 줄 */
export function draftFromRaw(input: string, today: DateStr): TaskPlan {
  const text = input.replace(/\r\n?/g, "\n").trim();
  const lines = text.split("\n");
  const subject = lines
    .map((l) => /^\s*(?:제목|subject)\s*[:：]\s*(.+)$/i.exec(l)?.[1])
    .find((x): x is string => !!x);
  const first = lines.find((l) => l.trim() && !URL_RE.test(l.trim().split(/\s+/)[0] ?? ""));
  const name = (subject ?? first ?? "")
    .replace(/^\s*(?:[-*•·]|\d{1,2}[.)])\s+/, "")
    .replace(/^(?:re|fw|fwd)\s*:\s*/i, "")
    .trim()
    .slice(0, 40)
    .trim();
  const items: TaskPlanItem[] = [];
  for (const l of lines) {
    const b = BULLET_RE.exec(l);
    if (!b || items.length >= TASK_ITEMS_MAX) continue;
    const body = b[2]!.trim();
    if (!body || /^https?:\/\/\S+$/i.test(body)) continue;
    const { text: t, due } = rawDue(body.replace(URL_RE, "").trim() || body, today);
    if (!t) continue;
    const depth: 0 | 1 = b[1]!.replace(/\t/g, "  ").length >= 2 && items.length ? 1 : 0;
    items.push({ text: t.slice(0, 2000), depth, dueDate: depth ? null : due, flagged: depth === 0 && !!due });
  }
  const seen = new Set<string>();
  const links: TaskPlan["links"] = [];
  for (const m of text.matchAll(new RegExp(URL_RE.source, "gi"))) {
    const url = m[0].replace(/[.,]+$/, "");
    if (seen.has(url) || links.length >= TASK_LINKS_MAX) continue;
    seen.add(url);
    links.push({ title: url, url });
  }
  return {
    name,
    startDate: today,
    dueDate: null,
    important: false,
    tags: [],
    items,
    original: text.slice(0, TASK_ORIGINAL_MAX),
    links,
  };
}

/** 내 템플릿 설정 검사 — 최대 20개, 이름 1~30자, 본문 2만 자 */
export function validTaskTemplates(v: unknown): TaskTemplate[] {
  if (!Array.isArray(v)) return [];
  const out: TaskTemplate[] = [];
  const ids = new Set<string>();
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const { id, name, body } = x as Record<string, unknown>;
    if (typeof id !== "string" || !id || id.length > 64 || ids.has(id)) continue;
    if (typeof name !== "string" || typeof body !== "string") continue;
    const n = name.trim().replace(/\s+/g, " ").slice(0, 30);
    if (!n) continue;
    ids.add(id);
    out.push({ id, name: n, body: body.slice(0, TASK_ORIGINAL_MAX) });
    if (out.length >= TASK_TEMPLATES_MAX) break;
  }
  return out;
}

/** 가져오기 결과 — [되돌리기]에 그대로 넘긴다 */
export interface ImportTaskResult {
  categoryId: string;
  categoryName: string;
  /** 업무를 새로 만들었음(되돌리면 업무까지 지움) */
  created: boolean;
  date: DateStr;
  /** 기존 업무 시작일을 앞당겼으면 예전 시작일 */
  prevStart: DateStr | null;
  itemIds: string[];
  newTagIds: string[];
  tagLinks: string[];
  cabinetMade: string[];
  cabinetLinked: string[];
  noteId: string | null;
}

/** 평문 → 업무노트 본문(문단마다, 빈 줄 = 빈 문단) */
export function textContent(text: string): PMNode {
  return {
    type: "doc",
    content: text
      .replace(/\r\n?/g, "\n")
      .trim()
      .split("\n")
      .map((l) => (l ? { type: "paragraph", content: [{ type: "text", text: l }] } : { type: "paragraph" })),
  };
}
