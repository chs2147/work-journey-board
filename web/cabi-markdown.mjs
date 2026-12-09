/* global fetch */
import JSZip from "jszip";
import { cabiAssetIds } from "../src/domain/cabi";
import { exportCabiMarkdown } from "../src/domain/cabiMarkdown";

export { importCabiMarkdown } from "../src/domain/cabiMarkdown";

const extensions = {
  "image/webp": "webp",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
};

export async function makeCabiMarkdown(title, content, imageUrls) {
  const base =
    Array.from(title, (character) => (character.charCodeAt(0) < 32 ? "_" : character))
      .join("")
      .replace(/[<>:"/\\|?*]/g, "_")
      .trim()
      .slice(0, 80) || "업무노트";
  const ids = cabiAssetIds(content);
  if (!ids.length) {
    return {
      file: exportCabiMarkdown(title, content),
      name: base + ".md",
      mime: "text/markdown;charset=utf-8",
    };
  }
  const zip = new JSZip();
  const paths = new Map();
  for (const [index, id] of ids.entries()) {
    const url = imageUrls.get(id);
    if (!url) throw new Error("ATTACHMENT_UNAVAILABLE");
    const response = await fetch(url);
    const ext = extensions[response.headers.get("content-type")];
    if (!response.ok || !ext) throw new Error("ATTACHMENT_UNAVAILABLE");
    const path = base + "_images/" + (index + 1) + "." + ext;
    paths.set(id, "<" + path + ">");
    zip.file(path, await response.blob());
  }
  zip.file(
    base + ".md",
    exportCabiMarkdown(title, content, (id) => paths.get(id) ?? null),
  );
  return { file: await zip.generateAsync({ type: "blob" }), name: base + ".zip", mime: "application/zip" };
}
