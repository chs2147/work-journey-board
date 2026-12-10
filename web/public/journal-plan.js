/* global document, confirm */
const element = (tag, text, css) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (css) node.className = css;
  return node;
};
const option = (value, text) => Object.assign(element("option", text), { value });

export function mountJournalPlan(trigger, { request, selectedDate, canOpen, saved, recover }) {
  trigger.onclick = async () => {
    if (!canOpen() || trigger.disabled) return;
    trigger.disabled = true;
    const date = selectedDate();
    try {
      const options = await request("/journal-plan", { action: "options", date });
      if (!trigger.isConnected || date !== selectedDate()) return;
      open(options, date);
    } catch (error) {
      recover(error);
    } finally {
      trigger.disabled = false;
    }
  };

  function open(options, date) {
    const dialog = element("dialog", "", "record-dialog");
    dialog.setAttribute("aria-label", "반복 업무와 가져오기");
    const form = element("form", "", "record-editor");
    form.append(element("h2", "반복 업무와 가져오기"));
    const section = element("div");
    const feedback = element("p");
    feedback.setAttribute("role", "status");
    const list = element("ul");
    const actions = element("div", "", "actions");
    const preview = element("button", "미리보기", "quiet");
    preview.type = "submit";
    const save = element("button", "적용", "primary");
    save.type = "button";
    save.disabled = true;
    const close = element("button", "닫기", "quiet");
    close.type = "button";
    const field = (host, title, node) => {
      const label = element("label", title);
      label.append(node);
      host.append(label);
      return node;
    };
    const select = (host, title, choices) => {
      const control = field(host, title, element("select"));
      control.append(...choices.map(([id, label]) => option(id, label)));
      return control;
    };
    const input = (title, type, value = "") =>
      field(section, title, Object.assign(element("input"), { type, value }));
    const kind = select(form, "작업", [
      ["repeat-create", "기록을 매주 반복"],
      ["repeat-update", "반복 규칙 관리"],
      ["repeat-delete", "반복 규칙 삭제"],
      ["repeat-apply", "이 주의 반복 기록 가져오기"],
      ["carry", "과거 기록 일괄 가져오기"],
      ["template-import", "업무 템플릿 가져오기"],
      ["template-save", "내 템플릿에 저장"],
      ["template-delete", "내 템플릿 삭제"],
    ]);
    actions.append(preview, save, close);
    form.append(section, feedback, list, actions);
    dialog.append(form);
    document.body.append(dialog);
    let busy = false;
    let ticket;
    let draftText = "";
    let values;
    const clear = () => {
      ticket = undefined;
      save.disabled = true;
      list.replaceChildren();
      feedback.textContent = "";
    };
    function fields() {
      clear();
      section.replaceChildren();
      if (kind.value === "repeat-create") {
        const source = select(
          section,
          "반복할 본 항목",
          options.groups.map(({ key, text, category }) => [key, category + " · " + text]),
        );
        const important = input("생성 시 중요 표시", "checkbox");
        values = () => ({ source: source.value, important: important.checked });
      } else if (kind.value === "repeat-delete") {
        const rule = select(
          section,
          "삭제할 반복 규칙",
          options.rules.map(({ id, text }) => [id, text]),
        );
        values = () => ({ rule: rule.value });
      } else if (kind.value === "repeat-update") {
        const rule = select(
          section,
          "반복 규칙",
          options.rules.map(({ id, text }) => [id, text]),
        );
        const day = select(
          section,
          "요일",
          ["월", "화", "수", "목", "금", "토", "일"].map((label, i) => [i + 1, label]),
        );
        const end = input("종료 주에 속한 날짜", "date");
        const text = input("본 항목 문구", "text");
        text.maxLength = 2000;
        const important = input("생성 시 중요 표시", "checkbox");
        const update = () => {
          const selected = options.rules.find(({ id }) => id === rule.value);
          day.value = selected?.day ?? 1;
          end.value = selected?.endDate ?? "";
          text.value = selected?.text ?? "";
          important.checked = selected?.important ?? false;
        };
        rule.onchange = update;
        update();
        values = () => ({
          rule: rule.value,
          day: Number(day.value),
          end: end.value,
          text: text.value,
          important: important.checked,
        });
      } else if (kind.value === "carry") {
        const category = select(section, "대상 업무", [
          ["", "진행 중 업무 전체"],
          ...options.categories.map(({ id, name }) => [id, name]),
        ]);
        const source = input("원본 날짜 · 비우면 직전 기록", "date");
        source.max = date;
        values = () => ({ category: category.value, source: source.value });
      } else if (kind.value === "template-import" || kind.value === "template-save") {
        const stored = select(section, "내 템플릿", [
          ["", "직접 입력"],
          ...options.templates.map(({ id, name }) => [id, name]),
        ]);
        const name = kind.value === "template-save" ? input("저장 이름", "text") : null;
        if (name) name.maxLength = 30;
        const text = field(section, "템플릿 본문", element("textarea"));
        text.rows = 9;
        text.maxLength = 20000;
        text.value = draftText;
        text.placeholder = "# 업무: 업무 이름\n\n## 할 일\n- 본 항목";
        stored.onchange = () => {
          text.value = options.templates.find(({ id }) => id === stored.value)?.body ?? "";
          draftText = text.value;
        };
        text.oninput = () => {
          draftText = text.value;
        };
        const existing = name ? null : input("같은 이름의 진행 중 업무에 추가", "checkbox");
        values = () => ({
          text: text.value,
          ...(name ? { name: name.value } : { existing: existing.checked }),
        });
      } else if (kind.value === "template-delete") {
        const stored = select(
          section,
          "삭제할 템플릿",
          options.templates.map(({ id, name }) => [id, name]),
        );
        values = () => ({ template: stored.value });
      } else values = () => ({});
    }
    kind.onchange = fields;
    section.addEventListener("input", clear);
    section.addEventListener("change", clear);
    fields();

    const fail = (error) => {
      if ([401, 404].includes(error.status)) {
        dialog.close();
        recover(error);
        return;
      }
      feedback.textContent =
        error.status === 409
          ? "공간의 기록이 바뀌었습니다. 미리보기로 다시 확인해 주세요."
          : error.status === 400
            ? "입력한 날짜, 선택 항목과 템플릿 형식을 확인해 주세요."
            : error.status === 413
              ? "한 번에 반영할 내용이 너무 많습니다. 범위를 줄여 주세요."
              : "연결을 확인하고 다시 시도해 주세요.";
      if (error.status === 409) ticket = undefined;
    };
    const lock = (value) => {
      busy = value;
      for (const control of form.elements) control.disabled = value;
      save.disabled = value || !ticket;
    };
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (busy) return;
      clear();
      const inputValues = values();
      lock(true);
      try {
        const plan = await request("/journal-plan", { ...inputValues, action: kind.value, date });
        ticket = plan.ticket;
        feedback.textContent = plan.summary;
        list.append(
          ...plan.preview.map(({ date, text, depth }) =>
            element("li", [date, (depth ? "  └ " : "") + text].filter(Boolean).join(" · ")),
          ),
        );
        list.append(...(plan.warnings ?? []).map((warning) => element("li", warning)));
      } catch (error) {
        fail(error);
      } finally {
        lock(false);
      }
    };
    save.onclick = async () => {
      if (busy || !ticket) return;
      if (kind.value === "template-delete" && !confirm("저장한 템플릿을 삭제할까요?")) return;
      if (
        kind.value === "repeat-delete" &&
        !confirm("반복 규칙을 삭제할까요? 이미 생성한 기록은 유지됩니다.")
      )
        return;
      lock(true);
      try {
        await request("/journal-plan", { action: "commit", ticket });
        dialog.close();
        await saved();
      } catch (error) {
        fail(error);
      } finally {
        lock(false);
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
      trigger.focus();
    };
    dialog.showModal();
  }
}
