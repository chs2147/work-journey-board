/* global document, confirm, crypto, setTimeout, clearTimeout, addEventListener, removeEventListener */
import { summaryData } from "/assets/summary-data.js";

const warning = (event) => {
  event.preventDefault();
  event.returnValue = "";
};
const limit = 20_000;

function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}

export function mountWeeklySummary(container, { request, applyRecord, reload, recover }) {
  const sheet = node("article", "", "summary-sheet");
  sheet.setAttribute("aria-label", "주간 요약 본문");
  sheet.innerHTML = `
    <header class="summary-heading"><h2></h2><p class="record-meta"></p></header>
    <div class="summary-controls">
      <button type="button" class="quiet" data-action="final">최종본</button>
      <button type="button" class="quiet" data-action="auto">자동 집계</button>
      <label><input type="checkbox">메모 포함</label>
    </div>
    <div class="summary-body"></div>
    <div class="summary-editor" hidden>
      <label for="summary-edited-text">수정본 본문</label>
      <textarea id="summary-edited-text" rows="10" maxlength="${limit}"></textarea>
    </div>
    <div class="summary-feedback" role="status"></div>
    <div class="summary-actions summary-controls"></div>`;
  container.append(sheet);
  const pick = (selector) => sheet.querySelector(selector);
  const body = pick(".summary-body");
  const editor = pick(".summary-editor");
  const input = editor.querySelector("textarea");
  const memo = pick("input");
  const status = pick(".summary-feedback");
  const actions = pick(".summary-actions");
  const finalButton = pick('[data-action="final"]');
  const autoButton = pick('[data-action="auto"]');
  let rows, date, data, includeMemo;
  let writable = false;
  let showAuto = false;
  let comparing = false;
  let draft, undo, timer;
  let saving = false;
  let stopped = false;

  function quiet(text, run, primary = false) {
    const button = node("button", text, primary ? "primary" : "quiet");
    button.type = "button";
    button.disabled = saving;
    button.addEventListener("click", run);
    return button;
  }

  function renderBody() {
    body.replaceChildren();
    if (draft) {
      if (draft.latest) {
        const panel = node("section", "", "summary-conflict");
        const latest = draft.latest;
        panel.append(
          node("h3", "서버에 저장된 요약"),
          node("p", latest.edited ?? latest.ai ?? latest.auto, "summary-text"),
        );
        body.append(panel);
      }
      return;
    }
    if (comparing) {
      const comparison = node("div", "", "summary-comparison");
      for (const [title, text] of [
        ["현재 자동 집계", data.auto],
        ["저장된 수정본", data.edited],
      ]) {
        const section = node("section");
        section.append(node("h3", title), node("p", text, "summary-text"));
        comparison.append(section);
      }
      body.append(comparison);
      return;
    }
    if (!showAuto && data.version !== "auto") {
      body.append(node("p", data.version === "edited" ? data.edited : data.ai, "summary-text"));
      return;
    }
    const { input: week } = data;
    const groups = new Map();
    for (const entry of week.items) {
      if (!entry.text.trim()) continue;
      if (!groups.has(entry.categoryId)) groups.set(entry.categoryId, []);
      groups.get(entry.categoryId).push(entry);
    }
    const empty = [];
    for (const category of week.categories) {
      const entries = groups.get(category.id);
      if (!entries) {
        empty.push(category.name);
        continue;
      }
      const section = node("section", "", "summary-work work-stripe");
      section.dataset.workColor = category.color;
      section.append(node("h3", category.name));
      const list = node("ul", "", "record-list");
      for (const entry of entries) {
        const item = node("li", "", entry.depth ? "summary-entry sub-record" : "summary-entry");
        const time = node("time", entry.date.slice(5).replace("-", "/"), "record-meta");
        time.dateTime = entry.date;
        item.append(time, node("span", entry.text, "summary-text"));
        list.append(item);
      }
      section.append(list);
      body.append(section);
    }
    if (data.includeMemo && week.memo.trim()) {
      const section = node("section", "", "summary-work");
      section.append(node("h3", "주간 메모"), node("p", week.memo, "summary-text"));
      body.append(section);
    }
    if (data.markLine) body.append(node("p", data.markLine, "summary-text"));
    if (empty.length) body.append(node("p", "이번 주 기록 없음 · " + empty.join(", "), "summary-text"));
    if (!body.children.length) body.append(node("p", "이번 주에 표시할 기록이 없습니다.", "summary-text"));
  }

  function render() {
    pick("h2").textContent = data.label;
    pick(".summary-heading .record-meta").textContent = draft
      ? "수정본 편집"
      : comparing
        ? "수정본 비교"
        : showAuto || data.version === "auto"
          ? "자동 집계"
          : data.version === "edited"
            ? "수정본"
            : "AI 요약";
    finalButton.setAttribute("aria-pressed", String(!showAuto && !comparing));
    autoButton.setAttribute("aria-pressed", String(showAuto && !comparing));
    finalButton.disabled = autoButton.disabled = memo.disabled = Boolean(draft) || saving;
    memo.checked = data.includeMemo;
    editor.hidden = !draft;
    input.readOnly = saving;
    renderBody();
    actions.replaceChildren();
    if (!writable) return;
    if (draft) {
      if (draft.conflict) {
        actions.append(quiet("서버 수정본 확인", inspectConflict));
        if (draft.latest) actions.append(quiet("내 수정본으로 다시 저장", replaceConflict));
      } else {
        actions.append(quiet("저장", () => void saveDraft(true), true));
        actions.append(quiet("자동 집계로 다시 쓰기", rebuildDraft));
      }
      actions.append(quiet("편집 닫기", closeDraft));
      return;
    }
    if (data.edited !== null) {
      actions.append(quiet("수정본 편집", () => startDraft(data.edited, data.savedBasis ?? data.basis)));
      actions.append(
        quiet(comparing ? "비교 닫기" : "자동 집계와 비교", () => {
          comparing = !comparing;
          render();
        }),
      );
      if (basisChanged()) actions.append(quiet("기록 변경 확인", () => void submit(data.edited, data.basis)));
      actions.append(quiet("수정본 삭제", removeDraft));
    } else {
      actions.append(quiet("수정본 만들기", () => startDraft(data.auto, data.basis), true));
      if (undo) actions.append(quiet("삭제 되돌리기", () => void submit(undo.text, undo.basis)));
    }
  }

  function basisChanged() {
    return data.edited !== null && data.savedBasis && data.savedBasis !== data.basis;
  }

  function set(message) {
    status.textContent = message || (basisChanged() ? "수정본을 만든 뒤 주간 기록이 변경됐습니다." : "");
  }

  function startDraft(text, basis) {
    text = text.slice(0, limit);
    showAuto = comparing = false;
    draft = { text, basis, original: data.edited, base: data, attempt: null, conflict: false, latest: null };
    input.value = text;
    if (text !== data.edited) addEventListener("beforeunload", warning);
    set("");
    render();
    input.focus();
  }

  function endDraft() {
    clearTimeout(timer);
    removeEventListener("beforeunload", warning);
    draft = undefined;
  }

  function closeDraft() {
    if (!canLeave()) return;
    endDraft();
    set("");
    render();
    actions.querySelector("button")?.focus();
  }

  function canLeave() {
    return (
      !saving &&
      (!draft ||
        (draft.text === draft.original && !draft.conflict) ||
        confirm("저장하지 않은 요약을 버릴까요?"))
    );
  }

  async function inspectConflict() {
    if (!(await reload()) || !draft) return;
    draft.latest = data;
    set("서버 요약을 확인한 뒤 현재 입력을 다시 저장할 수 있습니다.");
    render();
  }

  function replaceConflict() {
    if (!draft.latest || !confirm("서버 수정본을 지금 입력한 내용으로 바꿀까요?")) return;
    draft.base = draft.latest;
    draft.attempt = null;
    draft.conflict = false;
    void saveDraft(true);
  }

  function rebuildDraft() {
    if (!confirm("입력한 수정본을 현재 자동 집계 내용으로 바꿀까요?")) return;
    input.value = data.auto.slice(0, limit);
    draft.basis = data.basis;
    queueDraft();
  }

  function queueDraft() {
    draft.text = input.value.slice(0, limit);
    draft.attempt = null;
    addEventListener("beforeunload", warning);
    clearTimeout(timer);
    if (draft.conflict) return;
    set("저장 대기 중");
    timer = setTimeout(() => void saveDraft(false), 700);
  }

  async function saveDraft(close) {
    if (!draft || draft.conflict) return;
    clearTimeout(timer);
    if (draft.text === draft.original && draft.basis === draft.base.savedBasis) {
      if (close) closeDraft();
      return;
    }
    const saved = await submit(draft.text, draft.basis, draft);
    if (!saved || !draft) return;
    removeEventListener("beforeunload", warning);
    draft.original = draft.text;
    draft.base = data;
    draft.attempt = null;
    if (close) endDraft();
    render();
    if (close) actions.querySelector("button")?.focus();
  }

  function removeDraft() {
    if (!confirm("이 주의 수정본을 삭제할까요?")) return;
    const previous = { text: data.edited, basis: data.savedBasis ?? data.basis };
    void submit(null, null).then((saved) => {
      if (saved) {
        undo = previous;
        render();
      }
    });
  }

  async function submit(text, basis, editDraft) {
    if (saving || !writable) return false;
    const base = editDraft?.base ?? data;
    const attempt = editDraft?.attempt ?? {
      opId: crypto.randomUUID(),
      weekId: base.weekId,
      edit: base.edit,
      ai: base.ai,
      text,
      basis,
      editedAt: new Date().toISOString(),
    };
    if (editDraft) editDraft.attempt = attempt;
    saving = true;
    set("서버에 저장하는 중");
    render();
    try {
      const response = await request("/summary", attempt);
      if (stopped) return false;
      applyRecord(response.record);
      if (text !== null) undo = undefined;
      set(text === null ? "수정본을 삭제했습니다." : "수정본을 저장했습니다.");
      return true;
    } catch (error) {
      if (stopped) return false;
      if (error.status === 401 || error.status === 404) {
        recover(error);
      } else if (error.message === "SUMMARY_CONFLICT") {
        if (editDraft) {
          editDraft.conflict = true;
          editDraft.attempt = null;
          set("다른 기기에서 요약을 변경했습니다. 입력한 내용은 유지했습니다.");
        } else {
          await reload();
          set("다른 기기에서 요약을 변경했습니다. 서버 요약을 확인해 주세요.");
        }
      } else {
        set(
          error.message === "SPACE_LIMIT"
            ? "공간의 저장 한도에 도달했습니다."
            : "요약을 저장하지 못했습니다. 다시 시도해 주세요.",
        );
      }
      return false;
    } finally {
      saving = false;
      if (!stopped) render();
    }
  }

  finalButton.addEventListener("click", () => {
    showAuto = comparing = false;
    render();
  });
  autoButton.addEventListener("click", () => {
    showAuto = true;
    comparing = false;
    render();
  });
  memo.addEventListener("change", () => {
    includeMemo = memo.checked;
    showAuto = true;
    update(date, rows, writable);
  });
  input.addEventListener("input", queueDraft);

  function update(nextDate, nextRows, canWrite) {
    const previous = data?.weekId;
    const next = summaryData(nextRows, nextDate, includeMemo);
    if (previous !== next.weekId) {
      endDraft();
      showAuto = comparing = false;
      undo = undefined;
    }
    rows = nextRows;
    date = nextDate;
    data = next;
    writable = canWrite;
    if (!draft && !saving) set("");
    render();
  }

  return {
    update,
    canLeave,
    current() {
      const notes = showAuto ? data.auto : (data.edited ?? data.ai ?? data.auto);
      return { label: data.label, notes };
    },
    reset() {
      stopped = true;
      endDraft();
    },
  };
}
