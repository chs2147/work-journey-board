/* global window, URL, Blob, document, matchMedia, visualViewport, innerHeight, addEventListener, removeEventListener, navigator, crypto, confirm, requestAnimationFrame, getSelection */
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

export function mountCabiNoteEditor(
  dialog,
  { read, save, reload, sourceFor, listDocuments, images, recover },
) {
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
  const tabs = pick("tabs");
  const other = pick("other");
  const auto = pick("autosave");
  const documents = new Map();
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
  let scheduled;
  const markdown = pick("markdown");
  const print = pick("print");
  const importFile = pick("import");
  const file = pick("file");
  let transferring = false;
  let generation = 0;
  let clearBlockGrip;

  const changed = () =>
    editor && (title.value !== data.title || JSON.stringify(editor.getJSON()) !== sourceContent);

  function warn(event) {
    if (!changed() && ![...documents.values()].some(({ draft }) => draft)) return;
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
    markdown.hidden = print.hidden = !editor;
    importFile.hidden = !editor || !editing;
    markdown.disabled = print.disabled = importFile.disabled = writing || transferring;
    title.readOnly = !editing || writing;
    edit.hidden = !data?.writable || editing;
    saveButton.hidden = cancel.hidden = !editing;
    saveButton.disabled = cancel.disabled = close.disabled = writing;
    pick("autosave-label").hidden = !data?.writable;
    auto.disabled = writing || loading;
    other.disabled = writing || loading || transferring;
    for (const button of tabs.querySelectorAll("button")) button.disabled = writing || loading;
    editor?.setEditable(editing && !writing, false);
    if (!editing || writing) clearBlockGrip?.();
    if (editor) {
      editor.view.dom.setAttribute("role", editing ? "textbox" : "document");
      editor.view.dom.setAttribute("aria-multiline", String(editing));
    }
    if (dialog.open) addEventListener("beforeunload", warn);
    else removeEventListener("beforeunload", warn);
    syncTools();
  }

  function mountBody() {
    clearChoices();
    editor?.destroy();
    clearBlockGrip = undefined;
    body.replaceChildren();
    title.value = data?.title ?? "";
    title.hidden = !data;
    if (data) {
      const { documentTitle, documentPage, documentScroll, mountCabiDocument, mountCabiBlockGrip } =
        documentUi;
      title.className = documentTitle;
      pick("page").classList.add(documentPage, "cabi-rich-document");
      pick("scroll").classList.add(documentScroll);
      editor = mountCabiDocument(body, data.content, images(data.noteId), {
        onUpdate: () => {
          pending = null;
          scheduleSave();
        },
      });
      clearBlockGrip = mountCabiBlockGrip(editor, dialog, desktop);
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
      command("블록 복제", () => documentUi.alterCabiBlock(editor, "copy"), { icon: "copy" });
      command("블록 삭제", () => documentUi.alterCabiBlock(editor, "delete"), { icon: "trash" });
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
        command("위에 행 추가", (chain) => chain.addRowBefore().run(), { text: "↑+" });
        command("아래에 행 추가", (chain) => chain.addRowAfter().run(), { text: "↓+" });
        command("왼쪽에 열 추가", (chain) => chain.addColumnBefore().run(), { text: "←+" });
        command("오른쪽에 열 추가", (chain) => chain.addColumnAfter().run(), { text: "→+" });
        command("셀 합치기 또는 나누기", (chain) => chain.mergeOrSplit().run(), { icon: "table" });
        command("표 머리글 전환", (chain) => chain.toggleHeaderRow().run(), { text: "H" });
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

  function scheduleSave() {
    window.clearTimeout(scheduled);
    if (auto.checked && editing && !writing && conflict.hidden && changed())
      scheduled = window.setTimeout(() => void commit(true), 1800);
  }

  function drawTabs() {
    tabs.hidden = documents.size < 2;
    tabs.replaceChildren(
      ...[...documents].map(([key, note]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "quiet";
        button.textContent = note.title;
        button.setAttribute("aria-pressed", String(key === source?.key));
        button.onclick = () => open(key, opener);
        return button;
      }),
    );
    const choices = listDocuments().filter(({ key }) => key !== source?.key);
    other.replaceChildren(
      new window.Option("다른 업무노트 열기", ""),
      ...choices.map(({ key, title }) => new window.Option(title, key)),
    );
    other.hidden = choices.length === 0;
  }
  other.onchange = () => {
    if (other.value) void open(other.value, opener);
  };

  function rememberDraft() {
    if (!source || !data || !editor) return;
    const draft =
      editing && changed()
        ? {
            title: title.value,
            content: editor.getJSON(),
            token: source.token,
            data,
            pending,
            conflict: !conflict.hidden,
          }
        : null;
    documents.set(source.key, { title: title.value || data.title, draft });
  }

  async function open(key, button) {
    const token = sourceFor(key);
    const prior = documents.get(key)?.draft;
    if (
      (!token && !prior) ||
      loading ||
      writing ||
      transferring ||
      (dialog.open && data && source?.key === key)
    )
      return;
    window.clearTimeout(scheduled);
    if (dialog.open) rememberDraft();
    source = { key, token };
    if (button?.isConnected) opener = button;
    loading = true;
    editing = false;
    data = null;
    pending = null;
    conflict.hidden = true;
    mountBody();
    status.textContent = "업무노트를 불러오는 중입니다.";
    if (!dialog.open) dialog.showModal();
    const call = ++generation;
    try {
      if (prior) {
        data = prior.data;
        source.token = prior.token;
        editing = Boolean(data.writable);
        mountBody();
        editor.commands.setContent(prior.content, { emitUpdate: false });
        title.value = prior.title;
        pending = prior.pending;
        conflict.hidden = !prior.conflict;
        pick("copy").hidden = false;
        status.textContent = prior.conflict ? messages.NOTE_CONFLICT : "편집하던 초안을 복원했습니다.";
        documents.get(key).draft = null;
        drawTabs();
        return;
      }
      const [ui, note] = await Promise.all([loadDocument(), read(token)]);
      if (call !== generation) return;
      documentUi = ui;
      data = note;
      documents.set(key, { title: note.title, draft: null });
      editing = Boolean(note.writable);
      status.textContent = "";
      mountBody();
      drawTabs();
      if (editing) title.focus({ preventScroll: true });
    } catch (error) {
      if (call !== generation) return;
      if (error.status === 401) return recover(error);
      toneStatus(status, messages[error.message] ?? "연결을 확인한 뒤 다시 시도해 주세요.");
      conflict.hidden = error.message !== "NOTE_CONFLICT";
      pick("copy").hidden = true;
    } finally {
      if (call === generation) {
        loading = false;
        syncState();
      }
    }
  }

  markdown.onclick = async () => {
    if (!editor || writing || transferring) return;
    const call = generation;
    const content = editor.getJSON();
    const imageUrls = images(data.noteId);
    transferring = true;
    syncState();
    try {
      const { makeCabiMarkdown } = await import("/assets/cabi-markdown.js");
      const output = await makeCabiMarkdown(title.value, content, imageUrls);
      if (call !== generation) return;
      const anchor = document.createElement("a");
      const url = URL.createObjectURL(new Blob([output.file], { type: output.mime }));
      anchor.href = url;
      anchor.download = output.name;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      if (call === generation)
        toneStatus(status, "자료를 내려받을 수 없습니다. 이미지를 다시 불러온 뒤 시도해 주세요.");
    } finally {
      transferring = false;
      syncState();
    }
  };
  print.onclick = () => {
    if (!editor || writing || transferring) return;
    pick("print-title").textContent = title.value;
    dialog.dataset.printing = "";
    try {
      window.print();
    } finally {
      delete dialog.dataset.printing;
    }
  };
  importFile.onclick = () => file.click();
  file.onchange = async () => {
    const chosen = file.files?.[0];
    file.value = "";
    if (!chosen || !editing || !editor || writing || transferring) return;
    if (!/\.(md|markdown)$/i.test(chosen.name) || chosen.size > 180000) {
      toneStatus(status, "180KB 이하의 Markdown 파일을 선택해 주세요.");
      return;
    }
    const call = generation;
    transferring = true;
    syncState();
    try {
      const { importCabiMarkdown } = await import("/assets/cabi-markdown.js");
      const parsed = importCabiMarkdown(await chosen.text());
      if (call !== generation || !editing) return;
      if (!parsed.content.content?.length) {
        toneStatus(status, "가져올 텍스트가 없습니다.");
        return;
      }
      editor.chain().focus().insertContent(parsed.content.content).run();
      status.textContent = parsed.excluded
        ? "본문을 붙였습니다. 이미지나 포함할 수 없는 항목은 대체 텍스트로 표시합니다."
        : "본문을 붙였습니다. 편집한 내용을 확인하고 저장하세요.";
    } catch {
      if (call === generation) toneStatus(status, "Markdown 파일을 읽을 수 없습니다.");
    } finally {
      transferring = false;
      syncState();
    }
  };
  edit.addEventListener("click", () => {
    editing = true;
    syncState();
    editor.commands.focus("start");
    requestAnimationFrame(syncTools);
  });
  close.addEventListener("click", () => {
    if (!writing && discardAll()) dialog.close();
  });
  cancel.addEventListener("click", () => {
    if (!discard()) return;
    conflict.hidden = true;
    status.textContent = "";
    mountBody();
    edit.focus();
  });
  dialog.addEventListener("cancel", (event) => {
    if (writing || !discardAll()) event.preventDefault();
  });
  function discardAll() {
    return (
      (!(editing && changed()) && ![...documents.values()].some(({ draft }) => draft)) ||
      confirm("열린 업무노트의 저장하지 않은 편집을 버릴까요?")
    );
  }
  dialog.addEventListener("close", () => {
    window.clearTimeout(scheduled);
    generation++;
    loading = editing = false;
    pending = data = null;
    source = undefined;
    for (const note of documents.values()) note.draft = null;
    mountBody();
    opener?.focus();
  });
  title.addEventListener("input", () => {
    pending = null;
    scheduleSave();
  });
  auto.addEventListener("change", scheduleSave);
  title.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (editing) editor.commands.focus("start");
  });
  dialog.addEventListener("focusin", syncTools);
  dialog.addEventListener("focusout", () => requestAnimationFrame(syncTools));
  body.addEventListener("pointerdown", clearChoices);
  body.addEventListener("keydown", (event) => {
    if (
      event.key !== "/" ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.isComposing ||
      !desktop.matches ||
      !editing ||
      !editor ||
      !documentUi.slashAllowed(editor.state)
    )
      return;
    event.preventDefault();
    openChoices("add", add, true);
  });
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
    data = null;
    await reload();
    if (sourceFor(key)) open(key, opener);
    else toneStatus(status, "이 노트를 더 이상 찾을 수 없습니다.");
  });
  async function commit(automatic = false) {
    if (!editing || writing || loading || transferring || !editor || (automatic && !changed())) return;
    window.clearTimeout(scheduled);
    const call = generation;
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
      const result = await save(pending);
      if (call !== generation) return;
      pending = null;
      if (!automatic && ![...documents.values()].some(({ draft }) => draft)) {
        editing = writing = false;
        dialog.close();
        await reload();
        return;
      }
      title.value = result.title;
      data = { ...data, title: result.title, content };
      sourceContent = JSON.stringify(content);
      documents.set(source.key, { title: data.title, draft: null });
      await reload();
      if (call !== generation) return;
      const token = result.note;
      if (token) source.token = token;
      else {
        auto.checked = false;
        conflict.hidden = false;
        pick("copy").hidden = false;
      }
      status.textContent = token ? "저장했습니다." : "저장했습니다. 계속 편집하려면 최신본을 열어 주세요.";
      drawTabs();
    } catch (error) {
      if (call !== generation) return;
      if (error.status === 401) return recover(error);
      toneStatus(status, messages[error.message] ?? "연결을 확인한 뒤 다시 시도해 주세요.");
      conflict.hidden = error.message !== "NOTE_CONFLICT";
      pick("copy").hidden = false;
    } finally {
      if (call === generation) {
        writing = false;
        syncState();
      }
    }
  }
  saveButton.addEventListener("click", () => void commit());

  open.reset = () => {
    documents.clear();
    window.clearTimeout(scheduled);
    writing = false;
    if (dialog.open) dialog.close();
  };
  return open;
}
