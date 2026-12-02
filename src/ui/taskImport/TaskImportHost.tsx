// 업무 가져오기 진입: Ctrl+Shift+I(맥 ⌘⇧I) — 주간·데일리 보드와 칸반에서만, 다른 창이 떠 있지 않을 때
import { useEffect } from "react";
import { useAppStore } from "../common/appStore";
import { useInsights } from "../insights/insightsStore";
import { useUniverse } from "../universe/universeStore";
import { useExport } from "../export/exportStore";
import { useBoard } from "../board/boardStore";
import { openTaskImport, useTaskImport } from "./taskImportStore";
import { TaskImportDialog } from "./TaskImportDialog";

export function TaskImportHost() {
  const open = useTaskImport((s) => s.open);
  const ready = useAppStore((s) => s.journal.state === "ready");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.altKey || !e.shiftKey || !(e.ctrlKey || e.metaKey) || e.code !== "KeyI") return;
      const app = useAppStore.getState();
      if (app.journal.state !== "ready" || app.settingsOpen) return;
      if (useInsights.getState().open || useUniverse.getState().open || useExport.getState().open) return;
      if (useBoard.getState().addOpen || useTaskImport.getState().open) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      e.preventDefault();
      openTaskImport();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return open && ready ? <TaskImportDialog /> : null;
}
