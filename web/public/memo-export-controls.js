/* global document, window, navigator, URL, Blob */
import { iconize } from "/assets/web-icons.js";

export function memoExportControls(title, note, fallback, images, related, status) {
  const tools = document.createElement("div");
  tools.className = "actions memo-export-actions";
  const boxes = note
    ? (note.boxes ?? [])
    : fallback.map(({ date, text }) => ({ kind: "text", title: date, body: text }));
  const supported = boxes.filter(({ kind }) => ["text", "link", "image"].includes(kind));
  if (!supported.length) return tools;
  const download = (blob, name) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  let busy = false;
  const run = async (mode) => {
    if (busy) return;
    busy = true;
    for (const button of tools.children) button.disabled = true;
    status.textContent = "메모보드 파일을 만드는 중입니다.";
    try {
      if (mode === "markdown") {
        const [snapshot, markdown] = await Promise.all([
          import("/assets/memo-export.js"),
          import("/assets/cabi-markdown.js"),
        ]);
        const output = await markdown.makeCabiMarkdown(
          title,
          snapshot.memoMarkdownDocument(supported),
          images,
        );
        download(new Blob([output.file], { type: output.mime }), output.name);
        status.textContent =
          boxes.length === supported.length
            ? "Markdown을 내보냈습니다."
            : `Markdown을 내보냈습니다. 제외된 객체 ${boxes.length - supported.length}개`;
      } else {
        const rendering = import("/assets/memo-export.js").then(({ renderWebMemoSnapshot }) =>
          renderWebMemoSnapshot(title, boxes, note?.edges ?? [], images, related),
        );
        if (mode === "copy")
          await Promise.all([
            rendering,
            navigator.clipboard.write([
              new window.ClipboardItem({ "image/png": rendering.then(({ blob }) => blob) }),
            ]),
          ]);
        const { blob, omitted } = await rendering;
        if (mode === "png") download(blob, title.replace(/[<>:"/\\|?*]/g, "_").slice(0, 100) + ".png");
        status.textContent = mode === "copy" ? "PNG 이미지를 복사했습니다." : "PNG 이미지를 내보냈습니다.";
        if (omitted) status.textContent += ` 제외된 객체 ${omitted}개`;
      }
    } catch {
      status.textContent =
        mode === "copy"
          ? "PNG를 복사하지 못했습니다. PNG 다운로드를 사용해 주세요."
          : "파일을 만들지 못했습니다. 메모와 첨부 이미지를 확인해 주세요.";
    } finally {
      busy = false;
      for (const button of tools.children) button.disabled = false;
    }
  };
  const add = (mode, label) => {
    const button = document.createElement("button");
    button.className = "quiet";
    iconize(button, { png: "camera", copy: "copy", markdown: "doc" }[mode], label);
    button.type = "button";
    button.onclick = () => void run(mode);
    tools.append(button);
  };
  add("png", "PNG 다운로드");
  if (window.ClipboardItem && navigator.clipboard?.write) add("copy", "PNG 복사");
  add("markdown", "이미지 포함 Markdown");
  return tools;
}
