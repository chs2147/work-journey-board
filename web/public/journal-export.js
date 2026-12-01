/* global Blob, document, URL, Worker, setTimeout */
import { toneStatus } from "/assets/status-tone.js";

export function mountJournalExport(container, date, getSnapshot) {
  const form = document.createElement("form");
  form.className = "export-form";
  form.innerHTML = `
    <fieldset class="export-fields">
      <legend class="visually-hidden">내보내기 옵션</legend>
      <div class="export-settings">
        <section class="export-card" aria-labelledby="export-scope">
          <h2 id="export-scope">내보낼 범위</h2>
          <label class="export-field">기간
            <select name="range">
              <option value="selected">선택한 주</option>
              <option value="recent">최근 4주</option>
              <option value="custom">지정 기간</option>
              <option value="all">전체 기간</option>
            </select>
          </label>
          <div class="export-dates" hidden>
            <label class="export-field">시작일<input name="from" type="date" min="1900-01-01" max="9999-12-31" required disabled></label>
            <label class="export-field">종료일<input name="to" type="date" min="1900-01-01" max="9999-12-31" required disabled></label>
          </div>
          <p class="export-hint" id="export-range-hint"></p>
          <details class="export-categories">
            <summary>업무 선택 · 전체 업무</summary>
            <label class="export-option"><input type="checkbox" name="allCategories" checked>전체 업무</label>
            <div class="export-category-list"></div>
          </details>
        </section>
        <section class="export-card" aria-labelledby="export-format">
          <h2 id="export-format">파일 형식</h2>
          <div class="export-format">
            <label class="export-option"><input type="radio" name="format" value="xlsx" checked>Excel (.xlsx)</label>
            <label class="export-option"><input type="radio" name="format" value="md">Markdown (.md)</label>
          </div>
          <fieldset class="export-options" data-format="xlsx">
            <legend>시트 선택</legend>
            <label class="export-option"><input type="checkbox" name="weekly" checked>주간보고</label>
            <label class="export-option"><input type="checkbox" name="ledger" checked>원장</label>
            <label class="export-option"><input type="checkbox" name="summary" checked>주간 요약</label>
          </fieldset>
          <fieldset class="export-options" data-format="md" hidden>
            <legend>포함할 내용</legend>
            <label class="export-option"><input type="checkbox" name="records" checked>업무 기록</label>
            <label class="export-option"><input type="checkbox" name="mdSummary" checked>주간 요약</label>
            <label class="export-option"><input type="checkbox" name="memo" checked>주간 메모 글</label>
          </fieldset>
        </section>
      </div>
    </fieldset>
    <div class="export-actions">
      <button class="primary" type="submit">다운로드</button>
      <button class="quiet" type="button" hidden>취소</button>
      <progress aria-label="파일 생성 진행률" max="1" hidden></progress>
      <p class="export-status" role="status"></p>
    </div>`;
  container.append(form);
  const fields = form.querySelector(".export-fields");
  const range = form.elements.range;
  const { from, to, allCategories } = form.elements;
  const dateFields = form.querySelector(".export-dates");
  const hint = form.querySelector(".export-hint");
  const categoryList = form.querySelector(".export-category-list");
  const categorySummary = form.querySelector(".export-categories summary");
  const download = form.querySelector('button[type="submit"]');
  const cancelButton = form.querySelector('button[type="button"]');
  const status = form.querySelector(".export-status");
  const progress = form.querySelector("progress");
  const excluded = new Set();
  let categories = new Map();
  let worker;

  from.value = date;
  to.value = date;
  range.setAttribute("aria-describedby", hint.id);
  function updateRange() {
    const custom = range.value === "custom";
    dateFields.hidden = from.disabled = to.disabled = !custom;
    hint.textContent = {
      selected: `기준일 ${date}의 주간 기록을 내보냅니다.`,
      recent: `기준일 ${date}가 속한 주와 그 이전 3주를 내보냅니다.`,
      custom: "시작일과 종료일이 포함된 주 전체를 내보냅니다.",
      all: "이 워크스페이스의 첫 기록 주부터 마지막 주까지 내보냅니다.",
    }[range.value];
  }
  updateRange();
  range.addEventListener("change", updateRange);

  function updateSelection() {
    const count = [...categories.keys()].filter((id) => !excluded.has(id)).length;
    allCategories.checked = count === categories.size;
    allCategories.indeterminate = count > 0 && count < categories.size;
    const label = allCategories.checked ? "전체 업무" : `업무 ${count}개`;
    categorySummary.textContent = "업무 선택 · " + label;
  }

  function updateCategories(next) {
    const list = [...next.values()].sort((a, b) => a.sort_order - b.sort_order);
    const before = [...categories.values()];
    if (
      list.length === before.length &&
      list.every((row, index) => row.id === before[index].id && row.name === before[index].name)
    )
      return;
    categories = new Map(list.map((row) => [row.id, row]));
    for (const id of excluded) if (!categories.has(id)) excluded.delete(id);
    categoryList.replaceChildren(
      ...list.map(({ id, name }) => {
        const label = document.createElement("label");
        label.className = "export-option";
        const check = document.createElement("input");
        check.type = "checkbox";
        check.value = id;
        check.checked = !excluded.has(id);
        label.append(check, name);
        return label;
      }),
    );
    updateSelection();
  }

  form.addEventListener("change", ({ target }) => {
    status.textContent = "";
    if (target.name === "format") {
      for (const group of form.querySelectorAll("[data-format]"))
        group.hidden = group.dataset.format !== target.value;
    } else if (target === allCategories) {
      excluded.clear();
      for (const check of categoryList.querySelectorAll("input")) {
        check.checked = allCategories.checked;
        if (!check.checked) excluded.add(check.value);
      }
      updateSelection();
    } else if (categoryList.contains(target)) {
      if (target.checked) excluded.delete(target.value);
      else excluded.add(target.value);
      updateSelection();
    }
    if (target === from || target === to) to.setCustomValidity("");
  });

  function finish(message, tone) {
    worker?.terminate();
    worker = undefined;
    fields.disabled = download.disabled = false;
    cancelButton.hidden = progress.hidden = true;
    if (tone) toneStatus(status, message, tone);
    else status.textContent = message;
    if (cancelButton === document.activeElement || document.activeElement === document.body) download.focus();
  }

  cancelButton.addEventListener("click", () => finish("내보내기를 취소했습니다."));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (worker) return;
    if (range.value === "custom" && from.value > to.value) {
      to.setCustomValidity("종료일은 시작일과 같거나 이후여야 합니다.");
      to.reportValidity();
      return;
    }
    const format = form.elements.format.value;
    const excel = {
      weekly: form.elements.weekly.checked,
      ledger: form.elements.ledger.checked,
      summary: form.elements.summary.checked,
    };
    const markdown = {
      records: form.elements.records.checked,
      summary: form.elements.mdSummary.checked,
      memo: form.elements.memo.checked,
    };
    if (!Object.values(format === "md" ? markdown : excel).some(Boolean)) {
      status.textContent = "내보낼 항목을 하나 이상 선택해 주세요.";
      return;
    }
    const selected = excluded.size ? [...categories.keys()].filter((id) => !excluded.has(id)) : null;
    if (selected?.length === 0) {
      status.textContent = "업무를 하나 이상 선택해 주세요.";
      return;
    }
    const categoryLabel =
      selected?.length === 1
        ? categories.get(selected[0]).name
        : selected
          ? `업무 ${selected.length}개`
          : "전체";
    const choice = {
      format,
      range: range.value,
      date,
      from: from.value,
      to: to.value,
      categories: selected,
      categoryLabel,
      excel,
      markdown,
    };
    fields.disabled = download.disabled = true;
    cancelButton.hidden = progress.hidden = false;
    cancelButton.focus();
    progress.removeAttribute("value");
    status.textContent = "내보낼 기록을 모으는 중";
    const errorMessage = "파일을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.";
    try {
      const job = new Worker("/assets/export-worker.js");
      worker = job;
      job.onerror = () => {
        if (worker === job) finish(errorMessage, "error");
      };
      job.onmessage = ({ data }) => {
        if (worker !== job) return;
        if (Object.hasOwn(data, "progress")) {
          if (data.progress === null) {
            progress.removeAttribute("value");
            status.textContent = "다운로드 파일을 만드는 중";
          } else progress.value = data.progress;
          return;
        }
        if (data.error) {
          finish(
            data.error === "range"
              ? "한 번에 최대 530주까지 내보낼 수 있습니다. 기간을 나눠 주세요."
              : errorMessage,
            "error",
          );
          return;
        }
        const type =
          format === "md"
            ? "text/markdown;charset=utf-8"
            : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        const url = URL.createObjectURL(new Blob([data.bytes], { type }));
        const link = document.createElement("a");
        link.href = url;
        link.download = data.name;
        form.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        finish("다운로드를 시작했습니다.");
      };
      job.postMessage({ ...getSnapshot(), choice });
    } catch {
      finish(errorMessage, "error");
    }
  });
  return {
    updateCategories,
    cancel() {
      worker?.terminate();
      worker = undefined;
    },
  };
}
