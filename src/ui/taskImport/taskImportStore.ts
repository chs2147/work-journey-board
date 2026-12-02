// 업무 가져오기(improve-v28-spec 4절) — 창 열림·가져오기 실행·되돌리기. 쓰기는 창을 연 그 일지에만(CLAUDE.md 4-7).
import { create } from "zustand";
import type { JournalRepository } from "../../data/repository";
import type { ImportTaskResult, TaskPlan } from "../../domain/taskTemplate";
import { weekIdOf } from "../../domain/week";
import { STR } from "../../shared/strings";
import { goToWeek, reload, reportError, toast, track } from "../board/boardStore";
import { loadCabinet } from "../cabinet/cabinetStore";
import { useCabiChange } from "../cabinet/cabiService";
import { useAppStore } from "../common/appStore";
import { closeKanban, load as loadKanban, useKanban } from "../kanban/kanbanStore";
import { onDetach } from "../common/appController";

interface TaskImportState {
  open: boolean;
  /** 창을 연 일지 — 공간이 바뀌면 [업무 추가]를 막는다 */
  repo: JournalRepository | null;
}

export const useTaskImport = create<TaskImportState>(() => ({ open: false, repo: null }));

export function openTaskImport() {
  const j = useAppStore.getState().journal;
  if (j.state !== "ready") return;
  useTaskImport.setState({ open: true, repo: j.repo });
}

export function closeTaskImport() {
  useTaskImport.setState({ open: false, repo: null });
}

onDetach(closeTaskImport);

/** 지금도 창을 연 그 일지인가 */
export function sameJournal(repo: JournalRepository | null): repo is JournalRepository {
  const j = useAppStore.getState().journal;
  return !!repo && j.state === "ready" && j.repo === repo;
}

async function refresh() {
  await reload();
  if (useKanban.getState().open) await loadKanban();
  await loadCabinet().catch(() => undefined);
  useCabiChange.setState((s) => ({ version: s.version + 1 }));
}

/** 가져오기 실행 — 성공하면 결과, 아니면 null(오류는 알림) */
export async function runTaskImport(
  plan: TaskPlan,
  mode: "new" | "existing",
): Promise<ImportTaskResult | null> {
  const { repo } = useTaskImport.getState();
  if (!sameJournal(repo)) {
    toast(STR.taskImport.journalChanged);
    closeTaskImport();
    return null;
  }
  try {
    const r = await track(() => repo.importTask(plan, { mode }));
    if (!sameJournal(repo)) return r;
    await refresh();
    toast(
      STR.taskImport.done(
        r.categoryName,
        r.created,
        r.itemIds.length,
        r.noteId ? 1 : 0,
        r.cabinetMade.length + r.cabinetLinked.length,
      ),
      [
        {
          label: STR.taskImport.showOnBoard,
          run: () =>
            void (async () => {
              if (useKanban.getState().open) closeKanban();
              await goToWeek(weekIdOf(r.date));
              requestAnimationFrame(() =>
                document
                  .querySelector(`[data-category-id="${r.categoryId}"]`)
                  ?.scrollIntoView({ block: "nearest", inline: "nearest" }),
              );
            })().catch(reportError),
        },
        {
          label: STR.taskImport.undo,
          run: () =>
            void (async () => {
              if (!sameJournal(repo)) return toast(STR.taskImport.journalChanged);
              await track(() => repo.undoImportTask(r));
              await refresh();
              toast(STR.taskImport.undone(r.categoryName));
            })().catch(reportError),
        },
      ],
    );
    return r;
  } catch (e) {
    reportError(e);
    return null;
  }
}
