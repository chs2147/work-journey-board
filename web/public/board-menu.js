/* global document, window, innerWidth, innerHeight */
import { iconGlyph } from "/assets/web-icons.js";
import { contextMenuAction } from "/assets/context-menu-policy.js";

export function mountBoardMenu(host) {
  const menu = document.createElement("div");
  menu.className = "board-action-menu web-popover";
  menu.popover = "auto";
  menu.setAttribute("role", "menu");
  host.append(menu);
  let source;

  function show(anchor, label, actions, point) {
    if (!actions.length) return;
    if (menu.matches(":popover-open")) menu.hidePopover();
    source = anchor;
    menu.setAttribute("aria-label", label);
    menu.replaceChildren(
      ...actions.map(([text, run]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "quiet";
        button.setAttribute("role", "menuitem");
        button.tabIndex = -1;
        button.textContent = text;
        button.onclick = () => {
          menu.hidePopover();
          if (anchor.isConnected) anchor.focus({ preventScroll: true });
          run(anchor);
        };
        return button;
      }),
    );
    menu.showPopover();
    const rect = anchor.getBoundingClientRect();
    const x = point?.x ?? rect.left;
    const y = point?.y ?? rect.bottom;
    menu.style.left = Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8)) + "px";
    menu.style.top = Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8)) + "px";
    menu.firstElementChild.focus();
  }

  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      menu.hidePopover();
      if (source?.isConnected) source.focus();
      event.preventDefault();
      return;
    }
    const children = [...menu.children];
    const index = children.indexOf(document.activeElement);
    const next = {
      ArrowUp: (index + children.length - 1) % children.length,
      ArrowDown: (index + 1) % children.length,
      Home: 0,
      End: children.length - 1,
    }[event.key];
    if (next !== undefined) {
      children[next]?.focus();
      event.preventDefault();
    }
  });

  return {
    show,
    trigger(label, actions, context) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "quiet board-menu-trigger";
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-haspopup", "menu");
      button.title = label;
      button.innerHTML = iconGlyph("more");
      button.onclick = () => show(button, label, actions());
      if (context) {
        context.addEventListener("contextmenu", (event) => {
          if (
            event.defaultPrevented ||
            contextMenuAction(event.target, window.getSelection()?.toString() ?? "") === "system"
          )
            return;
          event.preventDefault();
          show(context, label, actions(), { x: event.clientX, y: event.clientY });
        });
        context.addEventListener("keydown", (event) => {
          if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
          event.preventDefault();
          show(context, label, actions());
        });
      }
      return button;
    },
    close: () => {
      if (menu.matches(":popover-open")) menu.hidePopover();
    },
  };
}
