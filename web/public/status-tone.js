/* global MutationObserver */
// 상태 문구의 알림 색(docs/web-ux-review-phase1.md U1 · web-design-layer.md).
// toneStatus로 쓴 오류·경고 문구에만 data-tone을 붙이고, 문구가 다른 내용으로 바뀌면 자동으로 지운다.
const watched = new WeakSet();

function watch(el) {
  if (watched.has(el)) return;
  watched.add(el);
  new MutationObserver(() => {
    if (el.dataset.toneText !== el.textContent) {
      delete el.dataset.tone;
      delete el.dataset.toneText;
    }
  }).observe(el, { childList: true, characterData: true, subtree: true });
}

export function toneStatus(el, text, tone = "error") {
  if (!el) return;
  watch(el);
  el.dataset.toneText = text;
  el.dataset.tone = tone;
  el.textContent = text;
}
