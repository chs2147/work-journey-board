/* global localStorage, sessionStorage */
const startKey = "wj-web-start-view";
const welcomeKey = "wj-web-help-seen";
const views = ["day", "week", "kanban"];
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

export function spaceStart(id) {
  return workspaceId.test(id ?? "") ? `/app/${id}/${startView()}` : "/spaces";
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
