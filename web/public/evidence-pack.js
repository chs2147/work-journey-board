/* global document, navigator, sessionStorage */

const keyPattern = /^[a-f0-9]{64}$/;
const storageKey = (scope, space) =>
  keyPattern.test(scope ?? "") ? `wj-web-evidence:${scope}:${space}` : null;

export function evidenceItems(scope, space) {
  const key = storageKey(scope, space);
  try {
    const stored = key && JSON.parse(sessionStorage.getItem(key));
    return Array.isArray(stored) ? stored.filter((id) => typeof id === "string" && keyPattern.test(id)) : [];
  } catch {
    return [];
  }
}

function remember(scope, space, items) {
  const key = storageKey(scope, space);
  if (!key) return false;
  try {
    sessionStorage.setItem(key, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

export function addEvidence(scope, space, id) {
  const items = evidenceItems(scope, space);
  if (items.includes(id)) return "이미 근거 묶음에 담긴 원본입니다.";
  return keyPattern.test(id) && remember(scope, space, [...items, id])
    ? "근거 묶음에 담았습니다."
    : "현재 탭에서 근거를 담을 수 없습니다.";
}

export function mountEvidencePack(dialog, { scope, space, graph, reload, download, buildPack, kinds }) {
  const pick = (id) => dialog.querySelector(`#evidence-${id}`);
  const list = pick("items");
  const preview = pick("preview");
  const question = pick("question");
  const purpose = pick("purpose");
  const status = pick("status");
  const copy = pick("copy");
  const save = pick("save");
  const close = pick("close");
  let busy = false;
  let generation = 0;

  function compute() {
    const current = graph();
    const selected = evidenceItems(scope(), space);
    const items = selected.flatMap((key) => {
      const node = current.nodes.get(key);
      if (!node) return [];
      return [
        {
          key,
          kind: node.kind,
          kindLabel: kinds[node.kind],
          title: node.kind === "entry" ? "" : node.title,
          text: node.kind === "cabinet" ? "" : node.text,
          where: node.week ?? node.date ?? "",
        },
      ];
    });
    return {
      ...buildPack(items, { question: question.value, purpose: purpose.value, includePaths: false }),
      missing: selected.length - items.length,
    };
  }

  function action(label, name, fn, disabled = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quiet";
    button.textContent = label;
    button.setAttribute("aria-label", name);
    button.disabled = disabled;
    button.onclick = fn;
    return button;
  }

  function show() {
    const selected = evidenceItems(scope(), space);
    const current = graph();
    const result = compute();
    preview.value = result.text;
    pick("count").textContent =
      `포함 ${result.included.length}개 · 제외 ${result.excluded.length + result.missing}개`;
    list.replaceChildren(
      ...selected.map((key, index) => {
        const row = document.createElement("li");
        const title = current.nodes.get(key)?.title || "원본 없음";
        const text = document.createElement("span");
        text.textContent = title;
        const update = (delta) => {
          const next = [...selected];
          next.splice(index, 1);
          if (delta) next.splice(index + delta, 0, key);
          if (remember(scope(), space, next)) show();
          if (delta) list.children[index + delta]?.querySelector("button:not(:disabled)")?.focus();
        };
        row.append(
          text,
          action("↑", title + " 위로", () => update(-1), busy || index === 0),
          action("↓", title + " 아래로", () => update(1), busy || index === selected.length - 1),
          action("빼기", title + " 묶음에서 빼기", () => update(0), busy),
        );
        return row;
      }),
    );
    copy.disabled = save.disabled = busy || !result.included.length || !question.value.trim();
    question.disabled = purpose.disabled = close.disabled = busy;
    return result;
  }

  async function verify(exportAction) {
    if (busy) return;
    const before = compute();
    const call = generation;
    busy = true;
    show();
    status.textContent = "근거 원본을 확인하는 중입니다.";
    try {
      const loaded = await reload();
      if (call !== generation || !dialog.open) return;
      if (!loaded) {
        status.textContent = "원본을 다시 확인하지 못했습니다.";
        return;
      }
      const current = compute();
      if (before.text !== current.text || before.missing !== current.missing) {
        status.textContent = "원본이 바뀌었습니다. 갱신된 미리보기를 확인해 주세요.";
        return;
      }
      await exportAction(current.text);
      status.textContent = "근거 묶음을 내보냈습니다.";
    } catch {
      status.textContent = "내보내지 못했습니다. 미리보기에서 직접 복사할 수 있습니다.";
    } finally {
      if (call === generation && dialog.open) {
        busy = false;
        show();
      }
    }
  }

  for (const field of [question, purpose])
    field.oninput = () => {
      status.textContent = "";
      show();
    };
  copy.onclick = () => void verify((text) => navigator.clipboard.writeText(text));
  save.onclick = () => void verify((text) => download(text, "근거-묶음.md"));
  close.onclick = () => dialog.close();
  dialog.oncancel = (event) => {
    if (busy) event.preventDefault();
  };
  return {
    open() {
      if (dialog.open) return;
      status.textContent = "";
      show();
      dialog.showModal();
    },
    reset() {
      generation++;
      busy = false;
      dialog.close();
      question.value = purpose.value = preview.value = status.textContent = "";
      list.replaceChildren();
    },
  };
}
