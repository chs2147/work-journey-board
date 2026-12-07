/* global document, matchMedia, visualViewport, innerHeight, addEventListener, removeEventListener, navigator, crypto, confirm, requestAnimationFrame, getSelection */
import { toneStatus } from "/assets/status-tone.js";

const kinds = { paragraph: "문단", heading: "제목", bulletList: "글머리표", taskList: "체크 목록" };
const el = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};
function action(label, handler) {
  const button = el("button", label);
  button.type = "button";
  button.className = "quiet";
  button.addEventListener("click", handler);
  return button;
}

export function mountCabiNoteEditor(dialog, { read, save, reload, sourceFor, recover }) {
  const pick = (name) => dialog.querySelector("#cabi-note-" + name);
  const title = pick("title");
  const body = pick("body");
  const status = pick("status");
  const edit = pick("edit");
  const saveButton = pick("save");
  const cancel = pick("cancel");
  const close = pick("close");
  const tools = pick("tools");
  const add = pick("add");
  const format = pick("format");
  const move = pick("move");
  const finish = pick("finish");
  const choices = pick("choices");
  const conflict = pick("conflict");
  const desktop = matchMedia("(min-width: 1024px) and (pointer: fine)");
  let source = null;
  let data = null;
  let draft = null;
  let active = null;
  let opener = null;
  let trigger = null;
  let pending = null;
  let loading = false;
  let writing = false;
  let generation = 0;

  function warn(event) {
    event.preventDefault();
    event.returnValue = "";
  }

  function clearChoices() {
    trigger?.setAttribute("aria-expanded", "false");
    trigger = null;
    choices.hidden = true;
  }

  function syncTools() {
    const focus = document.activeElement;
    const activeInput = focus?.isContentEditable && dialog.contains(focus);
    tools.hidden = !draft || !(desktop.matches || activeInput || tools.contains(focus));
    move.hidden = !desktop.matches;
    finish.hidden = desktop.matches;
    format.disabled = !active?.editable || writing;
    add.disabled = writing;
    move.disabled = !active || writing;
    dialog.toggleAttribute("data-touch", !desktop.matches);
    dialog.toggleAttribute("data-toolbar", !tools.hidden);
    if (tools.hidden) clearChoices();
  }

  function syncViewport() {
    const viewport = visualViewport;
    const inset =
      !desktop.matches && viewport?.scale === 1
        ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop)
        : 0;
    dialog.style.setProperty("--cabi-keyboard-height", inset + "px");
    const focus = document.activeElement;
    if (inset && focus?.isContentEditable && dialog.contains(focus)) {
      const selection = getSelection();
      const caret = selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect().bottom : 0;
      const bottom = caret || focus.getBoundingClientRect().bottom;
      const limit = viewport.height + viewport.offsetTop - tools.offsetHeight - 12;
      if (bottom > limit) pick("scroll").scrollBy(0, bottom - limit);
    }
  }

  function syncState() {
    edit.hidden = !data?.writable || Boolean(draft);
    saveButton.hidden = cancel.hidden = !draft;
    saveButton.disabled = cancel.disabled = close.disabled = writing;
    if (draft) addEventListener("beforeunload", warn);
    else removeEventListener("beforeunload", warn);
    syncTools();
  }

  function focusBlock(block, atEnd = true) {
    const node = body.querySelector(`[data-cabi-block="${draft?.blocks.indexOf(block)}"]`);
    if (!node) return;
    node.focus({ preventScroll: true });
    const selection = getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(!atEnd);
    selection.removeAllRanges();
    selection.addRange(range);
    syncViewport();
  }

  function insertBlock(type, after = active) {
    const block = { index: null, type, text: "", editable: true };
    draft.blocks.splice(draft.blocks.indexOf(after) + 1, 0, block);
    pending = null;
    render(block);
  }

  function render(focus) {
    clearChoices();
    title.textContent = (draft ?? data)?.title ?? "업무노트";
    title.contentEditable = draft && !writing ? "plaintext-only" : "false";
    if (draft) {
      title.setAttribute("role", "textbox");
      title.setAttribute("aria-label", "노트 제목");
    } else {
      title.removeAttribute("role");
      title.removeAttribute("aria-label");
    }
    body.replaceChildren();
    for (const [i, block] of ((draft ?? data)?.blocks ?? []).entries()) {
      const text = el(block.type === "heading" ? "h3" : "p", block.text);
      text.className = "cabi-note-block";
      if (draft && block.editable && !writing) {
        text.dataset.cabiBlock = i;
        text.contentEditable = "plaintext-only";
        text.dataset.placeholder = kinds[block.type] + " 입력";
        text.setAttribute("role", "textbox");
        text.setAttribute("aria-label", kinds[block.type] + " " + (i + 1));
        text.setAttribute("aria-multiline", "true");
        text.addEventListener("focus", () => {
          active = block;
        });
        text.addEventListener("input", () => {
          block.text = text.innerText;
          pending = null;
        });
        text.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
          event.preventDefault();
          insertBlock(block.type === "heading" ? "paragraph" : block.type, block);
        });
      }
      if (block.type === "protected") {
        const retained = el("section");
        retained.className = "cabi-note-retained";
        retained.append(el("small", "데스크탑 서식"), text);
        retained.addEventListener("click", () => {
          active = block;
          syncTools();
        });
        body.append(retained);
      } else if (block.type === "taskList" || block.type === "bulletList") {
        const item = el("div");
        item.className = "cabi-note-item";
        if (block.type === "taskList") {
          const label = el("label");
          const checkbox = el("input");
          checkbox.type = "checkbox";
          checkbox.checked = block.checked === true;
          checkbox.disabled = !draft || writing;
          checkbox.setAttribute("aria-label", "완료 · " + (block.text || "체크 항목"));
          checkbox.addEventListener("change", () => {
            block.checked = checkbox.checked;
            pending = null;
          });
          label.append(checkbox);
          item.append(label);
        } else {
          const bullet = el("span", "•");
          bullet.setAttribute("aria-hidden", "true");
          item.append(bullet);
        }
        item.append(text);
        body.append(item);
      } else body.append(text);
    }
    if (focus) focusBlock(focus);
    syncState();
  }

  function openChoices(kind, button, keyboard) {
    if (!draft || writing) return;
    if (trigger === button) return clearChoices();
    clearChoices();
    trigger = button;
    choices.replaceChildren();
    if (kind === "move") {
      const index = draft.blocks.indexOf(active);
      for (const [step, label] of [
        [-1, "위로 이동"],
        [1, "아래로 이동"],
      ]) {
        const next = index + step;
        const choice = action(label, () => {
          [draft.blocks[index], draft.blocks[next]] = [draft.blocks[next], draft.blocks[index]];
          pending = null;
          render(active);
        });
        choice.disabled = index < 0 || next < 0 || next >= draft.blocks.length;
        choices.append(choice);
      }
    } else {
      for (const [type, label] of Object.entries(kinds)) {
        const choice = action(label, () => {
          if (kind === "add") insertBlock(type);
          else {
            active.type = type;
            pending = null;
            render(active);
          }
        });
        if (kind === "format") choice.setAttribute("aria-pressed", String(active?.type === type));
        choices.append(choice);
      }
    }
    choices.hidden = false;
    choices.style.setProperty("--cabi-tool-anchor", button.offsetLeft + "px");
    button.setAttribute("aria-expanded", "true");
    if (keyboard) choices.querySelector("button:enabled")?.focus();
  }

  function discard() {
    if (writing) return false;
    if (draft && !confirm("저장하지 않은 편집을 버릴까요?")) return false;
    draft = pending = null;
    syncState();
    return true;
  }

  function errorMessage(error) {
    return (
      {
        NOTE_TOO_LARGE: "노트가 온라인 저장 한도를 초과했습니다.",
        NOTE_FORMAT_UNSUPPORTED: "이 문서 형식은 데스크탑에서 열 수 있습니다.",
        NOTE_CONFLICT: "다른 곳에서 노트가 바뀌었습니다. 작성 중인 내용은 아래에서 복사할 수 있습니다.",
        READ_ONLY: "현재 이 노트를 읽기 전용으로 열었습니다.",
      }[error.message] ?? "연결을 확인한 뒤 다시 시도해 주세요."
    );
  }

  async function open(key, button) {
    const token = sourceFor(key);
    if (!token || loading) return;
    source = { key, token };
    opener = button;
    loading = true;
    draft = data = null;
    conflict.hidden = true;
    render();
    status.textContent = "업무노트를 불러오는 중입니다.";
    if (!dialog.open) dialog.showModal();
    const call = ++generation;
    try {
      const result = await read(token);
      if (call !== generation) return;
      data = result;
      status.textContent = "";
      render();
    } catch (error) {
      if (call !== generation) return;
      if (error.status === 401) return recover(error);
      toneStatus(status, errorMessage(error));
      conflict.hidden = error.status !== 409 || error.message !== "NOTE_CONFLICT";
      pick("copy").hidden = true;
    } finally {
      if (call === generation) loading = false;
    }
  }

  edit.addEventListener("click", () => {
    draft = { title: data.title, blocks: data.blocks.map((block) => ({ ...block })) };
    active = null;
    render(draft.blocks.find((block) => block.editable));
    if (!active) title.focus();
  });
  close.addEventListener("click", () => {
    if (discard()) dialog.close();
  });
  cancel.addEventListener("click", () => {
    if (!discard()) return;
    conflict.hidden = true;
    status.textContent = "";
    render();
    edit.focus();
  });
  dialog.addEventListener("cancel", (event) => {
    if (!discard()) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    generation++;
    loading = false;
    draft = pending = null;
    syncState();
    opener?.focus();
  });
  title.addEventListener("focus", () => {
    active = null;
  });
  title.addEventListener("input", () => {
    draft.title = title.innerText;
    pending = null;
  });
  title.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    focusBlock(
      draft?.blocks.find((block) => block.editable),
      false,
    );
  });
  dialog.addEventListener("focusin", (event) => {
    if (event.target.isContentEditable) clearChoices();
    syncTools();
  });
  dialog.addEventListener("focusout", () => requestAnimationFrame(syncTools));
  tools.addEventListener("mousedown", (event) => {
    if (document.activeElement?.isContentEditable) event.preventDefault();
  });
  tools.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !trigger) return;
    event.preventDefault();
    event.stopPropagation();
    const previous = trigger;
    clearChoices();
    previous.focus();
  });
  for (const [control, kind] of [
    [add, "add"],
    [format, "format"],
    [move, "move"],
  ])
    control.addEventListener("click", (event) => openChoices(kind, control, event.detail === 0));
  finish.addEventListener("click", () => saveButton.focus({ preventScroll: true }));
  desktop.addEventListener("change", () => {
    clearChoices();
    syncTools();
    syncViewport();
  });
  visualViewport?.addEventListener("resize", syncViewport);
  visualViewport?.addEventListener("scroll", syncViewport);

  pick("copy").addEventListener("click", async () => {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(
        [draft.title, ...draft.blocks.map((block) => block.text)].join("\n\n"),
      );
      status.textContent = "초안을 복사했습니다.";
    } catch {
      toneStatus(status, "복사 권한을 확인해 주세요. 본문을 선택해 복사할 수 있습니다.");
    }
  });
  pick("latest").addEventListener("click", async () => {
    if (writing || loading || !discard()) return;
    const { key } = source;
    await reload();
    if (sourceFor(key)) open(key, opener);
    else toneStatus(status, "이 노트를 더 이상 찾을 수 없습니다.");
  });
  saveButton.addEventListener("click", async () => {
    if (!draft || writing) return;
    pending ??= {
      note: source.token,
      opId: crypto.randomUUID(),
      title: draft.title.trim().replace(/\s+/g, " "),
      editedAt: new Date().toISOString(),
      blocks: draft.blocks
        .filter((block) => block.index !== null || block.text.trim())
        .map((block) => {
          const initial = data.blocks[block.index];
          if (
            !block.editable ||
            (initial?.type === block.type && initial.text === block.text && initial.checked === block.checked)
          )
            return { index: block.index };
          return {
            index: block.index,
            type: block.type,
            text: block.text,
            ...(block.type === "taskList" ? { checked: !!block.checked } : {}),
          };
        }),
    };
    writing = true;
    status.textContent = "저장하는 중입니다.";
    render();
    try {
      await save(pending);
      draft = pending = null;
      writing = false;
      dialog.close();
      await reload();
    } catch (error) {
      if (error.status === 401) return recover(error);
      toneStatus(status, errorMessage(error));
      conflict.hidden = error.message !== "NOTE_CONFLICT";
      pick("copy").hidden = false;
    } finally {
      writing = false;
      render();
    }
  });

  return open;
}
