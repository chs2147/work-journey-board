/* global document, localStorage */
import { iconGlyph } from "/assets/web-icons.js";
const svgNS = "http://www.w3.org/2000/svg";
const storageKey = (scope) => (/^[a-f0-9]{64}$/.test(scope ?? "") ? "wj-web-space-order:" + scope : null);

export function displaySpaceMark(container, { color, icon }) {
  container.className = "web-space-mark";
  container.dataset.workColor = color;
  container.dataset.icon = icon;
  container.setAttribute("aria-hidden", "true");
  const graphic = document.createElementNS(svgNS, "svg");
  graphic.setAttribute("viewBox", "0 0 24 24");
  const glyph = document.createElementNS(svgNS, "use");
  glyph.setAttribute("href", "/assets/workspace-icons.svg#" + encodeURIComponent(icon));
  graphic.append(glyph);
  container.replaceChildren(graphic);
}

export function spaceSettingsLink(space) {
  const link = document.createElement("a");
  link.href = `/app/${space.id}/settings`;
  link.className = "journal-tool-link web-icon-button";
  link.title = `${space.name} 워크스페이스 설정`;
  link.setAttribute("aria-label", link.title);
  link.innerHTML = iconGlyph("gear");
  return link;
}

export function orderSpaces(spaces, scope) {
  try {
    const key = storageKey(scope);
    const saved = key && JSON.parse(localStorage.getItem(key));
    if (!Array.isArray(saved)) return spaces;
    const rank = new Map(saved.map((id, index) => [id, index]));
    return [...spaces].sort((a, b) => (rank.get(a.id) ?? saved.length) - (rank.get(b.id) ?? saved.length));
  } catch {
    return spaces;
  }
}

export function rememberSpaceOrder(spaces, scope) {
  const key = storageKey(scope);
  if (!key) return false;
  try {
    localStorage.setItem(key, JSON.stringify(spaces.map(({ id }) => id)));
    return true;
  } catch {
    return false;
  }
}

export function hiddenSpaces(scope) {
  const key = storageKey(scope);
  try {
    const value = key && JSON.parse(localStorage.getItem(key + ":hidden"));
    return new Set(Array.isArray(value) ? value : []);
  } catch {
    return new Set();
  }
}

export function rememberHiddenSpaces(scope, ids) {
  const key = storageKey(scope);
  if (!key) return false;
  try {
    localStorage.setItem(key + ":hidden", JSON.stringify([...ids]));
    return true;
  } catch {
    return false;
  }
}
