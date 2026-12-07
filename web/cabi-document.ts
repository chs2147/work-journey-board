import { Editor, type JSONContent } from "@tiptap/core";
export { alterCabiBlock } from "../src/ui/cabinet/cabiBlockMoves";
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

export function mountCabiDocument(
  element: HTMLElement,
  content: JSONContent,
  imageUrls: ReadonlyMap<string, string>,
  { onUpdate, onSelectionUpdate }: { onUpdate?: () => void; onSelectionUpdate?: () => void } = {},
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
    onUpdate,
    onSelectionUpdate,
  });
  editor.setEditable(false, false);
  return editor;
}
