/* global document, fetch, crypto */
import { iconize } from "/assets/web-icons.js";

const imageFile = (file) => file.type.startsWith("image/");

export function memoImageUpload({ request, submit, busy, status }) {
  const controls = document.createElement("span");
  controls.className = "memo-import-control";
  const pick = document.createElement("button");
  pick.type = "button";
  pick.className = "quiet journal-tool-link";
  iconize(pick, "image", "이미지 추가");
  const input = document.createElement("input");
  input.type = "file";
  input.hidden = true;
  input.multiple = true;
  input.accept = "image/png,image/jpeg,image/webp,image/gif,image/bmp";
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "quiet journal-tool-link";
  retry.textContent = "이미지 추가 재시도";
  retry.hidden = true;
  controls.append(pick, input, retry);

  let pending;
  pick.onclick = () => {
    if (!busy()) input.click();
  };
  input.onchange = () => {
    const files = [...input.files];
    input.value = "";
    if (files.length) void start(files);
  };
  retry.onclick = () => {
    if (pending && !busy()) void save(pending);
  };

  async function start(files, position) {
    if (busy() || pick.disabled) return;
    if (!files.length || files.length > 8 || !files.every(imageFile)) {
      status.textContent = "이미지 파일만 한 번에 최대 8장 선택해 주세요.";
      return;
    }
    pick.disabled = true;
    retry.hidden = true;
    pending = undefined;
    status.textContent = "이미지를 준비하는 중입니다.";
    try {
      const { prepareImage, ImageInputError, IMAGE_TARGET_BYTES, base64Bytes } =
        await import("/assets/memo-image-data.js");
      const items = [];
      for (const file of files) {
        let image;
        try {
          image = await prepareImage(file);
        } catch (error) {
          if (!(error instanceof ImageInputError)) throw error;
          status.textContent = error.message;
          return;
        }
        if (image.bytes > IMAGE_TARGET_BYTES) {
          status.textContent = "저장용 이미지가 8MB를 초과합니다.";
          return;
        }
        if (!controls.isConnected || busy()) return;
        const bytes = base64Bytes(image.data);
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
        const sha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
        items.push({
          bytes,
          metadata: {
            id: crypto.randomUUID(),
            mime: image.mime,
            width: image.width,
            height: image.height,
            bytes: bytes.length,
            sha256,
          },
        });
      }
      if (controls.isConnected && !busy()) await save({ opId: crypto.randomUUID(), position, items });
    } catch {
      if (controls.isConnected) status.textContent = "이미지 파일을 읽지 못했습니다.";
    } finally {
      pick.disabled = false;
    }
  }

  async function save(attempt) {
    pending = attempt;
    pick.disabled = true;
    retry.hidden = true;
    status.textContent = "이미지를 추가하는 중입니다.";
    try {
      const result = await submit(
        attempt.position ?? {},
        attempt.opId,
        async (board) => {
          attempt.grant ??= await request("/memo-image-grant", {
            ...board,
            images: attempt.items.map(({ metadata }) => metadata),
          });
          for (const [index, upload] of attempt.grant.uploads.entries()) {
            const item = attempt.items[index];
            if (upload.ready || item.uploaded) continue;
            const result = await fetch(upload.url, {
              method: "PUT",
              headers: { "content-type": "application/octet-stream", "x-wjb-upload": upload.upload },
              body: item.bytes,
              credentials: "omit",
              redirect: "error",
            });
            if (!result.ok) {
              await result.body?.cancel();
              if ([401, 403].includes(result.status)) attempt.grant = undefined;
              const code = {
                409: "MEMO_IMAGE_NOT_READY",
                413: "MEMO_IMAGE_LIMIT",
                415: "MEMO_IMAGE_FORMAT",
              }[result.status];
              const error = new Error(code ?? "MEMO_IMAGE_UPLOAD");
              error.status = code ? result.status : 503;
              throw error;
            }
            await result.body?.cancel();
            item.uploaded = true;
          }
          await request("/memo-image-commit", { ticket: attempt.grant.ticket });
        },
        (error) => {
          if (error.status >= 400 && error.status < 500) pending = undefined;
        },
      );
      if (result) {
        pending = undefined;
        if (result.refreshed) status.textContent = "이미지를 추가했습니다.";
      }
    } finally {
      pick.disabled = false;
      retry.hidden = !pending;
      if (pending) retry.focus();
    }
  }

  return {
    controls,
    drop(files, position) {
      if (!files.some(imageFile)) return false;
      void start(files, position);
      return true;
    },
    bindPaste(host) {
      host.tabIndex = 0;
      host.addEventListener("paste", (event) => {
        const files = Array.from(event.clipboardData?.files ?? []);
        if (!files.some(imageFile)) return;
        event.preventDefault();
        void start(files);
      });
    },
  };
}
