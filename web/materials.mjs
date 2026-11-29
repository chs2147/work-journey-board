/* global URL */
const libraryTables = {
  notes: new Set(["week_note", "day_memo", "note_asset"]),
  cabinet: new Set(["category", "cabi_note", "cabinet_item", "cabinet_link"]),
};
const backgrounds = new Set(["yellow", "blue", "green", "pink"]);
const blockNodes = new Set(["paragraph", "heading", "listItem", "taskItem", "tableRow"]);
const imageTypes = new Set(["image/webp", "image/png", "image/jpeg", "image/gif"]);

export const isLibraryView = (value) => Object.hasOwn(libraryTables, value);
export const libraryHas = (view, table) => libraryTables[view]?.has(table) ?? false;

function webUrl(value) {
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

export function noteImage(value) {
  const ref = value.dataRef;
  if (
    typeof value.id !== "string" ||
    !value.id ||
    typeof value.week_id !== "string" ||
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
  return { id: value.id, weekId: value.week_id, objectId: ref.objectId, bytes: ref.bytes, mime: value.mime };
}

function noteText(node, depth = 0) {
  if (!node || depth > 32) return "";
  if (node.type === "text") return text(node.text);
  if (node.type === "hardBreak") return "\n";
  if (!Array.isArray(node.content)) return "";
  const body = node.content.map((child) => noteText(child, depth + 1)).join("");
  return blockNodes.has(node.type) ? body + "\n" : body;
}

function weekBoxes(source) {
  const doc = json(source);
  if (doc?.v !== 1 || !Array.isArray(doc.boxes)) return null;
  return doc.boxes
    .filter((box) => box && typeof box === "object")
    .sort((a, b) =>
      Math.abs((a.y ?? 0) - (b.y ?? 0)) <= 16 ? (a.x ?? 0) - (b.x ?? 0) : (a.y ?? 0) - (b.y ?? 0),
    )
    .flatMap((box) => {
      if (box.kind === "image")
        return [{ kind: "image", caption: text(box.caption), imageId: text(box.asset) }];
      if (box.kind === "link") {
        return [{ kind: "link", title: text(box.title), body: text(box.note), url: webUrl(box.url) }];
      }
      if (box.kind !== "text") return [{ kind: "desktop" }];
      const body = noteText(box.content).trim();
      if (box.widget || box.resource) return [{ kind: "desktop", body }];
      return body ? [{ kind: "text", body, background: backgrounds.has(box.bg) ? box.bg : null }] : [];
    });
}

export function projectLibraryRecord(table, value) {
  if (table === "week_note") return { week_id: value.week_id, boxes: weekBoxes(value.doc) };
  if (table === "cabi_note") {
    const content = json(value.content);
    return {
      id: value.id,
      category_id: value.category_id,
      title: text(value.title),
      text: text(value.plain_text) || noteText(content).trim(),
      updated_at: value.updated_at,
    };
  }
  if (table === "cabinet_item") {
    return {
      id: value.id,
      title: text(value.title),
      kind: value.kind,
      sort_order: value.sort_order,
      url: value.kind === "link" ? webUrl(value.target) : null,
    };
  }
  return { item_id: value.item_id, category_id: value.category_id };
}

export function projectWeekMemo(value) {
  const boxes = weekBoxes(value.doc) ?? [];
  const memo = boxes
    .map((box) => {
      if (box.kind === "image") return box.caption.trim() ? `- (이미지) ${box.caption.trim()}` : "";
      if (box.kind === "link") return [box.title, box.url].filter(Boolean).join(" — ");
      return box.body ?? "";
    })
    .filter((body) => body.trim())
    .join("\n\n");
  return { week_id: value.week_id, memo };
}
