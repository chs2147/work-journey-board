import { Extension, Mark, mergeAttributes } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMDocNode } from "@tiptap/pm/model";
import { TEXT_COLORS } from "../../domain/note";
import { STR } from "../../shared/strings";

/** 글자색(테마 토큰) — `<span data-color class="note-c-blue">` */
export const TextColor = Mark.create({
  name: "textColor",
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (el) => {
          const v = el.getAttribute("data-color");
          return (TEXT_COLORS as readonly string[]).includes(v ?? "") ? v : null;
        },
        renderHTML: (a) => (a.color ? { "data-color": a.color, class: `note-c-${a.color as string}` } : {}),
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-color]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes), 0];
  },
});

/**
 * 글 속 링크 끝 ↗ 단추(improve-1101 #6): 링크 글자 뒤에 편집되지 않는 아이콘을 붙이고, 누르면 OS 기본 브라우저로 연다.
 * 글자 자체를 누르면 지금처럼 편집(Ctrl+클릭은 그대로 열기). 문서(JSON)에는 아무것도 저장되지 않는다(장식).
 */
function linkOpenDecorations(doc: PMDocNode): DecorationSet {
  const decos: Decoration[] = [];
  let run: { href: string; end: number } | null = null;
  const flush = () => {
    if (!run) return;
    const href = run.href;
    decos.push(
      Decoration.widget(
        run.end,
        () => {
          const b = document.createElement("span");
          b.className = "note-link-open";
          b.setAttribute("role", "button");
          b.setAttribute("contenteditable", "false");
          b.setAttribute("aria-label", STR.note.openLinkAria(href));
          b.title = STR.note.openLinkTitle(href);
          b.dataset.href = href;
          b.textContent = "↗";
          return b;
        },
        { side: -1, key: `lo-${run.end}-${href}`, ignoreSelection: true },
      ),
    );
    run = null;
  };
  doc.descendants((node, pos) => {
    if (!node.isText) {
      if (node.isBlock) flush();
      return true;
    }
    const mark = node.marks.find((m) => m.type.name === "link");
    const href = (mark?.attrs.href as string | undefined) ?? null;
    if (run && (href !== run.href || pos !== run.end)) flush();
    if (href) run = { href, end: pos + node.nodeSize };
    return false;
  });
  flush();
  return DecorationSet.create(doc, decos);
}

export function createLinkOpener(openLink: (url: string) => void | Promise<void>) {
  return Extension.create({
    name: "linkOpener",
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: new PluginKey("linkOpener"),
          state: {
            init: (_, { doc }) => linkOpenDecorations(doc),
            apply: (tr, old) => (tr.docChanged ? linkOpenDecorations(tr.doc) : old),
          },
          props: {
            decorations(state) {
              return this.getState(state);
            },
            handleDOMEvents: {
              mousedown: (_view, ev) => {
                const el = (ev.target as Element | null)?.closest?.(".note-link-open") as HTMLElement | null;
                if (!el) return false;
                ev.preventDefault();
                void openLink(el.dataset.href ?? "");
                return true;
              },
            },
          },
        }),
      ];
    },
  });
}
