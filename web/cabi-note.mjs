/* global Buffer */
import { WebError } from "./upstream.mjs";
import { cabiAssetIds, cabiText, cabiTitle, validateCabiDocument } from "./.vercel/generated/cabi-note.mjs";

const invalid = () => new WebError("INVALID_REQUEST", 400);
const plainTypes = new Set(["paragraph", "heading", "bulletList", "taskList"]);
const paragraph = (value) => ({
  type: "paragraph",
  ...(value ? { content: [{ type: "text", text: value }] } : {}),
});

function decode(value) {
  try {
    const doc = JSON.parse(value.content);
    if (doc.type === "doc" && Array.isArray(doc.content) && doc.content.length <= 2000) return doc;
  } catch {
    /* Older data can still be read from the list excerpt. */
  }
  throw new WebError("NOTE_FORMAT_UNSUPPORTED", 409);
}

function plainText(node) {
  if (node?.type !== "paragraph" && node?.type !== "heading") return null;
  if (node.content !== undefined && !Array.isArray(node.content)) return null;
  const text = node.content ?? [];
  if (
    !text.every((child) => child?.type === "text" && typeof child.text === "string" && !child.marks?.length)
  )
    return null;
  return text.map((child) => child.text).join("");
}

function blockView(node, index) {
  const direct = plainText(node);
  if (direct !== null) return { index, type: node.type, text: direct, editable: true };
  const task = node?.type === "taskList";
  if ((task || node?.type === "bulletList") && node.content?.length === 1) {
    const item = node.content[0];
    if (item?.type === (task ? "taskItem" : "listItem") && item.content?.length === 1) {
      const text = plainText(item.content[0]);
      if (text !== null && item.content[0].type === "paragraph")
        return {
          index,
          type: node.type,
          text,
          editable: true,
          ...(task ? { checked: item.attrs?.checked === true } : {}),
        };
    }
  }
  return {
    index,
    type: "protected",
    editable: false,
    text:
      node?.type === "image"
        ? "이미지 · " + (node.attrs?.alt || "데스크탑에서 열기")
        : node && typeof node === "object"
          ? cabiText(node).trim()
          : "",
  };
}

export function noteDocument(value) {
  const doc = decode(value);
  try {
    return {
      noteId: value.id,
      title: value.title,
      deleteLocked: Boolean(value.delete_locked),
      content: validateCabiDocument(doc),
      blocks: doc.content.map(blockView),
      updatedAt: value.updated_at,
    };
  } catch {
    throw new WebError("NOTE_FORMAT_UNSUPPORTED", 409);
  }
}

export function newNote(id, categoryId, title, timestamp) {
  if (typeof title !== "string" || title.includes("\0") || [...title].length > 200) throw invalid();
  return {
    id,
    category_id: categoryId,
    title: cabiTitle(title),
    content: JSON.stringify(validateCabiDocument({ type: "doc", content: [{ type: "paragraph" }] })),
    plain_text: "",
    format_version: 1,
    revision: 1,
    created_at: timestamp,
    updated_at: timestamp,
    delete_locked: 0,
  };
}

export function noteAssets(value) {
  return cabiAssetIds(decode(value));
}

function editBlock(previous, view, update) {
  const { type, text, checked } = update;
  if (
    !plainTypes.has(type) ||
    typeof text !== "string" ||
    text.includes("\0") ||
    (checked !== undefined && (type !== "taskList" || typeof checked !== "boolean"))
  )
    throw invalid();
  if (previous && !view.editable) throw invalid();
  if (
    previous &&
    view.type === type &&
    view.text === text &&
    (type !== "taskList" || view.checked === !!checked)
  )
    return previous;
  const next = paragraph(text);
  if (type === "paragraph")
    return { ...(view?.type === type ? previous : {}), ...next, content: next.content ?? [] };
  if (type === "heading")
    return {
      ...(view?.type === type ? previous : { attrs: { level: 2 } }),
      ...next,
      type,
      content: next.content ?? [],
    };
  const task = type === "taskList";
  const oldItem = view?.type === type ? previous.content[0] : null;
  const item = { ...oldItem, type: task ? "taskItem" : "listItem", content: [next] };
  if (task) item.attrs = { ...oldItem?.attrs, checked: !!checked };
  return { ...(view?.type === type ? previous : {}), type, content: [item] };
}

export function applyNoteDocument(value, title, blocks, editedAt) {
  const doc = decode(value);
  if (
    typeof title !== "string" ||
    title.includes("\0") ||
    [...title].length > 200 ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 0 ||
    !Array.isArray(blocks) ||
    blocks.length > 2000
  )
    throw invalid();
  const seen = new Set();
  const content = blocks.map((update) => {
    if (!update || typeof update !== "object" || Array.isArray(update)) throw invalid();
    if (update.index === null) return editBlock(null, null, update);
    const index = update.index;
    if (!Number.isSafeInteger(index) || index < 0 || index >= doc.content.length || seen.has(index))
      throw invalid();
    seen.add(index);
    const previous = doc.content[index];
    if (Object.keys(update).length === 1) return previous;
    return editBlock(previous, blockView(previous, index), update);
  });
  if (seen.size !== doc.content.length) throw invalid();
  const next = { ...doc, content: content.length ? content : [paragraph("")] };
  return noteRevision(value, title, next, editedAt);
}

function noteRevision(value, title, next, editedAt) {
  const updated = {
    ...value,
    title: cabiTitle(title),
    content: JSON.stringify(next),
    plain_text: cabiText(next),
    revision: value.revision + 1,
    updated_at: editedAt,
  };
  // The existing workspace sync RPC bounds each record.
  if (Buffer.byteLength(JSON.stringify(updated)) > 240_000) throw new WebError("NOTE_TOO_LARGE", 400);
  return updated;
}

export function applyRichNoteDocument(value, title, content, editedAt) {
  if (
    typeof title !== "string" ||
    title.includes("\0") ||
    [...title].length > 200 ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 0 ||
    content?.type !== "doc" ||
    !Array.isArray(content.content) ||
    content.content.length > 2000
  )
    throw invalid();
  const original = decode(value);
  try {
    const next = validateCabiDocument(content);
    const allowedImages = new Set(cabiAssetIds(original));
    if (cabiAssetIds(next).some((id) => !allowedImages.has(id))) throw invalid();
    const canonical = validateCabiDocument(original);
    // A title-only edit does not rewrite the desktop document.
    const document = JSON.stringify(next) === JSON.stringify(canonical) ? original : next;
    return noteRevision(value, title, document, editedAt);
  } catch (error) {
    if (error instanceof WebError) throw error;
    throw invalid();
  }
}
