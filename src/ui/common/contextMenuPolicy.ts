// 우클릭 정책(improve-v30-spec 3절) — 모든 창(메인·업무노트/메모보드·Cabinet·폴더 창)에 한 번 설치.
// 1) 자체 메뉴가 있는 곳: 컴포넌트가 onContextMenu로 먼저 처리(메모 상자·크게 보기·보드 항목·칸반 카드).
//    [data-context-menu] 안에서 누르면 그 안의 [data-context-trigger](⋯ 단추)를 눌러 같은 메뉴를 연다.
// 2) 글을 쓰는 칸(입력·글 상자 편집 중)·고른 글이 있을 때는 시스템 메뉴(복사·붙여넣기) 그대로.
// 3) 그 밖에는 시스템 메뉴를 띄우지 않는다(뒤로·새로 고침·검사·이미지 저장 등 앱에 맞지 않는 메뉴).
const EDITABLE =
  "input, textarea, select, [contenteditable='true'], [contenteditable=''], [contenteditable='plaintext-only']";

export function contextMenuAction(target: Element | null, selection: string): "own" | "system" | "block" {
  if (target?.closest?.("[data-context-menu]")?.querySelector("[data-context-trigger]")) return "own";
  if (target?.closest?.(EDITABLE)) return "system";
  if (selection.trim()) return "system";
  return "block";
}

let installed = false;
export function installContextMenuPolicy() {
  if (installed) return;
  installed = true;
  document.addEventListener("contextmenu", (e) => {
    if (e.defaultPrevented) return; // 컴포넌트가 자체 메뉴를 띄움
    const target = e.target instanceof Element ? e.target : null;
    const act = contextMenuAction(target, window.getSelection()?.toString() ?? "");
    if (act === "system") return;
    e.preventDefault();
    if (act === "own") {
      const host = target!.closest("[data-context-menu]")!;
      const trigger = host.querySelector<HTMLElement>("[data-context-trigger]")!;
      if (trigger.getAttribute("aria-expanded") !== "true") trigger.click();
    }
  });
}
