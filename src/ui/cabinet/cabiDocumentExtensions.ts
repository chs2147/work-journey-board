import { CabiNumbering } from "./cabiNumbering";
import { Extension, type NodeViewRenderer } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { Node, mergeAttributes } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";

import { TextColor, createLinkOpener } from "../note/richTextExtensions";

const CabiImage = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      asset: { default: null, parseHTML: (el) => el.getAttribute("data-cabi-asset") },
      alt: { default: "" },
    };
  },
  parseHTML() {
    return [{ tag: "figure[data-cabi-asset]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["figure", mergeAttributes({ "data-cabi-asset": HTMLAttributes.asset }, HTMLAttributes)];
  },
});
export function cabiDocumentExtensions({
  openLink,
  imageView,
}: {
  openLink: (url: string) => void | Promise<void>;
  imageView?: NodeViewRenderer;
}) {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: "https",
        isAllowedUri: (url) => /^https?:\/\//i.test(url),
        HTMLAttributes: { class: "note-link", target: null, rel: null },
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: true, cellMinWidth: 60, handleWidth: 6 } }),
    TextColor,
    createLinkOpener(openLink),
    imageView ? CabiImage.extend({ addNodeView: () => imageView }) : CabiImage,
    CabiNumbering,
    Extension.create({
      name: "cabiOrderedIndent",
      addKeyboardShortcuts() {
        return {
          Tab: () =>
            this.editor.isActive("table")
              ? false
              : this.editor.isActive("orderedList") && this.editor.commands.sinkListItem("listItem"),
          "Shift-Tab": () =>
            this.editor.isActive("table")
              ? false
              : this.editor.isActive("orderedList") && this.editor.commands.liftListItem("listItem"),
        };
      },
    }),
    Extension.create({
      name: "cabiLinkGuard",
      addProseMirrorPlugins() {
        return [
          new Plugin({
            props: {
              handleDOMEvents: {
                click(_view, event) {
                  const a = (event.target as Element).closest("a[href]");
                  if (!a) return false;
                  event.preventDefault();
                  if (event.ctrlKey || event.metaKey) void openLink(a.getAttribute("href") ?? "");
                  return true;
                },
              },
            },
          }),
        ];
      },
    }),
  ];
}
