/* global window, document */
import { applyTheme, DEFAULT_THEME, isThemePref } from "../src/shared/theme.ts";
import { readWebPreference, storeWebPreference } from "./public/web-preferences.js";

const key = "wj-web-theme";

function preferredTheme() {
  const saved = readWebPreference(key);
  return isThemePref(saved) ? saved : DEFAULT_THEME;
}

applyTheme(preferredTheme());

let theme;
window.addEventListener("DOMContentLoaded", () => {
  theme = document.querySelector("#web-theme");
  if (!theme) return;
  const status = document.querySelector("#web-theme-status");
  theme.value = preferredTheme();
  theme.disabled = false;
  theme.addEventListener("change", () => {
    if (!isThemePref(theme.value)) return;
    const saved = storeWebPreference(key, theme.value);
    applyTheme(theme.value);
    status.textContent =
      saved === "local"
        ? "테마를 저장했습니다."
        : saved === "session"
          ? "이 탭에 테마를 적용했습니다."
          : "현재 화면에 테마를 적용했습니다.";
  });
});

window.addEventListener("storage", (event) => {
  if (event.key !== key && event.key !== null) return;
  const preference = preferredTheme();
  applyTheme(preference);
  if (theme) theme.value = preference;
});
