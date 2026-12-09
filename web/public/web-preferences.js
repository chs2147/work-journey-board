/* global localStorage, sessionStorage */
const startKey = "wj-web-start-view";
const welcomeKey = "wj-web-help-seen";
const views = ["day", "week", "kanban", "last-board"];
const workspaceId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const recentKey = (scope) => (/^[a-f0-9]{64}$/.test(scope ?? "") ? "wj-web-recent:" + scope : null);

export function readWebPreference(key) {
  if (!key) return null;
  try {
    const value = sessionStorage.getItem(key);
    if (value !== null) return value;
  } catch {
    // A browser may disable either storage area independently.
  }
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function storeWebPreference(key, value) {
  if (!key) return null;
  try {
    localStorage.setItem(key, value);
    try {
      sessionStorage.removeItem(key);
    } catch {
      // Persistent storage already has the new value.
    }
    return "local";
  } catch {
    try {
      sessionStorage.setItem(key, value);
      return "session";
    } catch {
      return null;
    }
  }
}

export const startView = () => {
  const value = readWebPreference(startKey);
  return views.includes(value) ? value : "day";
};

export const storeStartView = (value) => views.includes(value) && storeWebPreference(startKey, value);

const boardKey = (scope, id) =>
  recentKey(scope) && workspaceId.test(id ?? "") ? `wj-web-board:${scope}:${id}` : null;

export function rememberBoard(scope, id, mode, state) {
  const key = boardKey(scope, id);
  if (!key || !["day", "week"].includes(mode)) return;
  try {
    const existing = JSON.parse(sessionStorage.getItem(key) ?? "{}");
    sessionStorage.setItem(key, JSON.stringify({ ...existing, mode, [mode]: state }));
  } catch {
    // Return to the configured start view when session storage is unavailable.
  }
}

export function boardMemory(scope, id) {
  const key = boardKey(scope, id);
  try {
    return key && JSON.parse(sessionStorage.getItem(key));
  } catch {
    return null;
  }
}

export function spaceStart(id, scope) {
  if (!workspaceId.test(id ?? "")) return "/spaces";
  const mode = startView();
  if (mode !== "last-board") return `/app/${id}/${mode}`;
  const board = boardMemory(scope, id);
  const view = board?.mode === "week" ? "week" : "day";
  const date = board?.[view]?.date;
  return `/app/${id}/${view}` + (/^\d{4}-\d{2}-\d{2}$/.test(date ?? "") ? "?date=" + date : "");
}

export function recentWorkspace(scope) {
  try {
    const value = JSON.parse(readWebPreference(recentKey(scope)));
    if (!workspaceId.test(value?.id ?? "")) return null;
    return value;
  } catch {
    return null;
  }
}

export function rememberWorkspace(scope, id, state, opened) {
  const key = recentKey(scope);
  if (!key || !workspaceId.test(id)) return;
  const previous = recentWorkspace(scope);
  if ((!opened && previous?.id !== id) || (!state && previous?.id === id)) return;
  storeWebPreference(key, JSON.stringify({ id, state: state ?? null, updatedAt: state ? Date.now() : null }));
}

export function showFirstHelp() {
  return !readWebPreference(welcomeKey) && storeWebPreference(welcomeKey, "1");
}
