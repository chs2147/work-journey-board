/* global document, matchMedia, visualViewport, innerHeight, addEventListener, removeEventListener, navigator, crypto, confirm, requestAnimationFrame, getSelection */
import { toneStatus } from "/assets/status-tone.js";
import { iconGlyph } from "/assets/web-icons.js";

const loadDocument = () => import("/assets/cabi-document.js");
const messages = {
  NOTE_TOO_LARGE: "노트가 온라인 저장 한도를 초과했습니다.",
  NOTE_FORMAT_UNSUPPORTED: "이 문서 형식은 데스크탑에서 열 수 있습니다.",
  NOTE_CONFLICT: "다른 곳에서 노트가 바뀌었습니다. 작성 중인 내용은 아래에서 복사할 수 있습니다.",
  READ_ONLY: "현재 이 노트를 읽기 전용으로 열었습니다.",
};

function action(label, handler, symbol, color) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "quiet";
  button.title = label;
  button.setAttribute("aria-label", label);
  if (symbol?.icon) {
    button.innerHTML = iconGlyph(symbol.icon);
    button.classList.add("web-icon-button");
  } else if (symbol?.text) {
    button.textContent = symbol.text;
    button.classList.add("web-icon-button");
  } else if (color) {
    button.classList.add("web-icon-button");
    const swatch = document.createElement("span");
    swatch.className = `note-swatch note-c-${color}`;
    swatch.setAttribute("aria-hidden", "true");
    button.append(swatch);
  } else button.textContent = label;
  button.addEventListener("click", handler);
  return button;
}

export async function showCabiDocument(host, read, images) {
  const [{ mountCabiDocument, documentPage, documentTitle }, data] = await Promise.all([
    loadDocument(),
    read(),
  ]);
  if (!host.isConnected) return null;
  host.classList.add(documentPage, "cabi-rich-document");
  const title = document.createElement("h3");
  title.className = documentTitle;
  title.textContent = data.title;
  const content = document.createElement("div");
  host.replaceChildren(title, content);
  return mountCabiDocument(content, data.content, images(data.noteId));
}

