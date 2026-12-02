// 인사이트 업무 경과 마크다운 저장(improve-v28-spec 3절) — 경과 복사와 같은 글감을 `.md` 하나로.
// 저장 대화상자에서 고른 경로에만 쓰고(exportPathProblem + Rust export_write 재검사), 새 Rust 명령 없음.
import {
  timelineFileName,
  timelineMarkdown,
  type TimelineMeta,
  type TimelineRow,
} from "../../domain/insights";
import { localDate } from "../../domain/localTime";
import { baseName, dirOf, exportPathProblem } from "../../platform";
import { STR } from "../../shared/strings";
import { reportError, toast } from "../board/boardStore";
import { useAppStore } from "../common/appStore";

let busy = false;

/** 저장했으면 경로, 취소·거절이면 null */
export async function saveTimelineMarkdown(rows: TimelineRow[], meta: TimelineMeta): Promise<string | null> {
  if (busy) return null;
  const j = useAppStore.getState().journal,
    platform = useAppStore.getState().platform;
  if (j.state !== "ready" || !platform) return null;
  busy = true;
  try {
    const { repo, dataDir } = j;
    let dir = (await repo.getSettings()).ui.lastExportDir;
    if (!dir || !(await platform.stat(dir)).isDir) {
      dir = platform.join(dataDir, "exports");
      await platform.ensureDir(dir);
    }
    const path = await platform.pickSaveFile(
      STR.insights.saveMdTitle,
      platform.join(dir, timelineFileName(meta.name, meta.span)),
      "markdown",
    );
    if (!path) return null;
    const problem = exportPathProblem(path, dataDir, "markdown");
    if (problem) {
      toast(problem);
      return null;
    }
    if ((await platform.isOneDrivePath(path)) && !window.confirm(STR.export.oneDrive)) return null;
    const text = timelineMarkdown(rows, { ...meta, exportedOn: localDate(platform.now()) });
    await platform.writeExport(path, new TextEncoder().encode(text));
    // 저장 중 일지가 바뀌었으면 설정은 건드리지 않는다(4-7 쓰기는 읽어 온 그 일지에만)
    const now = useAppStore.getState().journal;
    if (now.state === "ready" && now.repo === repo)
      await repo.updateSettings({ ui: { lastExportDir: dirOf(path) } });
    toast(STR.export.saved(baseName(path)), [
      { label: STR.export.openFolder, run: () => void platform.openFolder(dirOf(path)).catch(reportError) },
      { label: STR.export.openFile, run: () => void platform.openFile(path).catch(reportError) },
    ]);
    return path;
  } catch (e) {
    reportError(e);
    return null;
  } finally {
    busy = false;
  }
}
