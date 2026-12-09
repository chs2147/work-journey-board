import { Editor, getSchema, type JSONContent } from "@tiptap/core";
import { DOMSerializer } from "@tiptap/pm/model";
import { sanitizeContent, type PMNode } from "../src/domain/note";
import { noteExtensions } from "../src/ui/note/editorExtensions";

const schema = getSchema(noteExtensions());

export function editableMemoDocument(input: unknown): PMNode | null {
  function known(raw: unknown, depth = 0): raw is PMNode {
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || depth > 32) return false;
    const node = raw as PMNode;
    if (!Object.hasOwn(schema.nodes, node.type)) return false;
    if (Object.keys(node).some((key) => !["type", "attrs", "content", "marks", "text"].includes(key)))
      return false;
    if (
      node.attrs &&
      Object.keys(node.attrs).some((key) => !Object.hasOwn(schema.nodes[node.type]!.spec.attrs ?? {}, key))
    )
      return false;
    if (
      node.marks?.some(
        (mark) =>
          !Object.hasOwn(schema.marks, mark.type) ||
          (mark.attrs &&
            Object.keys(mark.attrs).some(
              (key) => !Object.hasOwn(schema.marks[mark.type]!.spec.attrs ?? {}, key),
            )),
      )
    )
      return false;
    return (
      !node.content || (Array.isArray(node.content) && node.content.every((child) => known(child, depth + 1)))
    );
  }
  try {
    if (!known(input) || input.type !== "doc") return null;
    const clean = sanitizeContent(input);
    if (!clean) return null;
    const doc = schema.nodeFromJSON(clean);
    doc.check();
    for (const mark of allMarks(input)) {
      if (mark.type === "link") {
        const url = new URL(String(mark.attrs?.href));
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
      }
    }
    return clean;
  } catch {
    return null;
  }
}

function* allMarks(node: PMNode): Generator<NonNullable<PMNode["marks"]>[number]> {
  yield* node.marks ?? [];
  for (const child of node.content ?? []) yield* allMarks(child);
}

export function renderMemoDocument(host: HTMLElement, content: JSONContent) {
  const doc = schema.nodeFromJSON(content);
  const fragment = DOMSerializer.fromSchema(schema).serializeFragment(doc.content);
  for (const link of fragment.querySelectorAll("a[href]")) {
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
  }
  for (const checkbox of fragment.querySelectorAll("input")) checkbox.disabled = true;
  host.replaceChildren(fragment);
}

export function mountMemoDocument(element: HTMLElement, content: JSONContent) {
  return new Editor({
    element,
    content,
    injectCSS: false,
    extensions: noteExtensions(),
    editorProps: { attributes: { role: "textbox", "aria-label": "메모 본문", "aria-multiline": "true" } },
  });
}

export function memoDocumentText(content: PMNode) {
  const doc = schema.nodeFromJSON(content);
  return doc.textBetween(0, doc.content.size, "\n");
}
