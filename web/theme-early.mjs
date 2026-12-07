/* global window, document */
import { applyTheme, DEFAULT_THEME, isThemePref } from "../src/shared/theme.ts";
import { readWebPreference, storeWebPreference } from "./public/web-preferences.js";

const key = "wj-web-theme";

function preferredTheme() {
  const saved = readWebPreference(key);
  return isThemePref(saved) ? saved : DEFAULT_THEME;
}

applyTheme(preferredTheme());

let choices;

function selectTheme(preference) {
  if (choices)
    for (const input of choices.querySelectorAll("input")) input.checked = input.value === preference;
}

window.addEventListener("DOMContentLoaded", () => {
  choices = document.querySelector("#web-theme");
  if (!choices) return;
  const status = document.querySelector("#web-theme-status");
  selectTheme(preferredTheme());
  choices.disabled = false;
  choices.addEventListener("change", ({ target }) => {
    if (!isThemePref(target.value)) return;
    const saved = storeWebPreference(key, target.value);
    applyTheme(target.value);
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
  selectTheme(preference);
});