export function mountCabiNoteEditor(dialog, { read, save, reload, sourceFor, images, recover }) {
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
  let source;
  let data;
  let editor;
  let sourceContent;
  let documentUi;
  let opener;
  let trigger;
  let pending;
  let editing = false;
  let loading = false;
  let writing = false;
  let generation = 0;

  const changed = () =>
    editor && (title.value !== data.title || JSON.stringify(editor.getJSON()) !== sourceContent);

  function warn(event) {
    if (!changed()) return;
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
    tools.hidden =
      !editing ||
      !(
        desktop.matches ||
        (dialog.contains(focus) && (focus === title || focus.isContentEditable || tools.contains(focus)))
      );
    move.hidden = !desktop.matches;
    finish.hidden = desktop.matches;
    add.disabled = format.disabled = move.disabled = writing;
    dialog.toggleAttribute("data-touch", !desktop.matches);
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
    title.readOnly = !editing || writing;
    edit.hidden = !data?.writable || editing;
    saveButton.hidden = cancel.hidden = !editing;
    saveButton.disabled = cancel.disabled = close.disabled = writing;
    editor?.setEditable(editing && !writing, false);
    if (editor) {
      editor.view.dom.setAttribute("role", editing ? "textbox" : "document");
      editor.view.dom.setAttribute("aria-multiline", String(editing));
    }
    if (editing) addEventListener("beforeunload", warn);
    else removeEventListener("beforeunload", warn);
    syncTools();
  }

  function mountBody() {
    clearChoices();
    editor?.destroy();
    body.replaceChildren();
    title.value = data?.title ?? "";
    title.hidden = !data;
    if (data) {
      const { documentTitle, documentPage, documentScroll, mountCabiDocument } = documentUi;
      title.className = documentTitle;
      pick("page").classList.add(documentPage, "cabi-rich-document");
      pick("scroll").classList.add(documentScroll);
      editor = mountCabiDocument(body, data.content, images(data.noteId), {
        onUpdate: () => {
          pending = null;
        },
      });
      sourceContent = JSON.stringify(editor.getJSON());
    } else editor = null;
    syncState();
  }

  function openChoices(kind, button, keyboard) {
    if (!editor || !editing || writing) return;
    if (trigger === button) return clearChoices();
    clearChoices();
    trigger = button;
    choices.replaceChildren();
    const command = (label, run, symbol, pressed, color) => {
      const choice = action(
        label,
        () => {
          clearChoices();
          run(editor.chain().focus());
        },
        symbol,
        color,
      );
      if (pressed !== undefined) choice.setAttribute("aria-pressed", String(pressed));
      choices.append(choice);
    };
    if (kind === "move") {
      command("위로 이동", () => documentUi.alterCabiBlock(editor, "up"), { icon: "up" });
      command("아래로 이동", () => documentUi.alterCabiBlock(editor, "down"), { icon: "down" });
    } else if (kind === "add") {
      command("문단", (chain) => chain.insertContent({ type: "paragraph" }).run(), { text: "¶" });
      command("제목", (chain) => chain.insertContent({ type: "heading", attrs: { level: 2 } }).run(), {
        text: "H2",
      });
      command("글머리표", (chain) => chain.toggleBulletList().run(), { icon: "list" });
      command("번호 목록", (chain) => chain.toggleOrderedList().run(), { text: "1. 2." });
      command("체크 목록", (chain) => chain.toggleTaskList().run(), { icon: "complete" });
      command("인용", (chain) => chain.toggleBlockquote().run(), { icon: "quote" });
      command("코드 블록", (chain) => chain.toggleCodeBlock().run(), { icon: "code" });
      command("구분선", (chain) => chain.setHorizontalRule().run(), { icon: "rule" });
      command("표", (chain) => chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), {
        icon: "table",
      });
    } else {
      for (const level of [1, 2, 3])
        command(
          "제목 " + level,
          (chain) => chain.toggleHeading({ level }).run(),
          { text: "H" + level },
          editor.isActive("heading", { level }),
        );
      for (const [name, label, text] of [
        ["bold", "굵게", "𝐁"],
        ["italic", "기울임", "𝘐"],
        ["strike", "취소선", "S̶"],
        ["code", "인라인 코드", "‹/›"],
      ])
        command(label, (chain) => chain.toggleMark(name).run(), { text }, editor.isActive(name));
      for (const [color, label] of [
        ["gray", "회색"],
        ["orange", "주황"],
        ["blue", "파랑"],
        ["green", "초록"],
        ["red", "빨강"],
      ])
        command(
          label,
          (chain) => chain.toggleMark("textColor", { color }).run(),
          null,
          editor.isActive("textColor", { color }),
          color,
        );
      command("글자색 지우기", (chain) => chain.unsetMark("textColor").run(), { text: "A×" });
      const link = document.createElement("input");
      link.type = "url";
      link.placeholder = "https://";
      link.value = editor.getAttributes("link").href ?? "";
      link.setAttribute("aria-label", "링크 주소");
      const applyLink = action(
        "링크 적용",
        () => {
          if (link.value && (!link.checkValidity() || !/^https?:\/\//i.test(link.value))) {
            link.focus();
            return;
          }
          const chain = editor.chain().focus().extendMarkRange("link");
          if (link.value) chain.setLink({ href: link.value }).run();
          else chain.unsetLink().run();
          clearChoices();
        },
        { icon: "link" },
      );
      choices.append(link, applyLink);
      if (editor.isActive("table")) {
        command("아래에 행 추가", (chain) => chain.addRowAfter().run(), { text: "↓+" });
        command("오른쪽에 열 추가", (chain) => chain.addColumnAfter().run(), { text: "→+" });
        command("현재 행 삭제", (chain) => chain.deleteRow().run(), { text: "↔×" });
        command("현재 열 삭제", (chain) => chain.deleteColumn().run(), { text: "↕×" });
        command("표 삭제", (chain) => chain.deleteTable().run(), { icon: "trash" });
      }
    }
    choices.hidden = false;
    choices.style.setProperty("--cabi-tool-anchor", button.offsetLeft + "px");
    button.setAttribute("aria-expanded", "true");
    if (keyboard) choices.querySelector("button:enabled")?.focus();
  }

  function discard() {
    if (writing) return false;
    if (editing && changed() && !confirm("저장하지 않은 편집을 버릴까요?")) return false;
    editing = false;
    pending = null;
    syncState();
    return true;
  }

  async function open(key, button) {
    const token = sourceFor(key);
    if (!token || loading) return;
    source = { key, token };
    opener = button;
    loading = true;
    editing = false;
    data = null;
    conflict.hidden = true;
    mountBody();
    status.textContent = "업무노트를 불러오는 중입니다.";
    if (!dialog.open) dialog.showModal();
    const call = ++generation;
    try {
      const [ui, note] = await Promise.all([loadDocument(), read(token)]);
      if (call !== generation) return;
      documentUi = ui;
      data = note;
      editing = Boolean(note.writable);
      status.textContent = "";
      mountBody();
      if (editing) title.focus({ preventScroll: true });
    } catch (error) {
      if (call !== generation) return;
      if (error.status === 401) return recover(error);
      toneStatus(status, messages[error.message] ?? "연결을 확인한 뒤 다시 시도해 주세요.");
      conflict.hidden = error.message !== "NOTE_CONFLICT";
      pick("copy").hidden = true;
    } finally {
      if (call === generation) loading = false;
    }
  }

  edit.addEventListener("click", () => {
    editing = true;
    syncState();
    editor.commands.focus("start");
    requestAnimationFrame(syncTools);
  });
  close.addEventListener("click", () => {
    if (discard()) dialog.close();
  });
  cancel.addEventListener("click", () => {
    if (!discard()) return;
    conflict.hidden = true;
    status.textContent = "";
    mountBody();
    edit.focus();
  });
  dialog.addEventListener("cancel", (event) => {
    if (!discard()) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    generation++;
    loading = editing = false;
    pending = data = null;
    mountBody();
    opener?.focus();
  });
  title.addEventListener("input", () => {
    pending = null;
  });
  title.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (editing) editor.commands.focus("start");
  });
  dialog.addEventListener("focusin", syncTools);
  dialog.addEventListener("focusout", () => requestAnimationFrame(syncTools));
  body.addEventListener("pointerdown", clearChoices);
  tools.addEventListener("mousedown", (event) => {
    if (!event.target.closest("input") && document.activeElement?.isContentEditable) event.preventDefault();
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
    if (!editing) return;
    try {
      await navigator.clipboard.writeText(title.value + "\n\n" + editor.getText());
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
    if (!editing || writing) return;
    const content = editor.getJSON();
    pending ??= {
      note: source.token,
      opId: crypto.randomUUID(),
      title: title.value,
      editedAt: new Date().toISOString(),
      content: JSON.stringify(content) === sourceContent ? data.content : content,
    };
    writing = true;
    status.textContent = "저장하는 중입니다.";
    syncState();
    try {
      await save(pending);
      editing = writing = false;
      dialog.close();
      await reload();
    } catch (error) {
      if (error.status === 401) return recover(error);
      toneStatus(status, messages[error.message] ?? "연결을 확인한 뒤 다시 시도해 주세요.");
      conflict.hidden = error.message !== "NOTE_CONFLICT";
      pick("copy").hidden = false;
    } finally {
      writing = false;
      syncState();
    }
  });

  return open;
}
