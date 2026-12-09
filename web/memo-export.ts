import { parseNoteDoc, type PMNode } from "../src/domain/note";
import { renderNoteSnapshot, type SnapImage, type SnapLine } from "../src/export/noteSnapshot";
import { CATEGORY_COLORS, type CategoryColorKey } from "../src/shared/palette";

type NoteBox = {
  id?: string;
  kind: string;
  title?: string;
  body?: string;
  background?: string;
  caption?: string;
  imageId?: string;
  url?: string;
  richContent?: PMNode;
  position?: { x: number; y: number; w: number; h?: number; z?: number };
};
type Relation = { from: string; to: string; label: string; dash?: boolean; dir: string };
type Connection = {
  title: string;
  categoryName?: string;
  color?: string;
  date?: string;
  flagged?: boolean;
  done?: boolean;
};

function textDocument(box: NoteBox): PMNode {
  return (
    box.richContent ?? {
      type: "doc",
      content: (box.body ?? "").split("\n").map((text) => ({
        type: "paragraph",
        ...(text ? { content: [{ type: "text", text }] } : {}),
      })),
    }
  );
}

export function memoMarkdownDocument(boxes: NoteBox[]): PMNode {
  return {
    type: "doc",
    content: boxes.flatMap((box): PMNode[] => {
      const title = box.title
        ? [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: box.title }] }]
        : [];
      if (box.kind === "image" && box.imageId)
        return [{ type: "image", attrs: { asset: box.imageId, alt: box.caption ?? "" } }];
      if (box.kind === "link" && box.url)
        return [
          ...title,
          {
            type: "paragraph",
            content: [{ type: "text", text: box.url, marks: [{ type: "link", attrs: { href: box.url } }] }],
          },
          ...(textDocument(box).content ?? []),
        ];
      return [...title, ...(textDocument(box).content ?? [])];
    }),
  };
}

async function snapshotImage(url: string): Promise<SnapImage> {
  const response = await fetch(url);
  const mime = response.headers.get("content-type") ?? "";
  if (!response.ok || !["image/png", "image/webp", "image/gif", "image/jpeg"].includes(mime))
    throw new Error("이미지를 불러올 수 없습니다.");
  const blob = await response.blob();
  const image = new Image();
  image.src = url;
  await image.decode();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  return { mime, data, width: image.naturalWidth, height: image.naturalHeight };
}

export async function renderWebMemoSnapshot(
  title: string,
  boxes: NoteBox[],
  edges: Relation[],
  images: Map<string, string>,
  related: Map<string, Connection[]>,
) {
  const lines: Record<string, SnapLine> = Object.create(null);
  const assets: Record<string, SnapImage> = Object.create(null);
  const supported = boxes.filter((box) => ["text", "link", "image"].includes(box.kind));
  for (const box of supported) {
    if (box.kind !== "image" || !box.imageId || assets[box.imageId]) continue;
    const url = images.get(box.imageId);
    if (!url) throw new Error("첨부 이미지를 불러올 수 없습니다.");
    assets[box.imageId] = await snapshotImage(url);
  }
  const documents = supported.map((box, index) => {
    const refs = (related.get(box.id ?? "") ?? []).map((connection, row) => {
      const item = `${index}:${row}`;
      lines[item] = {
        catName: connection.categoryName ?? "",
        text: connection.title,
        dateLabel: connection.date ?? "",
        order: String(row).padStart(4, "0"),
        color: CATEGORY_COLORS[connection.color as CategoryColorKey]?.light ?? CATEGORY_COLORS.c1.light,
        flagged: connection.flagged,
        done: connection.done,
      };
      return { item };
    });
    return {
      id: box.id ?? `memo-${index}`,
      kind: box.kind,
      x: box.position?.x ?? 16,
      y: box.position?.y ?? 160 * index,
      w: box.position?.w ?? 320,
      z: box.position?.z ?? index + 1,
      frameH: box.position?.h,
      heightSet: box.position?.h != null,
      asset: box.imageId,
      title: box.title,
      url: box.url,
      note: box.body,
      caption: box.caption,
      bg: box.background,
      content: textDocument(box),
      refs,
    };
  });
  const doc = parseNoteDoc(
    JSON.stringify({
      v: 1,
      boxes: documents,
      edges: edges.map((edge, index) => ({ id: `edge-${index}`, ...edge })),
    }),
  );
  if (!doc.boxes.length) throw new Error("내보낼 메모가 없습니다.");
  const snapshot = await renderNoteSnapshot(
    {
      doc,
      lines,
      images: assets,
      title,
      subtitle: "",
      goneText: "삭제된 기록",
      moreText: (count) => `외 ${count}개`,
    },
    { scale: 2 },
  );
  return { ...snapshot, omitted: boxes.length - doc.boxes.length };
}
