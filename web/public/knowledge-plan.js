/* global document, location, URLSearchParams */
const build = (tag, text, css) => {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  if (css) item.className = css;
  return item;
};
const button = (name) => Object.assign(build("button", name, "quiet"), { type: "button" });
const types = { solution: "해결", decision: "결정", learning: "학습", guide: "가이드" };
const statuses = { draft: "초안", reviewed: "검토함", archived: "보관" };

export async function openKnowledgePlan(trigger, { request, card, workspace, date, recover }) {
  if (trigger.disabled) return;
  trigger.disabled = true;
  let options;
  try {
    options = await request("/journal-plan", { action: "knowledge-options", card });
  } catch (error) {
    recover(error);
    return;
  } finally {
    trigger.disabled = false;
  }
  const title = card ? "지식 카드와 출처 관리" : "지식 카드 만들기";
  const dialog = build("dialog", "", "record-dialog");
  dialog.setAttribute("aria-label", title);
  const form = build("form", "", "record-editor");
  form.append(build("h2", title));
  const feedback = build("p");
  feedback.setAttribute("role", "status");
  const labelled = (text, control) => {
    const field = build("label", text);
    field.append(control);
    return field;
  };
  const addField = (label, control) => {
    form.append(labelled(label, control));
    return control;
  };
  const field = (key, title, limit, multiline) => {
    const area = addField(title, build(multiline ? "textarea" : "input"));
    area.name = key;
    area.maxLength = limit;
    area.value = options.card?.[key] ?? "";
    if (multiline) area.rows = key === "body" ? 5 : 2;
    return area;
  };
  function choices(name, label, values, selected) {
    const select = addField(label, build("select"));
    select.name = name;
    for (const [value, text] of Object.entries(values))
      select.add(Object.assign(build("option", text), { value }));
    select.value = selected ?? Object.keys(values)[0];
    return select;
  }
  const fields = [
    field("title", "제목", 120, false),
    choices("type", "유형", types, options.card?.card_type),
    choices("status", "상태", statuses, options.card?.status),
    field("summary", "요약", 300, true),
    field("conditions", "적용 조건", 1000, true),
    field("body", "본문", 10000, true),
  ];
  fields[0].required = true;
  const related = build("details");
  related.append(build("summary", "관련 업무"));
  const checks = options.categories.map(({ id, name, selected }) => {
    const input = Object.assign(build("input"), { type: "checkbox", checked: selected, value: id });
    related.append(labelled(name, input));
    return input;
  });
  form.append(related);
  const selected = new Map(options.selected.map(({ key, label }) => [key, label]));
  const refresh = new Set();
  const query = addField("출처 검색", Object.assign(build("input"), { type: "search", maxLength: 120 }));
  const find = button("검색");
  form.append(find);
  const candidates = addField("출처 선택", build("select"));
  const add = button("출처 추가");
  const sources = build("ul", "", "knowledge-source-selection");
  form.append(add, sources);
  function drawCandidates(list) {
    candidates.replaceChildren(
      ...list.map(({ key, label }) => Object.assign(build("option", label), { value: key })),
    );
    add.disabled = !list.length;
  }
  function drawSources() {
    sources.replaceChildren(
      ...[...selected].map(([key, label]) => {
        const item = build("li");
        const remove = button("제거");
        remove.setAttribute("aria-label", label + " 제거");
        remove.onclick = () => {
          selected.delete(key);
          refresh.delete(key);
          invalidate();
          drawSources();
        };
        item.append(build("p", label), remove);
        if (options.selected.some((row) => row.key === key)) {
          const recheck = button("다시 확인");
          recheck.setAttribute("aria-pressed", String(refresh.has(key)));
          recheck.onclick = () => {
            if (refresh.has(key)) refresh.delete(key);
            else refresh.add(key);
            recheck.setAttribute("aria-pressed", String(refresh.has(key)));
            invalidate();
          };
          item.append(recheck);
        }
        return item;
      }),
    );
  }
  add.onclick = () => {
    const source = candidates.selectedOptions[0];
    if (!source) return;
    if (selected.size >= 50 && !selected.has(source.value)) {
      feedback.textContent = "출처는 최대 50개까지 선택할 수 있습니다.";
      return;
    }
    selected.set(source.value, source.textContent);
    invalidate();
    drawSources();
  };
  find.onclick = async () => {
    if (busy) return;
    find.disabled = true;
    try {
      const result = await request("/journal-plan", {
        action: "knowledge-options",
        card,
        query: query.value,
      });
      drawCandidates(result.candidates);
      feedback.textContent = result.candidates.length ? "" : "검색 결과가 없습니다.";
    } catch (error) {
      errorMessage(error);
    } finally {
      find.disabled = false;
    }
  };
  query.onkeydown = (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      find.click();
    }
  };
  const actions = build("div", "", "actions");
  const save = Object.assign(build("button", "저장", "primary"), { type: "submit" });
  const close = button("닫기");
  actions.append(save, close);
  form.append(feedback, actions);
  dialog.append(form);
  document.body.append(dialog);
  let pending;
  let busy = false;
  function invalidate() {
    pending = undefined;
  }
  form.oninput = invalidate;
  function errorMessage(error) {
    if ([401, 404].includes(error.status)) {
      dialog.close();
      recover(error);
      return;
    }
    feedback.textContent =
      error.status === 409
        ? "워크스페이스 기록이 먼저 바뀌었습니다. 화면을 새로고침하고 다시 열어 주세요."
        : error.status === 400
          ? "제목과 출처를 확인해 주세요. 다시 확인할 출처는 원본이 필요합니다."
          : "저장 결과를 확인하지 못했습니다. 다시 시도해 주세요.";
    if (error.status === 409) save.disabled = true;
  }
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    for (const control of form.elements) control.disabled = true;
    try {
      pending ??= await request("/journal-plan", {
        action: "knowledge-save",
        card,
        fields: Object.fromEntries(fields.map(({ name, value }) => [name, value])),
        selected: [...selected.keys()],
        categories: checks.filter(({ checked }) => checked).map(({ value }) => value),
        refresh: [...refresh],
      });
      await request("/journal-plan", { action: "commit", ticket: pending.ticket });
      location.assign(
        "/app/" + workspace + "/knowledge?" + new URLSearchParams({ card: pending.cardKey, date }),
      );
    } catch (error) {
      for (const control of form.elements) control.disabled = false;
      errorMessage(error);
    } finally {
      busy = false;
    }
  };
  close.onclick = () => {
    if (!busy) dialog.close();
  };
  dialog.oncancel = (event) => {
    if (busy) event.preventDefault();
  };
  dialog.onclose = () => {
    dialog.remove();
    if (trigger.isConnected) trigger.focus();
  };
  drawCandidates(options.candidates);
  drawSources();
  dialog.showModal();
}
