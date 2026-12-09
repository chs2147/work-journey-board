import { Editor, type JSONContent } from "@tiptap/core";
export { alterCabiBlock, slashAllowed } from "../src/ui/cabinet/cabiBlockMoves";
import { blockAt, moveCabiBlock, type Block } from "../src/ui/cabinet/cabiBlockMoves";
import { isOpenableUrl } from "../src/domain/links";
import { cabiDocumentExtensions } from "../src/ui/cabinet/cabiDocumentExtensions";
import styles from "../src/ui/cabinet/Cabi.module.css";
import "../src/ui/note/prosemirror.css";

export const documentPage = styles.page!;
export const documentTitle = styles.title!;
export const documentScroll = styles.editorScroll!;

function openLink(url: string) {
  if (isOpenableUrl(url)) window.open(url, "_blank", "noopener,noreferrer");
}

export function mountCabiBlockGrip(editor: Editor, dialog: HTMLDialogElement, desktop: MediaQueryList) {
  const dom = editor.view.dom;
  const grip = document.createElement("button");
  grip.className = "quiet cabi-web-block-grip";
  grip.type = "button";
  grip.tabIndex = -1;
  grip.textContent = "⠿";
  grip.title = "블록 끌어 옮기기";
  grip.setAttribute("aria-label", grip.title);
  grip.hidden = true;
  const indicator = document.createElement("div");
  indicator.className = "cabi-web-block-drop";
  indicator.setAttribute("aria-hidden", "true");
  indicator.hidden = true;
  dialog.append(grip, indicator);
  const events = new AbortController();
  const signal = events.signal;
  let hovered: Block | null = null;
  let drag: { pointer: number; source: Block; document: typeof editor.state.doc } | undefined;
  let destination: { block: Block; after: boolean } | undefined;

  function blockUnder(event: PointerEvent, allowGutter = false) {
    const bounds = dom.getBoundingClientRect();
    const x = allowGutter
      ? Math.min(bounds.right - 1, Math.max(bounds.left + 1, event.clientX))
      : event.clientX;
    if (event.clientY < bounds.top || event.clientY > bounds.bottom) return null;
    const found = editor.view.posAtCoords({ left: x, top: event.clientY });
    return found && blockAt(editor, Math.max(found.inside + 1, found.pos));
  }

  function clear() {
    hovered = null;
    drag = undefined;
    destination = undefined;
    grip.hidden = indicator.hidden = true;
  }

  dialog.addEventListener(
    "pointermove",
    (event) => {
      if (!desktop.matches || !editor.isEditable) return clear();
      if (drag) {
        if (drag.pointer !== event.pointerId) return;
        const block = blockUnder(event, true);
        if (
          !block ||
          (block.pos >= drag.source.pos && block.pos < drag.source.pos + drag.source.node.nodeSize)
        ) {
          destination = undefined;
          indicator.hidden = true;
          return;
        }
        const after = event.clientY > (block.rect.top + block.rect.bottom) / 2;
        destination = { block, after };
        indicator.style.left = block.rect.left + "px";
        indicator.style.top = (after ? block.rect.bottom : block.rect.top) + "px";
        indicator.style.width = block.rect.width + "px";
        indicator.hidden = false;
        return;
      }
      if (event.pointerType === "touch" || event.target === grip) return;
      if (!(event.target instanceof Node) || !dom.contains(event.target)) {
        if (
          hovered &&
          event.clientX >= hovered.gutter - 32 &&
          event.clientX <= hovered.gutter &&
          event.clientY >= hovered.rect.top &&
          event.clientY <= hovered.rect.top + 32
        )
          return;
        return clear();
      }
      hovered = blockUnder(event);
      if (!hovered) return clear();
      grip.style.left = Math.max(4, hovered.gutter - 28) + "px";
      grip.style.top = hovered.rect.top + "px";
      grip.hidden = false;
    },
    { signal },
  );
  grip.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0 || !hovered || !editor.isEditable) return;
      event.preventDefault();
      drag = { pointer: event.pointerId, source: hovered, document: editor.state.doc };
      grip.setPointerCapture(event.pointerId);
    },
    { signal },
  );
  grip.addEventListener(
    "pointerup",
    (event) => {
      if (event.pointerId !== drag?.pointer) return;
      if (destination && editor.isEditable && editor.state.doc === drag.document) {
        moveCabiBlock(editor, drag.source.pos, destination.block.pos, destination.after);
        editor.commands.focus();
      }
      clear();
    },
    { signal },
  );
  grip.addEventListener("lostpointercapture", clear, { signal });
  dialog.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || !drag) return;
      event.preventDefault();
      clear();
    },
    { capture: true, signal },
  );
  dialog.addEventListener(
    "scroll",
    () => {
      if (!drag) clear();
    },
    { capture: true, signal },
  );
  dialog.addEventListener("close", clear, { signal });
  desktop.addEventListener("change", clear, { signal });
  editor.on("destroy", () => {
    events.abort();
    grip.remove();
    indicator.remove();
  });
  return clear;
}

export function mountCabiDocument(
  element: HTMLElement,
  content: JSONContent,
  imageUrls: ReadonlyMap<string, string>,
  { onUpdate }: { onUpdate?: () => void } = {},
) {
  const editor = new Editor({
    element,
    content,
    editable: true,
    injectCSS: false,
    extensions: cabiDocumentExtensions({
      openLink,
      imageView: ({ node }) => {
        const figure = document.createElement("figure");
        figure.setAttribute("data-node-view-wrapper", "");
        figure.setAttribute("data-drag-handle", "");
        const src = imageUrls.get(String(node.attrs.asset));
        const fallback = () => {
          figure.textContent = "이미지를 불러올 수 없습니다.";
        };
        if (src) {
          const image = document.createElement("img");
          image.alt = String(node.attrs.alt ?? "");
          image.addEventListener("error", fallback, { once: true });
          image.src = src;
          image.draggable = false;
          figure.append(image);
        } else fallback();
        return { dom: figure };
      },
    }),
    editorProps: {
      attributes: {
        class: styles.prose!,
        "aria-label": "업무노트 본문",
      },
      handleDOMEvents: {
        click(view, event) {
          if (view.editable) return false;
          const link = (event.target as Element).closest("a[href]");
          if (!link) return false;
          event.preventDefault();
          openLink(link.getAttribute("href") ?? "");
          return true;
        },
      },
    },
    ...(onUpdate ? { onUpdate } : {}),
  });
  editor.setEditable(false, false);
  return editor;
}
