/* global document, localStorage */
import { matchesTagFilter, NO_TAG } from "/assets/tag-data.js";

export function mountTagFilter(details, changed) {
  const options = details.querySelector(".tag-filter-options");
  const summary = details.querySelector("summary");
  const clear = details.querySelector("button");
  let storageKey;
  let tagsSignature;
  let selected = [];
  let assigned = new Map();

  function updateControls() {
    const label = summary.querySelector(".web-label") ?? summary;
    label.textContent = selected.length ? `태그 필터 · ${selected.length}` : "태그 필터";
    summary.toggleAttribute("data-active", selected.length > 0);
    clear.hidden = !selected.length;
    for (const input of options.querySelectorAll("input")) input.checked = selected.includes(input.value);
  }

  function remember() {
    if (!storageKey) return;
    try {
      if (selected.length) localStorage.setItem(storageKey, JSON.stringify(selected));
      else localStorage.removeItem(storageKey);
    } catch {
      // The current page still supports filtering when storage is unavailable.
    }
  }

  function select(next) {
    selected = next;
    updateControls();
    remember();
    changed();
  }

  clear.addEventListener("click", () => {
    select([]);
    summary.focus();
  });
  options.addEventListener("change", ({ target }) => {
    if (target.type !== "checkbox") return;
    select([...options.querySelectorAll(":checked")].map((input) => input.value));
  });

  return {
    update(scope, tags, links) {
      assigned = new Map();
      const liveTags = new Set(tags.map(({ id }) => id));
      for (const { category_id, tag_id } of links) {
        if (!liveTags.has(tag_id)) continue;
        if (!assigned.has(category_id)) assigned.set(category_id, []);
        assigned.get(category_id).push(tag_id);
      }
      const nextKey = scope && "wj-web-tags:" + scope;
      if (nextKey !== storageKey) {
        storageKey = nextKey;
        let persisted;
        try {
          persisted = storageKey && JSON.parse(localStorage.getItem(storageKey));
        } catch {
          // A malformed or inaccessible preference is equivalent to an empty selection.
        }
        selected = Array.isArray(persisted) ? [...new Set(persisted)] : [];
      }
      const all = [...tags, { id: NO_TAG, name: "태그 없음" }];
      const ids = new Set(all.map(({ id }) => id));
      const valid = selected.filter((id) => ids.has(id));
      if (valid.length !== selected.length) {
        selected = valid;
        remember();
      }
      const signature = JSON.stringify(all.map(({ id, name }) => [id, name]));
      if (signature !== tagsSignature) {
        tagsSignature = signature;
        options.replaceChildren(
          ...all.map(({ id, name }) => {
            const label = document.createElement("label");
            const input = document.createElement("input");
            input.type = "checkbox";
            input.value = id;
            label.append(input, name);
            return label;
          }),
        );
      }
      updateControls();
    },
    matches: (categoryId) => matchesTagFilter(assigned.get(categoryId) ?? [], selected),
    includesTag: (id) => id !== NO_TAG && selected.includes(id),
    get active() {
      return Boolean(selected.length);
    },
  };
}
