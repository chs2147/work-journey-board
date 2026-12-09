/* global URL */
import { EDGE_MAX, boxFrameH } from "./.vercel/generated/note-text.mjs";
import { editableMemoDocument } from "./.vercel/generated/memo-document.mjs";

const libraryTables = {
  notes: new Set(["week_note", "day_memo", "note_asset", "note_entry_link", "entry_item", "category"]),
  cabinet: new Set([
    "category",
    "cabi_note",
    "cabi_board",
    "cabi_entry_link",
    "cabi_asset",
    "cabinet_item",
    "cabinet_link",
    "entry_item",
  ]),
};
const backgrounds = new Set(["yellow", "blue", "green", "pink"]);
const blockNodes = new Set(["paragraph", "heading", "listItem", "taskItem", "tableRow"]);
const imageTypes = new Set(["image/webp", "image/png", "image/jpeg", "image/gif"]);

export const isLibraryView = (value) => Object.hasOwn(libraryTables, value);
export const libraryHas = (view, table) => libraryTables[view]?.has(table) ?? false;

export function webUrl(value) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function json(value) {
  if (typeof value !== "string") return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

const text = (value) => (typeof value === "string" ? value : "");

function privateImage(value) {
  const ref = value.dataRef;
  if (
    typeof value.id !== "string" ||
    !value.id ||
    !imageTypes.has(value.mime) ||
    !ref ||
    typeof ref.objectId !== "string" ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(ref.objectId) ||
    !Number.isInteger(ref.bytes) ||
    ref.bytes < 1 ||
    ref.bytes > 10 * 1024 * 1024 ||
    ref.bytes !== value.bytes
  )
    return null;
  return { id: value.id, objectId: ref.objectId, bytes: ref.bytes, mime: value.mime };
}

export function noteImage(value) {
  const image = privateImage(value);
  return image && typeof value.week_id === "string" ? { ...image, weekId: value.week_id } : null;
}

export function cabiNoteImage(value) {
  const image = privateImage(value);
  return image && value.owner_kind === "note" && typeof value.owner_id === "string" && value.owner_id
    ? { ...image, noteId: value.owner_id }
    : null;
}

function noteText(node, depth = 0) {
  if (!node || depth > 32) return "";
  if (node.type === "text") return text(node.text);
  if (node.type === "hardBreak") return "\n";
  if (!Array.isArray(node.content)) return "";
  const body = node.content.map((child) => noteText(child, depth + 1)).join("");
  return blockNodes.has(node.type) ? body + "\n" : body;
}

export function editableMemoText(doc) {
  return (
    doc?.type === "doc" &&
    Array.isArray(doc.content) &&
    !doc.attrs &&
    doc.content.every(
      (p) =>
        p?.type === "paragraph" &&
        !p.attrs &&
        Array.isArray(p.content ?? []) &&
        (p.content ?? []).every(
          (span) =>
            span?.type === "text" &&
            typeof span.text === "string" &&
            !span.attrs &&
            (span.marks === undefined || (Array.isArray(span.marks) && !span.marks.length)),
        ),
    )
  );
}

function weekDocument(source) {
  const doc = json(source);
  if (doc?.v !== 1 || !Array.isArray(doc.boxes)) return { boxes: null, edges: [] };
  const boxes = doc.boxes
    .filter((box) => box && typeof box === "object")
    .sort((a, b) =>
      Math.abs((a.y ?? 0) - (b.y ?? 0)) <= 16 ? (a.x ?? 0) - (b.x ?? 0) : (a.y ?? 0) - (b.y ?? 0),
    )
    .flatMap((box) => {
      const id = typeof box.id === "string" && box.id.length > 0 && box.id.length <= 64 ? box.id : null;
      if (box.kind === "image")
        return [{ id, kind: "image", caption: text(box.caption), imageId: text(box.asset) }];
      if (box.kind === "link") {
        return [{ id, kind: "link", title: text(box.title), body: text(box.note), url: webUrl(box.url) }];
      }
      if (box.kind !== "text") return [{ id, kind: "desktop" }];
      const body = noteText(box.content).trim();
      if (box.widget || box.resource) return [{ id, kind: "desktop", body }];
      const plain = editableMemoText(box.content);
      const richContent = !plain && editableMemoDocument(box.content);
      return body
        ? [
            {
              id,
              kind: "text",
              body,
              ...(plain
                ? {
                    editableText: box.content.content
                      .map((p) => (p.content ?? []).map((span) => span.text).join(""))
                      .join("\n"),
                  }
                : {}),
              ...(richContent ? { richContent } : {}),
              background: backgrounds.has(box.bg) ? box.bg : null,
            },
          ]
        : [];
    });
  const layout = new Map(doc.boxes.filter((b) => b && typeof b.id === "string").map((b) => [b.id, b]));
  for (const item of boxes) {
    const box = layout.get(item.id);
    if (!box) continue;
    if (Number.isFinite(box.x) && Number.isFinite(box.y)) {
      item.position = {
        x: Math.max(0, Math.min(16000, box.x)),
        y: Math.max(0, Math.min(16000, box.y)),
        w: Math.max(80, Math.min(1600, Number(box.w) || 260)),
        ...(Number.isFinite(box.z) ? { z: box.z } : {}),
        ...(Number.isFinite(boxFrameH(box))
          ? { h: Math.max(80, Math.min(1200, Math.round(boxFrameH(box)))) }
          : {}),
      };
    }
    if (box.resource?.kind === "note" && typeof box.resource.id === "string") item.noteId = box.resource.id;
  }
  const ids = new Set(boxes.map(({ id }) => id).filter(Boolean));
  const edges = Array.isArray(doc.edges)
    ? doc.edges
        .filter((edge) => edge && ids.has(edge.from) && ids.has(edge.to) && edge.from !== edge.to)
        .slice(0, EDGE_MAX)
        .map(({ id, from, to, label, dir, dash }) => ({
          ...(typeof id === "string" && id ? { id } : {}),
          ...(dash === true ? { dash } : {}),
          from,
          to,
          label: text(label).slice(0, 20),
          dir: dir === "both" || dir === "none" ? dir : "one",
        }))
    : [];
  return { boxes, edges };
}

export function projectLibraryRecord(table, value) {
  if (table === "cabi_board")
    return {
      id: value.id,
      category_id: value.category_id,
      title: "업무 메모보드",
      ...weekDocument(value.doc),
    };
  if (table === "cabi_entry_link")
    return { board_id: value.board_id, box_id: value.box_id, entry_id: value.entry_id };
  if (table === "week_note") return { week_id: value.week_id, ...weekDocument(value.doc) };
  if (table === "note_entry_link")
    return { note_week_id: value.note_week_id, box_id: value.box_id, entry_id: value.entry_id };
  if (table === "cabi_note") {
    const content = json(value.content);
    return {
      id: value.id,
      category_id: value.category_id,
      title: text(value.title),
      text: text(value.plain_text) || noteText(content).trim(),
      updated_at: value.updated_at,
      deleteLocked: Boolean(value.delete_locked),
    };
  }
  if (table === "cabinet_item") {
    return {
      id: value.id,
      title: text(value.title),
      kind: value.kind,
      sort_order: value.sort_order,
      created_at: value.created_at,
      url: value.kind === "link" ? webUrl(value.target) : null,
    };
  }
  return { item_id: value.item_id, category_id: value.category_id, entry_id: value.entry_id };
}
