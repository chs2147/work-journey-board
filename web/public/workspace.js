import { mountProgressSummary } from "/assets/progress-summary.js";
import { installContextMenuPolicy } from "/assets/context-menu-policy.js";
import { openUniverseEdit } from "/assets/universe-edit.js";
import { mountCabiNoteEditor, showCabiDocument } from "/assets/cabi-note-editor.js";
import { mountAddWork } from "/assets/add-work.js";
import { memoExportControls } from "/assets/memo-export-controls.js";
import { memoImageUpload } from "/assets/memo-image-upload.js";
import { mountJournalPlan } from "/assets/journal-plan.js";
import { noteAnchor } from "/assets/note-anchor.js";
/* global document, location, fetch, URL, URLSearchParams, Blob, crypto, addEventListener, removeEventListener, BroadcastChannel, setInterval, matchMedia, history, confirm, ResizeObserver, navigator, localStorage, window, TextDecoder, TextEncoder */
import {
  cabinetEntries,
  noteMarkdown,
  renderCabinet,
  renderMaterial,
  renderNotes,
  renderRelatedList,
} from "/assets/materials.js";
import { mountJournalExport } from "/assets/journal-export.js";
import { iconize, iconLabel } from "/assets/web-icons.js";
import { toneStatus } from "/assets/status-tone.js";
import { mountDateEcho } from "/assets/date-echo.js";
import { boardMemory, rememberBoard, rememberWorkspace, spaceStart } from "/assets/web-preferences.js";
import { displaySpaceMark, hiddenSpaces, orderSpaces, spaceSettingsLink } from "/assets/space-display.js";
import { mountWorkspaceSettings } from "/assets/workspace-settings.js";
import { mountQuickEntry } from "/assets/quick-entry.js";
import { mountEntryTransfer } from "/assets/entry-transfer.js";
import { mountEntryHistory } from "/assets/entry-history.js";
import { mountEntryStructure } from "/assets/entry-structure.js";
import { mountPanelResize } from "/assets/panel-resize.js";
import { mountBoardDrag } from "/assets/board-drag.js";
import { mountBoardMenu } from "/assets/board-menu.js";
import { addEvidence, mountEvidencePack } from "/assets/evidence-pack.js";
import { mountEntryBulk } from "/assets/entry-bulk.js";
import { mountCategorySettings } from "/assets/category-settings.js";
import { categoryMove, mountCategoryOrder, orderedCategories } from "/assets/category-order.js";
import { mountCategoryLifecycle } from "/assets/category-lifecycle.js";
import { mountTagFilter } from "/assets/tag-filter.js";
import { mountTagManagement } from "/assets/tag-management.js";
import { hash } from "/assets/sync-key.js";
import { groupImportant, importantBadge } from "/assets/important-data.js";
import { visibleCategories } from "/assets/category-data.js";
import { splitLinks } from "/assets/entry-links.js";
import {
  enableCardReordering,
  openKanbanPreferences,
  orderCards,
  periodRange,
  reorderVisibleCards,
  sectionPeriods,
} from "/assets/kanban.js";
const journal = document.querySelector("#journal");
installContextMenuPolicy();
const id = journal.dataset.id;
const view = journal.dataset.view;
const address = new URLSearchParams(location.search);
const fromSearch = address.get("from") === "search";
const fromUniverse = address.get("from") === "universe";
const fromOriginalLink = fromSearch || fromUniverse;
const universeData = ["universe", "knowledge"].includes(view)
  ? await import("/assets/universe-data.js")
  : null;
const universeUi = universeData ? await import("/assets/universe.js") : null;
const universeMapUi = view === "universe" ? await import("/assets/universe-map.js") : null;
const showSearchUi = fromSearch || view === "search" || view === "knowledge";
const searchUi = showSearchUi ? await import("/assets/search.js") : null;
const searchData = view === "search" ? await import("/assets/search-data.js") : null;
const initialKnowledge = address.get("card");
const knowledgeKey = /^[a-f0-9]{64}$/.test(initialKnowledge) ? initialKnowledge : null;
const hasCalendar = view === "day" || view === "week";
const boardMenu = hasCalendar ? mountBoardMenu(journal) : null;
const columnLayout = view === "week" ? await import("/assets/board-columns.js") : null;
const calendar = hasCalendar ? await import("/assets/calendar-data.js") : null;
const dayMarkUi = hasCalendar ? await import("/assets/day-mark.js") : null;
const kanbanRules = view === "kanban" ? await import("/assets/kanban-data.js") : null;
let sectionOrderPending;
let sectionOrderSaving = false;
const kanbanTools = view === "kanban" ? await import("/assets/kanban-tools.js") : null;
const cabinetUi = view === "cabinet" ? await import("/assets/cabinet-tools.js") : null;
const cabinetOrderData = view === "cabinet" ? await import("/assets/cabinet-data.js") : null;
const sectionWorkColors = { violet: "c7", amber: "c4", teal: "c3", rose: "c5" };
const core = ["day", "week", "kanban"].includes(view);
const hasRecordPanel = core || ["important", "search", "cabinet", "universe"].includes(view);
const selectionParam = { cabinet: "material", universe: "node" }[view] ?? "record";
const projection = hasCalendar
  ? "board"
  : [
        "notes",
        "cabinet",
        "export",
        "summary",
        "settings",
        "kanban",
        "search",
        "knowledge",
        "universe",
        "insights",
      ].includes(view)
    ? view
    : null;
const mountWeeklySummary =
  view === "summary" ? (await import("/assets/weekly-summary.js")).mountWeeklySummary : null;
const base = "/api/spaces/" + id;
const pick = (name) => document.getElementById(name);
const sectionOrderRetry = pick("kanban-section-order-retry");
const status = pick("journal-status");
const content = pick("journal-content");
const tools = pick("journal-tools");
const dateInput = pick("journal-date");
const queryInput = pick("journal-search");
const cabinetQuery = pick("cabinet-search");
const workFilter = pick("secondary-work");
const searchPeriod = pick("search-period");
const searchType = pick("search-type");
const searchTrail = pick("search-trail");
const universePeriod = pick("universe-period");
const universeKind = pick("universe-kind");
const universeTag = pick("universe-tag");
let universeTagToRestore;
const universeQuery = pick("universe-query");
let universeSnapshot;
let universeGraph;
let universeListSize = 40;
let universeWorkToRestore;
let universeMap;
let universeRelationUndo;
let relationHistory;
const universeView = {
  mode: "galaxy",
  dimension: "2d",
  motion: "drift",
  rotate: false,
  list: matchMedia("(max-width:639px)").matches,
};
let boardCardLinks = new Map();
if (universeKind) {
  pick("universe-filters").open = matchMedia("(min-width: 600px)").matches;
  for (const [kind, title] of Object.entries(universeData.universeKinds)) {
    const option = element("option", title);
    option.value = kind;
    universeKind.append(option);
  }
  restoreUniverseFilters();
  const tools = pick("universe-map-tools");
  tools.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.universeMode) universeView.mode = button.dataset.universeMode;
    if (button.dataset.universeDimension) {
      universeView.dimension = button.dataset.universeDimension;
      if (universeView.dimension === "2d") universeView.rotate = false;
      pick("universe-map-status").hidden = true;
    }
    if (button.id === "universe-list-toggle") universeView.list = !universeView.list;
    if (button.id === "universe-rotate") universeView.rotate = !universeView.rotate;
    render();
  });
  pick("universe-motion").addEventListener("change", (event) => {
    universeView.motion = event.target.value;
    universeMap?.refresh();
  });
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", () => render());
}
let searchNavigation;
let searchScope;
let searchWorkToRestore;
let searchIndexedRows;
let searchIndex = [];
let searchHits = [];
let focusedKnowledge;
const cabinetKind = pick("cabinet-kind");
const cabinetScope = pick("cabinet-scope");
const cabinetLayout = pick("cabinet-layout");
const cabiOrderToggle = pick("cabinet-note-order");
const cabiOrderRetry = pick("cabinet-note-order-retry");
let cabiOrderMode = false;
let cabiOrderPending;
let cabiOrderSaving = false;
const notesDownload = pick("notes-markdown");
let cabinetLinks = [];
let currentNoteMarkdown = "";
const editor = pick("record-editor");
const dialog = pick("record-dialog");
const preview = pick("record-preview");
const heading = pick("record-heading");
const spacePicker = pick("space-picker");
const spacePickerList = pick("space-picker-list");
const spaceStatus = pick("space-picker-status");
const editorContext = pick("record-context");
const editorStatus = pick("record-status");
const editorHome = editor.parentElement;
const columns = content.closest(".journal-columns");
const surface = content.closest(".workbench-surface");
const body = content.closest(".journal-body");
const widePanels = "(min-width: 1100px)";
if (["important", "summary", "search", "export"].includes(view)) {
  surface.id = "workbench-panel";
  mountPanelResize(surface, {
    key: view,
    label: "작업 패널 너비 조절",
    property: "--workbench-panel-width",
    scope: body,
    direction: view === "important" || view === "export" ? 1 : -1,
    minimum: view === "important" ? 275 : 320,
    initial: view === "important" ? 340 : view === "export" ? 720 : 460,
    maximum: view === "export" ? 1200 : 640,
    share: view === "export" ? 0.9 : 0.56,
    media: widePanels,
  });
}
if (["day", "week", "kanban", "universe", "cabinet"].includes(view)) {
  mountPanelResize(dialog, {
    key: view + "-detail",
    label: "기록 상세 너비 조절",
    property: "--workbench-detail-width",
    scope: columns,
    direction: -1,
    minimum: 280,
    initial: view === "universe" ? 300 : 416,
    maximum: 620,
    media: "(min-width: 768px)",
  });
}
if (view === "universe") {
  const filter = pick("universe-filters");
  const toggle = pick("universe-filter-dock-toggle");
  const desktop = matchMedia(widePanels);
  mountPanelResize(filter, {
    key: "universe-filter",
    label: "Universe 필터 너비 조절",
    property: "--universe-filter-width",
    scope: columns,
    direction: 1,
    minimum: 220,
    initial: 250,
    maximum: 440,
    media: widePanels,
  });
  const syncFilter = () => {
    if (desktop.matches) columns.prepend(filter);
    else toggle.after(filter);
    toggle.hidden = !desktop.matches;
    toggle.setAttribute("aria-expanded", String(filter.open));
  };
  filter.addEventListener("toggle", () => toggle.setAttribute("aria-expanded", String(filter.open)));
  toggle.onclick = () => {
    filter.open = !filter.open;
  };
  desktop.addEventListener("change", syncFilter);
  syncFilter();
}
const popupFlag = "window";
const cabinetRoute = `/app/${id}/cabinet`;
if (view === "cabinet" && address.get(popupFlag) === "1") {
  journal.dataset.toolWindow = "";
  const close = pick("cabinet-window-close");
  close.hidden = false;
  close.onclick = () => window.close();
}
if (view !== "cabinet") {
  let cabinetWindow;
  journal.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (
      !link ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    const target = new URL(link.href);
    if (target.origin !== location.origin || target.pathname !== cabinetRoute) return;
    target.searchParams.set(popupFlag, "1");
    if (cabinetWindow && !cabinetWindow.closed) {
      try {
        // Reopening the hub keeps its selection. A material link selects the requested source.
        if (
          target.searchParams.has("material") ||
          target.searchParams.has("work") ||
          cabinetWindow.location.pathname !== cabinetRoute
        ) {
          if (target.searchParams.get("from") === "search") searchNavigation?.copyTo(cabinetWindow);
          cabinetWindow.location.assign(target);
        }
        cabinetWindow.focus();
        event.preventDefault();
        return;
      } catch {
        cabinetWindow = undefined;
      }
    }
    const popup = window.open("about:blank", "_blank", "popup,width=1120,height=800,resizable,scrollbars");
    if (!popup) {
      // Keep the main board available when browser settings allow new tabs but block windows.
      link.target = "_blank";
      link.rel = "noopener";
      return;
    }
    if (target.searchParams.get("from") === "search") searchNavigation?.copyTo(popup);
    popup.opener = null;
    popup.location.replace(target);
    cabinetWindow = popup;
    event.preventDefault();
  });
}
const inlineEditor = () => editor.parentElement !== editorHome;
const textInput = pick("record-text");
const startTimeInput = pick("record-start-time");
const dueDateInput = pick("record-due-date");
const timingButtons = [...editor.querySelectorAll("[data-clear-field]")];
const entryDialog = pick("quick-entry");
const categoryDialog = pick("category-settings");
const categoryButton = pick("journal-category-settings");
const recordedOnlyButton = pick("journal-recorded-only");
// U3: 휴대폰은 기록 줄 손잡이를 평소 숨기고, [기록 옮기기]를 켰을 때만 보인다(넓은 화면·마우스는 그대로)
const moveModeButton = pick("journal-move-mode");
const tagDetails = pick("journal-tag-filter");
const transferDialog = pick("entry-transfer");
const structureDialog = pick("entry-structure");
const bulkDialog = pick("entry-bulk");
const boardRetry = pick("journal-board-retry");
const boardCategoryOrderRetry = pick("journal-category-order-retry");
let boardCategoryOrderPending;
let boardCategoryOrderBusy;
const dayMarkButton = pick("journal-edit-day-mark");
const dayMarkDialog = pick("day-mark-dialog");
const manageKanbanButton = pick("kanban-manage");
const kanbanBulkButton = pick("kanban-bulk");
const kanbanMoveRetry = pick("kanban-move-retry");
const kanbanSectionDialog = pick("kanban-sections");
const kanbanCardDialog = pick("kanban-add-card");
const importantCount = pick("important-count");
const pendingImportant = pick("important-pending");
const doneImportant = pick("important-done");
const addEntryButton = pick("journal-add-entry");
const addWorkButton = pick("journal-add-work");
const refresh = pick("journal-refresh");
const syncIndicator = pick("journal-sync");
const destinationsByRecord = new Map();
const visibleKanbanCards = new Map();
let pendingKanbanMove;
const sectionPeriodDialog = pick("section-period-dialog");
const sectionPeriodChoice = pick("section-period-choice");
const sectionPeriodFrom = pick("section-period-from");
const sectionPeriodTo = pick("section-period-to");
const dayFormat = new Intl.DateTimeFormat("ko-KR", {
  weekday: "short",
  month: "numeric",
  day: "numeric",
  timeZone: "UTC",
});
const weekdayLabels = ["월", "화", "수", "목", "금", "토", "일"];
const shortDate = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
// 데스크탑 카드·패널의 날짜 표기 "12/7(월)"(src/shared 날짜 꼬리표와 같은 꼴)
const shortDay = (iso) => `${shortDate(iso)}(${weekdayLabels[(new Date(iso).getUTCDay() + 6) % 7]})`;
const dateKey = (date) => date.toISOString().slice(0, 10);
const localDate = (date = new Date()) => {
  return dateKey(new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())));
};
const shift = (date, amount) => {
  const parsed = new Date(date + "T00:00:00Z");
  parsed.setUTCDate(parsed.getUTCDate() + amount);
  return dateKey(parsed);
};
const sessionEvents = typeof BroadcastChannel === "function" ? new BroadcastChannel("wj-web-session") : null;
let keys = new Map();
let active = null;
let suspendedEdit;
let cursor = "0";
let syncHead;
let loading = false;
let draft = null;
let generation = 0;
let complete = false;
let dirty = false;
let changingStatus = false;
let entryStateAttempt;
let showDoneImportant = false;
let selectedRecordKey = hasRecordPanel ? recordFromAddress() : null;
let selectedKanbanSection = "todo";
let kanbanScope = null;
let kanbanPreferences = openKanbanPreferences(kanbanScope);
let spaceRequest = 0;
let exportForm;
let progressPanel;
const contextHost = pick("board-context");
const boardMode = address.get("board") === "day" ? "day" : "week";
let memoExpanded;
let summaryPanel;
let loadJob;
let focusedMemo;
let workspaceSettings;
let tagManagement;
let categoryOrder;
let categoryLifecycle;
let recordedOnly = false;
let recordedScope;
if (dateInput) dateInput.value = dateFromAddress();

function dateFromAddress() {
  const date = new URLSearchParams(location.search).get("date") ?? "";
  const parsed = Date.parse(date);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    (view !== "universe" || date >= "0100-01-01") &&
    Number.isFinite(parsed) &&
    dateKey(new Date(parsed)) === date
    ? date
    : localDate();
}

function restoreUniverseFilters() {
  if (!universePeriod) return;
  const params = new URLSearchParams(location.search);
  const period = params.get("period");
  const kind = params.get("kind");
  universePeriod.value = universeData.isUniversePeriod(period) ? period : "week";
  universeKind.value = Object.hasOwn(universeData.universeKinds, kind) ? kind : "";
  universeQuery.value = (params.get("q") ?? "").slice(0, 100);
  universeWorkToRestore = params.get("work") ?? "";
  universeTagToRestore = params.get("tag") ?? "";
}

function recordFromAddress() {
  const key = new URLSearchParams(location.search).get(selectionParam) ?? "";
  return /^[a-f0-9]{64}$/.test(key) ? key : null;
}

function updateAddress(push = false) {
  const url = new URL(location.href);
  if (dateInput) url.searchParams.set("date", selectedDate());
  if (view === "notes") url.hash = "";
  if (universePeriod) {
    for (const [param, value] of [
      ["period", universePeriod.value === "week" ? "" : universePeriod.value],
      ["kind", universeKind.value],
      ["work", workFilter.value],
      ["tag", universeTag.value],
      ["q", universeQuery.value.trim()],
    ]) {
      if (value) url.searchParams.set(param, value);
      else url.searchParams.delete(param);
    }
  }
  if (hasRecordPanel) {
    if (selectedRecordKey) url.searchParams.set(selectionParam, selectedRecordKey);
    else url.searchParams.delete(selectionParam);
  }
  if (push) history.pushState({ recordOpened: true }, "", url);
  else history.replaceState(history.state, "", url);
}

function updateLayout() {
  const width = content.closest(".journal-body").clientWidth;
  const next =
    core && width >= 912 && matchMedia("(min-width: 1024px)").matches
      ? "wide"
      : width >= 648
        ? "split"
        : "single";
  const boardWidth = matchMedia("(min-width:640px)").matches ? "grid" : "list";
  if (journal.dataset.layout === next && journal.dataset.boardWidth === boardWidth) return;
  journal.dataset.boardWidth = boardWidth;
  journal.dataset.layout = next;
  if (core && !inlineEditor()) render();
  else if (dialog.open) showPanel();
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

async function fetchJson(path, payload) {
  const response = await fetch(
    path,
    payload
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        }
      : {},
  );
  const body = await response.json().catch(() => ({}));
  if (response.ok) return body;
  const error = new Error(body.error);
  error.status = response.status;
  throw error;
}

const request = (path, payload) => fetchJson(base + path, payload);
const createKnowledge = pick("knowledge-create");
const manageKnowledge = async (trigger, card) => {
  const { openKnowledgePlan } = await import("/assets/knowledge-plan.js");
  await openKnowledgePlan(trigger, { request, card, workspace: id, date: selectedDate(), recover });
};
if (createKnowledge) createKnowledge.onclick = () => void manageKnowledge(createKnowledge, null);
const universeSpaces = pick("universe-spaces");
if (universeSpaces)
  universeSpaces.onclick = async () => {
    const { openUniverseSpaces } = await import("/assets/universe-spaces.js");
    await openUniverseSpaces(universeSpaces, { id, date: selectedDate(), fetchJson, recover });
  };
const planningButton = pick("journal-planning");
let automaticRepeatKey;
function scheduleCurrentRepeats() {
  if (
    !planningButton ||
    !active.canPlanJournal ||
    calendar.weekIdOf(selectedDate()) !== calendar.weekIdOf(localDate())
  )
    return;
  const week = calendar.weekIdOf(localDate());
  const made = new Set(
    records("recurrence_week")
      .filter(({ value }) => value.week_id === week)
      .map(({ value }) => value.recurrence_id),
  );
  const due = records("recurrence").filter(
    ({ value }) =>
      value.start_week <= week && (!value.end_week || value.end_week >= week) && !made.has(value.id),
  );
  if (!due.length || document.querySelector("dialog[open]") || draft || changingStatus) return;
  const marker =
    week +
    ":" +
    due
      .map(({ key }) => key)
      .sort()
      .join(",");
  if (marker === automaticRepeatKey) return;
  automaticRepeatKey = marker;
  window.setTimeout(async () => {
    await loadJob;
    if (
      !complete ||
      !active?.canPlanJournal ||
      draft ||
      changingStatus ||
      document.querySelector("dialog[open]") ||
      calendar.weekIdOf(selectedDate()) !== week
    ) {
      automaticRepeatKey = undefined;
      return;
    }
    try {
      const proposed = await request("/journal-plan", { action: "repeat-apply", date: localDate() });
      if (!proposed.ticket || !complete) return;
      await request("/journal-plan", { action: "commit", ticket: proposed.ticket });
      if (await reloadWorkspace()) status.textContent = "이번 주 반복 기록을 추가했습니다.";
    } catch (error) {
      if (error.status === 401 || error.status === 404) recover(error);
      else if (error.status === 409) await reloadWorkspace();
      else
        status.textContent =
          "반복 기록을 자동으로 추가하지 못했습니다. 반복·가져오기에서 다시 시도해 주세요.";
    }
  }, 0);
}
if (planningButton)
  mountJournalPlan(planningButton, {
    request,
    selectedDate,
    canOpen: () => canLeaveRecord() && !loading,
    saved: async () => {
      const loaded = await reloadWorkspace();
      status.textContent = loaded ? "변경 내용을 저장했습니다." : "저장했습니다. 새로고침으로 확인해 주세요.";
    },
    recover,
  });
const entryHistory =
  pick("entry-history") &&
  mountEntryHistory(pick("entry-history"), {
    sourceFor: (key) => keys.get("entry_item:" + key)?.edit,
    send: (payload) => request("/entry-history", payload),
    reload: reloadWorkspace,
    status,
    setBusy(value) {
      changingStatus = value;
    },
    allowed: () => !loading && !draft && !changingStatus && !document.querySelector("dialog[open]:modal"),
    recover,
  });

async function showSpaces() {
  if (spacePicker.open) return;
  const started = ++spaceRequest;
  spacePickerList.replaceChildren();
  spaceStatus.textContent = "워크스페이스를 불러오는 중입니다.";
  spacePicker.showModal();
  try {
    const { spaces, orderScope } = await fetchJson("/api/spaces");
    if (started !== spaceRequest || !spacePicker.open) return;
    const hidden = hiddenSpaces(orderScope);
    for (const space of orderSpaces(spaces, orderScope).filter(
      (space) => space.id === id || !hidden.has(space.id),
    )) {
      const row = element("li", "", "work-stripe");
      row.dataset.workColor = space.color;
      const mark = element("span");
      displaySpaceMark(mark, space);
      const link = element("a", "", "space-picker-open");
      link.href = spaceStart(space.id, orderScope);
      link.append(mark, element("span", space.name));
      if (space.id === id) {
        link.setAttribute("aria-current", "true");
        link.addEventListener("click", (event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          spacePicker.close();
        });
      }
      row.append(link, spaceSettingsLink(space));
      spacePickerList.append(row);
    }
    spaceStatus.textContent = spaces.length ? "" : "워크스페이스가 없습니다.";
  } catch (error) {
    if (started !== spaceRequest || !spacePicker.open) return;
    if (error.status === 401) recover(error);
    else
      spaceStatus.textContent =
        "워크스페이스를 불러오지 못했습니다. 워크스페이스 목록에서 다시 시도해 주세요.";
  }
}

function reset({ preserveSearch = false } = {}) {
  boardMenu?.close();
  evidencePack?.reset();
  generation++;
  suspendedEdit?.dialog.remove();
  suspendedEdit = undefined;
  exportForm?.cancel();
  exportForm = undefined;
  progressPanel = undefined;
  contextHost?.replaceChildren();
  pick("cabinet-categories")?.remove();
  summaryPanel?.reset();
  summaryPanel = undefined;
  loadJob = undefined;
  focusedMemo = undefined;
  workspaceSettings?.reset();
  workspaceSettings = undefined;
  tagManagement?.reset();
  tagManagement = undefined;
  categoryOrder = undefined;
  categoryLifecycle?.reset();
  categoryLifecycle = undefined;
  quickEntry?.reset();
  entryTransfer?.reset();
  entryStructure?.reset();
  entryBulk?.reset();
  entryHistory?.reset();
  dayMarkEditor?.reset();
  boardDrag?.reset();
  boardCategoryOrderPending = undefined;
  boardCategoryOrderBusy = undefined;
  if (boardCategoryOrderRetry) boardCategoryOrderRetry.hidden = true;
  kanbanSections?.reset();
  sectionOrderPending = undefined;
  sectionOrderSaving = false;
  if (sectionOrderRetry) sectionOrderRetry.hidden = true;
  kanbanAdd?.reset();
  cabinetTools?.reset();
  cabiNoteManagement?.reset();
  cabiOrderPending = undefined;
  cabiOrderSaving = cabiOrderMode = false;
  if (cabiOrderRetry) cabiOrderRetry.hidden = true;
  openCabiNote?.reset();
  cabinetLinks = [];
  currentNoteMarkdown = "";
  memoOperation = null;
  memoUndo.clear();
  automaticRepeatKey = undefined;
  memoTextDialog?.close();
  if (notesDownload) notesDownload.disabled = true;
  pendingKanbanMove = undefined;
  if (kanbanMoveRetry) kanbanMoveRetry.hidden = true;
  categorySettings?.reset();
  tagFilter?.update(undefined, [], []);
  if (tagDetails) tagDetails.open = false;
  keys.clear();
  universeSnapshot = universeGraph = undefined;
  universeRelationUndo = undefined;
  setRelationHistory(undefined);
  if (restoreRelationButton) restoreRelationButton.hidden = true;
  universeListSize = 40;
  boardCardLinks.clear();
  active = null;
  complete = false;
  loading = false;
  dirty = false;
  changingStatus = false;
  entryStateAttempt = undefined;
  refresh.disabled = false;
  cursor = "0";
  syncHead = undefined;
  closeEditor();
  closePanel();
  spaceRequest++;
  spacePickerList.replaceChildren();
  if (spacePicker.open) spacePicker.close();
  selectedRecordKey = null;
  selectedKanbanSection = "todo";
  if (sectionPeriodDialog?.open) sectionPeriodDialog.close();
  kanbanScope = null;
  kanbanPreferences = openKanbanPreferences(kanbanScope);
  if (queryInput) queryInput.value = "";
  if (cabinetQuery) cabinetQuery.value = "";
  if (workFilter) workFilter.value = "";
  if (searchPeriod) searchPeriod.value = "all";
  if (searchType) searchType.value = "";
  if (!preserveSearch) searchNavigation?.clear();
  searchNavigation = searchScope = searchWorkToRestore = searchIndexedRows = undefined;
  searchIndex = searchHits = [];
  if (searchTrail) {
    searchTrail.hidden = true;
    searchTrail.replaceChildren();
  }
  if (cabinetKind) cabinetKind.value = "";
  content.replaceChildren();
  content.setAttribute("aria-busy", "true");
  tools.hidden = true;
  pick("journal-name").textContent = "워크스페이스";
  pick("journal-space-mark").hidden = true;
  setSyncState("연결 중");
}

function setSyncState(text, state = "") {
  syncIndicator.textContent = text;
  syncIndicator.dataset.state = state;
}

function suspendExpiredEditor() {
  const scope = active?.startScope;
  if (!scope || !changed()) return false;
  const saved = {
    scope,
    key: draft.key,
    original: draft.original,
    changes: editorChanges(),
    dialog: element("dialog", "", "record-dialog"),
  };
  reset();
  suspendedEdit = saved;
  const modal = saved.dialog;
  modal.setAttribute("aria-label", "로그인 후 편집 계속");
  const message = element(
    "p",
    "로그인 시간이 만료됐습니다. 새 탭에서 로그인한 뒤 이 탭에서 편집을 계속할 수 있습니다.",
  );
  message.setAttribute("role", "status");
  const login = element("a", "새 탭에서 로그인", "journal-tool-link");
  login.href = "/login";
  login.target = "_blank";
  login.rel = "noopener";
  const resume = element("button", "로그인 확인", "primary");
  const close = element("button", "초안 닫기", "quiet");
  close.onclick = () => {
    reset();
    location.replace("/login");
  };
  modal.addEventListener("cancel", (e) => {
    e.preventDefault();
  });
  resume.onclick = async () => {
    resume.disabled = true;
    try {
      if (!(await load(true, saved)) || suspendedEdit !== saved) {
        if (suspendedEdit === saved)
          message.textContent = "로그인과 연결 상태를 확인한 뒤 다시 시도해 주세요.";
        return;
      }
      suspendedEdit = undefined;
      modal.remove();
      const row = keys.get("entry_item:" + saved.key);
      if (!editable(row) || !row.value) {
        status.textContent = "원본 기록의 편집 권한을 확인할 수 없습니다.";
        return;
      }
      selectedRecordKey = row.key;
      updateAddress();
      render();
      openEditor(
        row,
        workCategory(new Map(records("category").map((r) => [r.value.id, r.value])), row.value.category_id)
          .name,
      );
      const latest = draft.original;
      for (const [field, input] of [
        ["text", textInput],
        ["startTime", startTimeInput],
        ["dueDate", dueDateInput],
      ]) {
        if (Object.hasOwn(saved.changes, field)) input.value = saved.changes[field] ?? "";
      }
      if (Object.keys(latest).some((k) => latest[k] !== saved.original[k])) {
        draft.conflict = true;
        await compareRecord(draft);
      } else editorStatus.textContent = "로그인 전 입력한 내용을 복구했습니다.";
      syncDraftControls();
    } catch (error) {
      if (suspendedEdit !== saved) return;
      if (error.status === 404) {
        reset();
        location.replace("/spaces");
        return;
      }
      message.textContent =
        error.status === 401
          ? "새 탭에서 로그인을 완료한 뒤 다시 확인해 주세요."
          : "연결을 확인한 뒤 다시 시도해 주세요.";
    } finally {
      resume.disabled = false;
    }
  };
  const actions = element("div", "", "actions");
  actions.append(login, resume, close);
  modal.append(message, actions);
  journal.append(modal);
  modal.showModal();
  return true;
}

function recover(error) {
  if (error.message === "SPACE_ARCHIVED") {
    reset();
    location.replace("/spaces?notice=space-archived");
  } else if (error.status === 401) {
    if (suspendedEdit || suspendExpiredEditor()) return;
    reset();
    location.replace("/login");
  } else if (error.status === 404) {
    reset();
    location.replace("/spaces");
  } else {
    setSyncState("연결 확인", "error");
    toneStatus(
      status,
      error.message === "UNSUPPORTED_SCHEMA"
        ? "이 워크스페이스를 열려면 최신 웹 버전이 필요합니다."
        : "기록을 불러오지 못했습니다. 새로고침으로 다시 시도해 주세요.",
    );
  }
}

function apply(snapshot, rows) {
  if (!rows.length) return;
  if (snapshot.records === keys) snapshot.records = new Map(keys);
  for (const row of rows) {
    const key = row.table + ":" + row.key;
    if (row.value === null && !row.edit) snapshot.records.delete(key);
    else snapshot.records.set(key, row);
  }
}

async function sync(steps, snapshot) {
  let more;
  do {
    const params = new URLSearchParams({ after: snapshot.cursor });
    if (projection) params.set("view", projection);
    if (view === "knowledge" && knowledgeKey) params.set("card", knowledgeKey);
    const page = await request("/changes?" + params);
    if (steps !== generation) return;
    apply(snapshot, page.records);
    snapshot.cursor = page.next;
    snapshot.syncHead = page.head;
    more = page.more;
  } while (more);
}

function load(full = false, resume) {
  if (loadJob) return loadJob;
  const job = loadSnapshot(full, resume).finally(() => {
    if (loadJob === job) loadJob = undefined;
  });
  loadJob = job;
  return job;
}

async function loadSnapshot(full, resume) {
  if (loading || draft || changingStatus || (suspendedEdit && suspendedEdit !== resume)) return;
  loading = true;
  refresh.disabled = true;
  const started = ++generation;
  const fromBeginning = full || !complete;
  const snapshot = { records: fromBeginning ? new Map() : keys, cursor: fromBeginning ? "0" : cursor };
  let nextHeader = active;
  if (fromBeginning) {
    status.textContent = "불러오는 중…";
    setSyncState("불러오는 중…");
  } else status.textContent = "";
  try {
    if (fromBeginning) {
      const params = new URLSearchParams({ start: "1" });
      if (["kanban", "settings", "cabinet", "universe"].includes(view)) params.set("view", view);
      if (tagDetails) params.set("view", "board");
      if (showSearchUi) params.set("navigation", "search");
      nextHeader = await request("/header" + (params.size ? "?" + params : ""));
      if (started !== generation) return;
      if (resume && nextHeader.startScope !== resume.scope) {
        reset();
        location.replace("/spaces");
        return;
      }
      let next;
      while (view !== "more") {
        const params = new URLSearchParams({ manifest: nextHeader.manifest });
        if (projection) params.set("view", projection);
        if (view === "knowledge" && knowledgeKey) params.set("card", knowledgeKey);
        if (next) {
          params.set("table", next[0]);
          params.set("key", next[1]);
        }
        const page = await request("/records?" + params);
        if (started !== generation) return;
        apply(snapshot, page.records);
        next = page.next;
        if (!next) break;
      }
    }
    if (view !== "more") await sync(started, snapshot);
    if (started !== generation) return;
    if (["summary", "settings", "cabinet"].includes(view) && keys !== snapshot.records) {
      for (const [key, row] of keys) {
        if (row.table !== (view === "summary" ? "weekly_summary" : "app_meta")) continue;
        const received = snapshot.records.get(key);
        if (row.rev > (received?.rev ?? -1)) snapshot.records.set(key, row);
      }
    }
    const recordsChanged = keys !== snapshot.records;
    keys = snapshot.records;
    cursor = snapshot.cursor;
    syncHead = snapshot.syncHead;
    active = nextHeader;
    if (searchUi && active.searchScope !== searchScope) {
      searchScope = active.searchScope;
      searchNavigation = searchUi.openSearchNavigation(id, searchScope);
      const filters = queryInput && searchNavigation.filters();
      if (filters) {
        queryInput.value = typeof filters.query === "string" ? filters.query.slice(0, 100) : "";
        searchType.value = filters.type ?? "";
        searchPeriod.value = filters.period === "week" ? "week" : "all";
        searchWorkToRestore = filters.work;
      }
    }
    if (view === "kanban" && kanbanScope !== (active.kanbanPreferenceScope ?? null)) {
      kanbanScope = active.kanbanPreferenceScope ?? null;
      kanbanPreferences = openKanbanPreferences(kanbanScope);
    }
    rememberWorkspace(active.startScope, id, view === "more" ? undefined : "ready", !complete);
    const remembered = !complete && hasCalendar && boardMemory(active.startScope, id)?.[view];
    renderSpaceHeader();
    complete = true;
    content.setAttribute("aria-busy", "false");
    tools.hidden = false;
    if (recordsChanged || dirty) render();
    if (remembered?.date === selectedDate() && !selectedRecordKey) {
      weekGridScroll = Number.isFinite(remembered.horizontal) ? remembered.horizontal : 0;
      const grid = content.querySelector(".board-grid-scroll");
      if (grid) grid.scrollLeft = weekGridScroll;
      content.closest(".journal-body").scrollTop = remembered.vertical ?? 0;
      const focus =
        /^[a-f0-9]{64}$/.test(remembered.focus ?? "") &&
        content.querySelector(`[data-record-key="${remembered.focus}"]`);
      if (document.activeElement === document.body && focus) focus.focus({ preventScroll: true });
    }
    dirty = false;
    status.textContent = "";
    setSyncState("동기화됨", "ready");
    return true;
  } catch (error) {
    if (started === generation) {
      if (![401, 404].includes(error.status) && view !== "more")
        rememberWorkspace(nextHeader?.startScope, id, "error", !complete);
      content.setAttribute("aria-busy", "false");
      recover(error);
    }
  } finally {
    if (started === generation) {
      loading = false;
      refresh.disabled = false;
    }
  }
}

function records(table) {
  return [...keys.values()].filter(
    (row) => row.table === table && (table !== "category_tag" || row.value !== null),
  );
}

function tagRows() {
  return records("tag").sort(
    (a, b) =>
      (a.value.sort_order ?? 0) - (b.value.sort_order ?? 0) || a.value.name.localeCompare(b.value.name, "ko"),
  );
}

const tagFilter = tagDetails && mountTagFilter(tagDetails, render);
const categorySettings =
  categoryDialog &&
  mountCategorySettings(categoryDialog, {
    categories: () =>
      records("category").sort(
        (a, b) => a.value.sort_order - b.value.sort_order || a.value.name.localeCompare(b.value.name, "ko"),
      ),
    tagsFor: (categoryId) =>
      tagRows()
        .filter(({ target }) => target)
        .map(({ value, target }) => {
          const key = hash(["category_tag", [categoryId, value.id]]);
          const row = keys.get("category_tag:" + key);
          return {
            id: value.id,
            name: value.name,
            tag: target,
            link: row?.edit ?? null,
            linked: Boolean(row?.value),
          };
        }),
    send: (payload) => request("/category", payload),
    reload: reloadWorkspace,
    recover,
    saved: async () => {
      await loadJob;
      dirty = true;
      if (await load()) {
        status.textContent = "업무 설정을 저장했습니다.";
        categoryButton.focus();
      }
    },
  });
categoryButton?.addEventListener("click", () => {
  if (!canLeaveRecord() || loading) return;
  discardPanelSelection();
  categorySettings.open();
});

function transferSource(key) {
  const item = keys.get("entry_item:" + key);
  if (!item || !editable(item) || !active.canTransferEntries || syncHead === undefined) return null;
  const { value } = item;
  let count = 1;
  if (value.depth === 0) {
    const cell = records("entry_item")
      .filter((row) => row.value.category_id === value.category_id && row.value.date === value.date)
      .sort(itemSort);
    for (let index = cell.indexOf(item) + 1; cell[index]?.value.depth === 1; index++) count++;
  }
  const category = records("category").find((row) => row.value.id === value.category_id)?.value.name;
  return {
    key,
    count,
    head: syncHead,
    edit: item.edit,
    date: value.date,
    text: value.text,
    category: category ?? "업무 미지정",
  };
}

const entryTransfer =
  transferDialog &&
  mountEntryTransfer(transferDialog, {
    sourceFor: transferSource,
    send: (payload) => request("/transfer", payload),
    reload: reloadWorkspace,
    recover,
    targetUrl: (date, key) => `/app/${id}/day?date=${date}&record=${key}`,
  });
transferDialog?.addEventListener("close", () => {
  if (!transferDialog.open) render();
});

function structureCell(date, categoryId) {
  const category = records("category").find(({ value }) => value.id === categoryId);
  return {
    date,
    categoryId,
    categoryKey: category?.key,
    name: category?.value.name ?? "업무 미지정",
    head: syncHead,
    rows: records("entry_item")
      .filter(({ value }) => value.date === date && value.category_id === categoryId)
      .sort(itemSort)
      .map(({ key, value, edit }) => ({
        key,
        text: String(value.text ?? ""),
        depth: value.depth,
        doneAt: value.flag_done_at,
        flagged: value.flagged,
        edit,
      })),
  };
}

const entryStructure =
  structureDialog &&
  mountEntryStructure(structureDialog, {
    sourceFor: (key) => {
      const source = keys.get("entry_item:" + key);
      if (!source || !editable(source) || !active.canOrganizeEntries || syncHead === undefined) return null;
      return structureCell(source.value.date, source.value.category_id);
    },
    cellFor: structureCell,
    categoriesFor: (date) => (/^\d{4}-\d{2}-\d{2}$/.test(date) ? entryCategories(date) : []),
    send: (payload) => request("/entry-structure", payload),
    reload: reloadWorkspace,
    moved: (date, key) =>
      location.assign(`/app/${id}/${view}?date=${encodeURIComponent(date)}&record=${key}`),
    recover,
  });
structureDialog?.addEventListener("close", () => {
  if (!structureDialog.open) render();
});

const entryBulk =
  bulkDialog &&
  mountEntryBulk(bulkDialog, {
    sourceFor(key) {
      if (view === "kanban") return kanbanBulkCell();
      const source = keys.get("entry_item:" + key);
      if (!active?.canUseBoardTools || !source || !editable(source) || syncHead === undefined) return null;
      return structureCell(source.value.date, source.value.category_id);
    },
    cellFor: view === "kanban" ? kanbanBulkCell : structureCell,
    send: (payload) => request("/entry-bulk-state", payload),
    reload: reloadWorkspace,
    recover,
  });
bulkDialog?.addEventListener("close", () => {
  if (!bulkDialog.open) render();
});

const cabinetTools = cabinetUi?.mountCabinetTools({
  current: () => ({
    head: active?.canManageCabinet ? syncHead : undefined,
    links: cabinetLinks,
    categories: records("category").sort(
      (a, b) => a.value.sort_order - b.value.sort_order || a.value.name.localeCompare(b.value.name, "ko"),
    ),
    work: workFilter.value,
  }),
  send: (payload) => request("/cabinet-manage", payload),
  reload: reloadWorkspace,
  recover,
  select(key, action, loaded) {
    if (!loaded) {
      status.textContent = "저장했습니다. 새로고침으로 최신 자료를 확인해 주세요.";
      return;
    }
    if (action === "create") {
      cabinetQuery.value = "";
      workFilter.value = "";
      cabinetKind.value = "";
    }
    viewRecord(key);
    status.textContent = action === "create" ? "링크를 저장했습니다." : "업무 연결을 저장했습니다.";
  },
});

const cabiNoteManagement = cabinetUi?.mountCabiNoteManagement({
  current(key) {
    const note = key ? keys.get("cabi_note:" + key) : undefined;
    return {
      head: active?.canManageCabinet ? syncHead : undefined,
      work: workFilter.value,
      categories: records("category").sort((a, b) => a.value.sort_order - b.value.sort_order),
      note,
      assets: note
        ? records("cabi_asset")
            .filter((row) => row.asset && row.value.noteId === note.value.id)
            .map((row) => row.asset)
        : [],
    };
  },
  send: (payload) => request("/cabi-note-manage", payload),
  reload: reloadWorkspace,
  recover,
  selected(key, action, loaded) {
    if (!loaded) {
      status.textContent = "저장했습니다. 새로고침으로 최신 업무노트를 확인해 주세요.";
      return;
    }
    if (action === "delete") {
      discardPanelSelection();
      pick("cabinet-add-note").focus();
      status.textContent = "업무노트를 삭제했습니다.";
    } else if (action === "create") {
      cabinetQuery.value = workFilter.value = cabinetKind.value = "";
      viewRecord(key);
      openCabiNote(key, preview.querySelector("[data-open-cabi-note]"));
    } else if (action === "move") {
      workFilter.value = "";
      render();
      preview.querySelector('[aria-label="다른 업무로 옮기기"]')?.focus();
      status.textContent = "업무노트를 옮겼습니다.";
    } else preview.querySelector(".cabi-note-management button")?.focus();
  },
});

const kanbanActions = {
  current: kanbanData,
  send: (payload) => request("/kanban-manage", payload),
  reload: reloadWorkspace,
  recover,
};

function moveKanbanSection(source, target, after) {
  if (
    !active?.canManageKanban ||
    sectionOrderPending ||
    sectionOrderSaving ||
    loading ||
    changingStatus ||
    !canLeaveRecord()
  )
    return;
  const { order, head } = kanbanData();
  if (source === target || !order.includes(source) || !order.includes(target)) return;
  const next = kanbanRules.moveColumn(order, source, order.indexOf(target) + Number(after));
  if (next.every((key, index) => key === order[index])) return;
  void saveSectionOrder({ action: "section-order", head, order: next, opId: crypto.randomUUID() }, source);
}

async function saveSectionOrder(payload, source) {
  if (sectionOrderSaving) return;
  const attempt = (sectionOrderPending = { payload, source });
  sectionOrderSaving = true;
  changingStatus = true;
  sectionOrderRetry.hidden = true;
  status.textContent = "섹션 순서를 저장하는 중입니다.";
  try {
    await request("/kanban-manage", payload);
    if (sectionOrderPending !== attempt) return;
    sectionOrderPending = undefined;
    changingStatus = false;
    const restored = await reloadWorkspace();
    status.textContent = restored ? "섹션 순서를 저장했습니다." : "저장했습니다. 새로고침으로 확인해 주세요.";
  } catch (error) {
    if (sectionOrderPending !== attempt) return;
    if (error.status === 401 || error.status === 404) return recover(error);
    if (error.status < 500) sectionOrderPending = undefined;
    changingStatus = false;
    if (error.status === 409) {
      await reloadWorkspace();
      status.textContent = "다른 기기에서 보드를 바꿨습니다. 최신 섹션 순서를 확인해 주세요.";
    } else status.textContent = "순서 변경을 확인하지 못했습니다. 다시 시도해 주세요.";
  } finally {
    sectionOrderSaving = false;
    changingStatus = false;
    sectionOrderRetry.hidden = !sectionOrderPending;
    if (sectionOrderPending) sectionOrderRetry.focus();
    else if (complete) {
      const grip = [...content.querySelectorAll("[data-lane-order-grip]")].find(
        (node) => node.closest("[data-kanban-lane]")?.dataset.kanbanLane === source,
      );
      if (grip && grip.getClientRects().length) grip.focus();
      else focusKanbanSection(source);
    }
  }
}
sectionOrderRetry?.addEventListener("click", () => {
  if (sectionOrderPending) void saveSectionOrder(sectionOrderPending.payload, sectionOrderPending.source);
});
const kanbanSections =
  kanbanSectionDialog && kanbanTools.mountKanbanSections(kanbanSectionDialog, kanbanActions);
const kanbanAdd =
  kanbanCardDialog &&
  kanbanTools.mountKanbanCardAdd(kanbanCardDialog, {
    ...kanbanActions,
    categoriesFor: (day) => (/^\d{4}-\d{2}-\d{2}$/.test(day) ? entryCategories(day) : []),
    saved(payload, result, loaded) {
      selectedKanbanSection = payload.section;
      if (selectedDate() !== payload.date) changeDate(payload.date);
      if (workFilter.value && workFilter.value !== payload.category) {
        workFilter.value = "";
        workFilter.dataset.current = "";
      }
      render();
      status.textContent = loaded ? "카드를 추가했습니다." : "저장했습니다. 새로고침으로 확인해 주세요.";
      if (loaded) {
        if (visibleKanbanCards.has(result.key)) focusRecord(result.key);
        else viewRecord(result.key);
      }
    },
  });
manageKanbanButton?.addEventListener("click", () => {
  if (active?.canManageKanban && syncHead !== undefined && canLeaveRecord() && !loading && !changingStatus) {
    discardPanelSelection();
    kanbanSections.open();
  }
});
kanbanBulkButton?.addEventListener("click", () => {
  if (active?.canManageKanban && syncHead !== undefined && canLeaveRecord() && !loading && !changingStatus) {
    discardPanelSelection();
    entryBulk.open();
  }
});

const boardDrag =
  boardRetry &&
  mountBoardDrag(content, {
    sourceFor(key) {
      if (
        loading ||
        draft ||
        changingStatus ||
        [entryDialog, categoryDialog, structureDialog, bulkDialog].some((panel) => panel?.open)
      )
        return null;
      const source = keys.get("entry_item:" + key);
      if (
        !source ||
        !editable(source) ||
        !active.canUseBoardTools ||
        !active.canOrganizeEntries ||
        syncHead === undefined
      )
        return null;
      return { edit: source.edit, head: syncHead };
    },
    send: (payload) => request("/entry-structure", payload),
    reload: reloadWorkspace,
    status,
    retry: boardRetry,
    recover,
    focus(key) {
      const grip = content.querySelector(`[data-board-row="${key}"] [data-board-grip]`);
      if (grip) grip.focus();
      else focusRecord(key);
    },
  });

function dayMarkSource(date) {
  const row = keys.get("day_mark:" + hash(["day_mark", [date]]));
  const holidaySettings = records("app_meta")[0]?.value.holiday;
  const holiday = calendar.calendarMarks(date, date, holidaySettings, []).get(date);
  const manual = row?.value ?? null;
  return {
    date,
    manual,
    holiday,
    mark: manual ? { ...manual, source: "user" } : holiday,
    edit: row?.edit ?? null,
    editable: active?.schema === 20 && (!row || Boolean(row.edit)),
  };
}

function renderDayMarkTools(mark, date) {
  const badge = pick("journal-day-mark");
  badge.hidden = !mark;
  badge.textContent = dayMarkUi.dayMarkDisplay(mark);
  badge.dataset.markKind = mark?.kind ?? "";
  const change = dayMarkSource(date);
  dayMarkButton.hidden = !change.editable;
  pick("journal-day-mark-tools").hidden = !mark && !change.editable;
}

const dayMarkEditor =
  dayMarkDialog &&
  dayMarkUi.mountDayMark(dayMarkDialog, {
    sourceFor: dayMarkSource,
    send: (payload) => request("/day-mark", payload),
    reload: reloadWorkspace,
    recover,
    saved(loaded) {
      status.textContent = loaded ? "휴가 표시를 저장했습니다." : "저장했습니다. 새로고침으로 확인해 주세요.";
      dayMarkButton.focus();
    },
  });
dayMarkButton?.addEventListener("click", () => {
  if (!loading && canLeaveRecord()) {
    discardPanelSelection();
    dayMarkEditor.open(selectedDate());
  }
});

function entryCategories(date) {
  const day = new Date(date + "T00:00:00Z").getUTCDay();
  const monday = shift(date, -((day + 6) % 7));
  const sunday = shift(monday, 6);
  const inWeek = new Map();
  for (const { value } of records("category_period")) {
    if (inWeek.get(value.category_id)) continue;
    inWeek.set(
      value.category_id,
      value.start_date <= sunday && (value.end_date === null || value.end_date >= monday),
    );
  }
  return records("category")
    .filter(({ value, target }) => target && inWeek.get(value.id) !== false)
    .sort(
      (a, b) => a.value.sort_order - b.value.sort_order || a.value.name.localeCompare(b.value.name, "ko"),
    );
}

const quickEntry =
  entryDialog &&
  mountQuickEntry(entryDialog, {
    send: (payload) => request("/entries", payload),
    optionsFor: entryCategories,
    nextSequence: (date, id) =>
      records("entry_item").reduce(
        (sequence, { value }) =>
          value.date === date && value.category_id === id ? Math.max(sequence, value.seq + 1) : sequence,
        1,
      ),
    nextOrder: () =>
      records("category").reduce((order, { value }) => Math.max(order, value.sort_order + 1), 1),
    defaultTags: () => tagRows().filter(({ value, target }) => target && tagFilter?.includesTag(value.id)),
    reload: reloadWorkspace,
    recover,
    saved: async (date, keys) => {
      await loadJob;
      dateInput.value = date;
      updateAddress();
      dirty = true;
      if (await load()) {
        viewRecord(keys.at(-1));
        status.textContent = keys.length + "개 기록을 저장했습니다.";
      }
    },
  });

if (addWorkButton) {
  const openAddWork = mountAddWork(pick("add-work"), {
    date: selectedDate,
    categories: () => records("category"),
    tags: tagRows,
    defaults: () =>
      tagRows()
        .filter(({ value }) => tagFilter?.includesTag(value.id))
        .map(({ value }) => value.id),
    send: (payload) => request("/category-create", payload),
    reload: reloadWorkspace,
    recover,
    onDone: (categoryId, name, again) => {
      const row = content.querySelector(`[data-category-id="${categoryId}"]`);
      if (!again) row?.scrollIntoView({ block: "nearest" });
      status.textContent =
        name +
        (row ? " 업무를 추가했습니다." : " 업무를 추가했습니다. 현재 업무 필터에 따라 숨겨질 수 있습니다.");
    },
  });
  addWorkButton.addEventListener("click", () => {
    if (active?.schema === 20 && canLeaveRecord()) openAddWork();
  });
}

function beginEntry(date, work, cellButton) {
  if (active?.schema !== 20 || !canLeaveRecord()) return;
  discardPanelSelection();
  quickEntry.open(date, work, cellButton);
}

function dayMenu(date, anchor) {
  return boardMenu.trigger(
    date + " 작업",
    () => [
      [
        "이 날짜 열기",
        () => {
          if (changeDate(date) && view !== "day") location.assign(`/app/${id}/day?date=${date}`);
        },
      ],
      ...(active.schema === 20 ? [["기록 추가", (button) => beginEntry(date, undefined, button)]] : []),
      ...(dayMarkSource(date).editable
        ? [
            [
              "휴가 설정",
              () => {
                if (!loading && canLeaveRecord()) {
                  discardPanelSelection();
                  dayMarkEditor.open(date);
                }
              },
            ],
          ]
        : []),
    ],
    anchor,
  );
}

function workMenu(category, date, writable, anchor) {
  const cabinet = element("a", "", "visually-hidden");
  cabinet.href = `/app/${id}/cabinet?${new URLSearchParams({ date, work: category.id })}`;
  cabinet.target = "_blank";
  cabinet.rel = "noopener";
  const menu = boardMenu.trigger(
    category.name + " 업무 작업",
    () => [
      ...(writable.has(category.id)
        ? [["기록 추가", (button) => beginEntry(date, category.id, button)]]
        : []),
      ...(active.schema === 20
        ? [
            [
              "업무 설정",
              () => {
                if (!loading && canLeaveRecord()) {
                  discardPanelSelection();
                  categorySettings.open(category.id);
                }
              },
            ],
          ]
        : []),
      ["Cabi.NET에서 업무 자료 열기", () => cabinet.click()],
    ],
    anchor,
  );
  const controls = element("span", "", "board-work-menu");
  controls.append(menu, cabinet);
  cabinet.tabIndex = -1;
  cabinet.setAttribute("aria-hidden", "true");
  return controls;
}

function boardCategoryKeys() {
  return new Map(
    active.canReorderCategories && syncHead !== undefined
      ? records("category").map(({ key, value }) => [value.id, key])
      : [],
  );
}

function boardCategoryGrip(row, category, key) {
  if (!key) return "";
  row.dataset.boardCategoryOrder = key;
  const grip = element("button", "⠿", "quiet kanban-handle board-category-order-grip");
  grip.type = "button";
  grip.dataset.boardCategoryGrip = "";
  grip.setAttribute("aria-label", category.name + " 순서 이동");
  grip.setAttribute("aria-description", "끌거나 위·아래 방향키로 업무 순서를 바꿉니다.");
  return grip;
}

function installBoardCategoryOrder(list) {
  if (!list.querySelector("[data-board-category-grip]")) return;
  enableCardReordering(
    list,
    (source, target, after) => {
      if (loading || changingStatus || boardCategoryOrderPending || !target || !canLeaveRecord()) return;
      const payload = categoryMove(orderedCategories(records("category")), source, target, after, syncHead);
      if (payload) void saveBoardCategoryOrder(payload);
    },
    "data-board-category-order",
    "data-board-category-grip",
  );
}

async function saveBoardCategoryOrder(payload) {
  if (boardCategoryOrderBusy || loading || changingStatus) return;
  boardCategoryOrderBusy = boardCategoryOrderPending = payload;
  changingStatus = true;
  boardCategoryOrderRetry.hidden = true;
  status.textContent = "업무 순서를 저장하는 중입니다.";
  try {
    await request("/category-order", payload);
    if (boardCategoryOrderBusy !== payload) return;
    boardCategoryOrderPending = undefined;
    changingStatus = false;
    const loaded = await reloadWorkspace();
    if (boardCategoryOrderBusy === payload)
      status.textContent = loaded
        ? "업무 순서를 저장했습니다."
        : "새로고침하면 업무 순서를 확인할 수 있습니다.";
  } catch (error) {
    if (boardCategoryOrderBusy !== payload) return;
    if (error.status === 401 || error.status === 404) return recover(error);
    if (error.status < 500) boardCategoryOrderPending = undefined;
    changingStatus = false;
    if (error.status === 409) {
      await reloadWorkspace();
      if (boardCategoryOrderBusy === payload)
        status.textContent = "다른 기기에서 업무가 바뀌었습니다. 최신 순서를 확인하고 다시 옮겨 주세요.";
    } else status.textContent = "업무 순서를 저장하지 못했습니다.";
  } finally {
    if (boardCategoryOrderBusy === payload) {
      boardCategoryOrderBusy = undefined;
      boardCategoryOrderRetry.hidden = !boardCategoryOrderPending;
      const grip = content.querySelector(
        `[data-board-category-order="${payload.key}"] [data-board-category-grip]`,
      );
      (boardCategoryOrderPending ? boardCategoryOrderRetry : grip)?.focus();
    }
  }
}

boardCategoryOrderRetry?.addEventListener("click", () => {
  if (boardCategoryOrderPending && canLeaveRecord()) void saveBoardCategoryOrder(boardCategoryOrderPending);
});

addEntryButton?.addEventListener("click", () => beginEntry(selectedDate()));

function cellAddButton(category, date, text = "+") {
  const button = element("button", text, "quiet cell-add-entry");
  button.type = "button";
  button.setAttribute("aria-label", `${category.name} ${date} 기록 추가`);
  button.addEventListener("click", () => beginEntry(date, category.id, button));
  return button;
}

moveModeButton?.addEventListener("click", () => {
  const on = moveModeButton.getAttribute("aria-pressed") !== "true";
  moveModeButton.setAttribute("aria-pressed", String(on));
  journal.toggleAttribute("data-move-mode", on);
});

recordedOnlyButton?.addEventListener("click", () => {
  recordedOnly = !recordedOnly;
  try {
    if (recordedScope) {
      if (recordedOnly) localStorage.setItem(recordedScope, "1");
      else localStorage.removeItem(recordedScope);
    }
  } catch {
    // The current view still works when browser storage is unavailable.
  }
  render();
});

function updateRecordedOnly(groups, date) {
  if (!recordedOnlyButton) return;
  const scope = active.tagFilterScope && "wj-web-recorded-only:" + active.tagFilterScope;
  if (scope !== recordedScope) {
    recordedScope = scope;
    try {
      recordedOnly = Boolean(scope && localStorage.getItem(scope) === "1");
    } catch {
      recordedOnly = false;
    }
  }
  recordedOnlyButton.hidden =
    !recordedOnly &&
    !groups.some(({ state, dates }) => canShowEmpty(state) && !hasRecordedText(dates.get(date)));
  recordedOnlyButton.setAttribute("aria-pressed", String(recordedOnly));
}
function currentSpaceLook() {
  return records("app_meta")[0]?.value.look ?? active;
}

function renderSpaceHeader() {
  const look = currentSpaceLook();
  pick("journal-name").textContent = look.name;
  const mark = pick("journal-space-mark");
  mark.hidden = false;
  if (mark.dataset.workColor !== look.color || mark.dataset.icon !== look.icon) displaySpaceMark(mark, look);
}

function applyWorkspaceRow(row) {
  const key = row.table + ":" + row.key;
  if ((keys.get(key)?.rev ?? -1) > row.rev) return;
  keys = new Map(keys).set(key, row);
  renderSpaceHeader();
  render();
}

async function reloadWorkspace() {
  await loadJob;
  return load(true);
}
function selectedDate() {
  return dateInput?.value || dateFromAddress();
}
function days() {
  const date = selectedDate();
  const day = new Date(date + "T00:00:00Z").getUTCDay();
  const monday = shift(date, -((day + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => shift(monday, index));
}
function weekId() {
  const thursday = new Date(days()[3] + "T00:00:00Z");
  const year = thursday.getUTCFullYear();
  const week = Math.floor((thursday - Date.UTC(year, 0, 1)) / 604800000) + 1;
  return year + "-W" + String(week).padStart(2, "0");
}
function mondayOfWeek(weekId) {
  if (typeof weekId !== "string" || !/^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/.test(weekId)) return null;
  const january4 = new Date(weekId.slice(0, 4) + "-01-04T00:00:00Z");
  return shift(dateKey(january4), (Number(weekId.slice(6)) - 1) * 7 - ((january4.getUTCDay() + 6) % 7));
}
const yearMap = pick("year-map");
if (yearMap) {
  const opener = pick("year-map-open");
  const host = pick("year-map-body");
  function renderYear(year) {
    const weeks = calendar.weeksOfIsoYear(year);
    const selected = calendar.weekIdOf(selectedDate());
    const today = calendar.weekIdOf(localDate());
    const dates = new Map();
    for (const { value } of records("entry_item")) {
      if (!value.text?.trim()) continue;
      const id = calendar.weekIdOf(value.date);
      if (!id.startsWith(year + "-")) continue;
      if (!dates.has(id)) dates.set(id, new Set());
      dates.get(id).add(value.date);
    }
    const nav = element("div", "", "year-map-nav");
    const navigation = (label, direction) => {
      const button = element("button", direction < 0 ? "‹" : "›", "quiet");
      button.type = "button";
      button.setAttribute("aria-label", label);
      button.disabled = year + direction < 100 || year + direction > 9998;
      button.onclick = () => {
        renderYear(year + direction);
        host.querySelector(`[aria-label="${label}"]`)?.focus();
      };
      return button;
    };
    nav.append(
      navigation("이전 연도", -1),
      element("strong", year + "년 · " + weeks.length + "주"),
      navigation("다음 연도", 1),
    );
    host.replaceChildren(nav);
    const months = new Map();
    for (const { month, weekId } of weeks) {
      if (!months.has(month)) {
        const row = element("div", "", "year-map-month");
        row.append(element("span", month + "월"));
        months.set(month, row);
        host.append(row);
      }
      const count = dates.get(weekId)?.size ?? 0;
      const label = weekId + " · 기록한 날 " + count + "일";
      const button = element("button", weekId.slice(5), "quiet");
      button.type = "button";
      button.title = label;
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-pressed", String(weekId === selected));
      if (weekId === today) button.setAttribute("aria-current", "date");
      button.dataset.density = Math.min(4, count);
      button.onclick = () => {
        if (changeDate(calendar.weekStart(weekId))) yearMap.close();
      };
      months.get(month).append(button);
    }
  }
  opener.onclick = () => {
    if (!complete) return;
    renderYear(Number(calendar.weekIdOf(selectedDate()).slice(0, 4)));
    yearMap.showModal();
    host.querySelector('[aria-pressed="true"]')?.focus();
  };
  pick("year-map-close").onclick = () => yearMap.close();
  yearMap.onclose = () => opener.focus();
}
function itemSort(a, b) {
  return (
    a.value.date.localeCompare(b.value.date) ||
    String(a.value.category_id).localeCompare(String(b.value.category_id)) ||
    Number(a.value.seq) - Number(b.value.seq)
  );
}
function deadline(value) {
  if (!value.due_date) return null;
  const today = localDate();
  let state = "";
  if (value.flagged || !value.flag_done_at) {
    if (value.due_date < today) state = "late";
    else if (value.due_date === today) state = "today";
    else if (value.due_date <= shift(today, 2)) state = "soon";
  }
  const difference = Math.round((Date.parse(value.due_date) - Date.parse(today)) / 86400000);
  // 데스크탑 꼬리표와 같은 표기(src/shared/strings.ts dueDate): ⏳ 12/12(토) D-1 · ⏳ 오늘 마감 · ⏳ 12/9(수) · 2일 지남
  const day = shortDay(value.due_date);
  const labels = {
    late: `⏳ ${day} · ${-difference}일 지남`,
    today: "⏳ 오늘 마감",
    soon: `⏳ ${day} D-${difference}`,
  };
  const badge = element("small", labels[state] ?? `⏳ ${day}`, "due-chip");
  badge.title = `마감 ${value.due_date}`;
  if (state) badge.dataset.due = state;
  return badge;
}
function kanbanCard(item, category, destinations, canReorder, canMove) {
  const li = element("li", "", "kanban-card work-stripe");
  li.dataset.kanbanCard = item.key;
  li.dataset.workColor = category.color;
  const date = `${category.name} · ${shortDay(item.value.date)}`;
  destinationsByRecord.set(item.key, destinations);
  const body = element("div", "", "kanban-card-content");
  body.append(element("p", date, "record-meta"), recordControl(item));
  li.append(body);
  if (canReorder || canMove) {
    const handle = element("button", "⠿", "quiet kanban-handle");
    handle.type = "button";
    handle.dataset.kanbanHandle = item.key;
    handle.setAttribute("aria-label", "순서 이동 · " + String(item.value.text).slice(0, 45));
    handle.setAttribute(
      "aria-description",
      canMove
        ? "드래그로 다른 섹션에 옮길 수 있습니다. 위·아래 화살표는 같은 섹션에서 순서를 바꿉니다."
        : "위·아래 화살표 또는 드래그로 순서를 바꿉니다.",
    );
    handle.title = "카드 순서 이동";
    li.append(handle);
  }
  return li;
}

function workCategory(categories, id) {
  const category = categories.get(id);
  return {
    id,
    name: category?.name || "업무 미지정",
    color: category?.color ?? "",
    order: category?.sort_order ?? Infinity,
  };
}

function weekDayButton(date, index, mark) {
  const button = element("button", "", "week-day " + weekDayClass(date, index));
  button.type = "button";
  button.dataset.weekDate = date;
  button.setAttribute(
    "aria-label",
    `${shortDate(date)} ${weekdayLabels[index]}요일${date === localDate() ? " 오늘" : ""}${mark ? " · " + dayMarkUi.dayMarkDisplay(mark) : ""}`,
  );
  button.setAttribute("aria-pressed", String(date === selectedDate()));
  const time = element("time", shortDate(date));
  time.dateTime = date;
  button.append(element("span", weekdayLabels[index]), time);
  if (date === localDate()) button.append(element("small", "오늘", "week-today"));
  if (mark) {
    const badge = element("small", calendar.markShort(mark.kind, mark.label), "day-mark-label");
    badge.dataset.markKind = mark.kind;
    badge.title = dayMarkUi.dayMarkDisplay(mark);
    button.append(badge);
  }
  button.addEventListener("click", () => {
    if (changeDate(date)) content.querySelector(`[data-week-date="${date}"]`)?.focus();
  });
  return button;
}

function highlightedText(value, query) {
  const text = element("span", "", "week-entry-text");
  if (!query) {
    text.textContent = value;
    return text;
  }
  let end = 0;
  for (const match of value.matchAll(query)) {
    text.append(value.slice(end, match.index), element("mark", match[0]));
    end = match.index + match[0].length;
  }
  text.append(value.slice(end));
  return text;
}

function formatRecord(item, query, linkable = false) {
  const value = item.value;
  const line = element("span", "", "week-entry");
  const marker = value.flagged ? "★" : value.flag_done_at ? "✓" : Number(value.depth) > 0 ? "◦" : "•";
  const icon = element("span", marker, "week-entry-marker");
  icon.dataset.state = value.flagged ? "important" : value.flag_done_at ? "done" : "";
  icon.setAttribute("aria-hidden", "true");
  const text = element("span");
  if (value.start_time) text.append(element("small", value.start_time, "week-entry-time"));
  const body = String(value.text ?? "");
  for (const part of linkable ? splitLinks(body) : [{ text: body }]) {
    const segment = highlightedText(part.text, query);
    if (part.url) {
      const link = element("a");
      link.href = part.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.append(segment);
      text.append(link);
    } else text.append(segment);
  }
  const state = value.flagged ? "중요" : value.flag_done_at ? "완료" : "";
  if (state) text.append(element("span", state, "visually-hidden"));
  const due = deadline(value);
  if (due) text.append(due);
  line.append(icon, text);
  return line;
}

const editable = (item) => active?.schema === 20 && Boolean(item?.edit);

function recordControl(item, query, excerpt) {
  const entry = element("button", "", `week-entry-control${item.value.depth > 0 ? " sub-record" : ""}`);
  entry.type = "button";
  entry.dataset.recordKey = item.key;
  if (fromOriginalLink && selectedRecordKey === item.key) entry.classList.add("search-origin");
  entry.setAttribute("aria-pressed", String(item.key === selectedRecordKey));
  entry.addEventListener("click", () => viewRecord(item.key));
  if (view === "kanban") {
    let touch;
    entry.addEventListener(
      "touchstart",
      (event) => {
        touch = event.touches.length === 1 ? event.changedTouches[0] : undefined;
      },
      { passive: true },
    );
    entry.addEventListener("touchcancel", () => {
      touch = undefined;
    });
    entry.addEventListener(
      "touchend",
      (event) => {
        const end = event.changedTouches[0];
        const start = touch;
        touch = undefined;
        if (!event.cancelable || event.touches.length || !start || start.identifier !== end.identifier)
          return;
        if (
          Math.hypot(end.clientX - start.clientX, end.clientY - start.clientY) >= 8 ||
          !entry.contains(document.elementFromPoint(end.clientX, end.clientY))
        )
          return;
        // Resolve taps after a drag even when the browser suppresses its synthetic click.
        event.preventDefault();
        viewRecord(item.key);
      },
      { passive: false },
    );
  }
  entry.append(
    formatRecord(excerpt === undefined ? item : { ...item, value: { ...item.value, text: excerpt } }, query),
  );
  const cardCount = boardCardLinks.get(item.value.id)?.length;
  if (cardCount) entry.append(element("small", `지식 카드 ${cardCount}개`, "record-meta"));
  return entry;
}

function focusRecord(key) {
  (
    content.querySelector(`[data-record-key="${key}"]`) ??
    queryInput ??
    cabinetQuery ??
    pick("journal-title")
  )?.focus();
}

function appendWorkStatus(label, state) {
  if (state === "ended" || state === "records-only")
    label.append(element("small", state === "ended" ? "종료" : "기간 밖 기록", "week-work-status"));
}

function appendWorkTags(label, names) {
  if (!names?.length) return;
  const tags = element("div", "", "week-work-tags");
  const chips = names.map((name) => element("span", name, "week-work-tag"));
  tags.append(...chips);
  if (chips.length > 2) {
    const extra = chips.slice(2);
    const toggle = element("button", `+${extra.length}`, "quiet week-work-tag-toggle");
    toggle.type = "button";
    const show = (expanded) => {
      for (const chip of extra) chip.hidden = !expanded;
      toggle.textContent = expanded ? "접기" : `+${extra.length}`;
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.setAttribute("aria-label", expanded ? "업무 태그 접기" : `업무 태그 ${extra.length}개 더 보기`);
    };
    show(false);
    toggle.addEventListener("click", () => show(toggle.getAttribute("aria-expanded") === "false"));
    tags.append(toggle);
  }
  label.append(tags);
}

function canShowEmpty(state) {
  return state === "active" || state === "ended";
}

function hasRecordedText(items = []) {
  return items.some(({ value }) => typeof value.text === "string" && value.text.trim());
}

function boardRecord(item) {
  const open = recordControl(item);
  if (!editable(item)) return open;
  const row = element("div", "", "board-record");
  const edit = element("button", "", "board-edit");
  edit.type = "button";
  edit.title = "이 자리에서 편집 (F2)";
  edit.setAttribute("aria-label", "이 자리에서 편집");
  edit.insertAdjacentHTML("afterbegin", iconLabel("edit", "편집"));
  const begin = () => {
    if (!draft && !loading && !changingStatus)
      openEditor(
        item,
        workCategory(new Map(records("category").map((r) => [r.value.id, r.value])), item.value.category_id)
          .name,
        row,
      );
  };
  edit.addEventListener("click", begin);
  const inPanel = (action) => () => {
    if (loading || draft || changingStatus) return;
    viewRecord(item.key);
    if (selectedRecordKey === item.key) action?.();
  };
  const structure = (action) => inPanel(() => entryStructure.open(item.key, action));
  const transfer = (mode) => inPanel(() => entryTransfer.open(item.key, mode));
  const organize = entryStructure && active.canOrganizeEntries && syncHead !== undefined;
  const canTransfer = entryTransfer && active.canTransferEntries && syncHead !== undefined;
  const menu = boardMenu.trigger(
    "기록 작업",
    () => {
      const state = item.value.flag_done_at && !item.value.flagged ? "reopen" : "complete";
      return [
        ["이 자리에서 편집", begin],
        ["기록 상세", inPanel()],
        [state === "complete" ? "완료" : "완료 취소", inPanel(() => saveRecordState(item, state))],
        ...(organize
          ? [
              ["기록 정리", structure()],
              ["기록 삭제", structure("delete")],
            ]
          : []),
        ...(canTransfer
          ? [
              ["다른 날짜로 옮기기", transfer("move")],
              ["날짜 지정 복제", transfer("copy")],
            ]
          : []),
      ];
    },
    open,
  );
  open.addEventListener("keydown", (e) => {
    if (e.key === "F2") {
      e.preventDefault();
      begin();
    } else if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const key = e.key.toLowerCase();
      const action = {
        arrowup: "up",
        arrowdown: "down",
        arrowright: "indent",
        arrowleft: "outdent",
        delete: "delete",
      }[key];
      if (organize && action) {
        e.preventDefault();
        structure(action)();
      } else if (canTransfer && key === "d") {
        e.preventDefault();
        transfer("move")();
      } else if (key === "u" || key === "o") {
        e.preventDefault();
        begin();
        if (draft) (key === "u" ? dueDateInput : startTimeInput).focus();
      }
    }
  });
  row.append(open, edit, menu);
  return row;
}
function appendBoardRecords(cell, items, date, categoryKey) {
  if (!boardDrag || !active.canUseBoardTools || !active.canOrganizeEntries) {
    for (const item of items) cell.append(boardRecord(item));
    return;
  }
  if (categoryKey) {
    cell.dataset.boardCategory = categoryKey;
    cell.dataset.boardDate = date;
  }
  for (const item of items) {
    const row = element("div", "", "board-entry-row");
    row.dataset.boardRow = item.key;
    row.append(boardRecord(item));
    if (editable(item)) {
      const grip = element("button", "⠿", "quiet board-entry-grip");
      grip.type = "button";
      grip.dataset.boardGrip = "";
      grip.setAttribute(
        "aria-label",
        `${
          String(item.value.text ?? "")
            .trim()
            .slice(0, 60) || "기록"
        } 이동 손잡이`,
      );
      grip.setAttribute("aria-description", "끌어서 옮기거나 눌러 기록을 엽니다.");
      grip.addEventListener("click", () => viewRecord(item.key));
      row.append(grip);
    }
    cell.append(row);
  }
}

let weekGridScroll = 0;
function renderWeekGrid(week, groups, memos, writable, marks, tagsByWork, host = content) {
  const table = element("table", "", "week-grid");
  table.setAttribute("aria-label", "업무와 요일별 주간 기록");
  const head = table.createTHead().insertRow();
  const corner = element("th", "업무");
  corner.scope = "col";
  head.append(corner);
  const recordedDays = new Set();
  for (const { dates } of groups) for (const [date, items] of dates) if (items.length) recordedDays.add(date);
  for (const date of week) if (memos.get(date)) recordedDays.add(date);
  for (const [index, date] of week.entries()) {
    const cell = element("th");
    cell.scope = "col";
    cell.className = weekDayClass(date, index);
    // U3: 기록 없는 주말(오늘·고른 날 제외) 열은 좁게
    if (cell.className === "week-is-weekend" && !recordedDays.has(date)) cell.dataset.weekNarrow = "";
    if (host === content) {
      const selectDay = weekDayButton(date, index, marks.get(date));
      cell.append(selectDay, dayMenu(date, selectDay));
    } else cell.append(boardLink("day", date, weekdayLabels[index] + " " + shortDate(date)));
    head.append(cell);
  }
  if (host === content)
    table.addEventListener("keydown", (event) => {
      const steps = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
      if (!Object.hasOwn(steps, event.key) || !event.target.matches(".week-entry-control, .cell-add-entry"))
        return;
      const current = event.target.closest("td");
      const [dy, dx] = steps[event.key];
      const next = table.rows[current.parentElement.rowIndex + dy]?.cells[
        current.cellIndex + dx
      ]?.querySelector(".week-entry-control, .cell-add-entry, .week-day");
      if (next) {
        event.preventDefault();
        next.focus();
      }
    });
  const body = table.createTBody();
  const orderKeys = host === content ? boardCategoryKeys() : null;
  for (const { category, dates, state } of groups) {
    const row = body.insertRow();
    const label = element("th", "", "week-category work-stripe");
    label.scope = "row";
    label.setAttribute(
      "aria-label",
      [category.name, state === "ended" ? "종료" : state === "records-only" ? "기간 밖 기록" : ""]
        .filter(Boolean)
        .join(" "),
    );
    label.dataset.workColor = category.color;
    const name = element("span", category.name, "week-category-label");
    label.append(name);
    if (orderKeys)
      label.append(
        boardCategoryGrip(row, category, orderKeys.get(category.id)),
        workMenu(category, selectedDate(), writable, name),
      );
    appendWorkStatus(label, state);
    appendWorkTags(label, tagsByWork.get(category.id));
    row.append(label);
    for (const [index, date] of week.entries()) {
      const cell = row.insertCell();
      cell.className = weekDayClass(date, index);
      if (host === content) appendBoardRecords(cell, dates.get(date) ?? [], date, writable.get(category.id));
      else
        for (const entry of dates.get(date) ?? [])
          cell.append(boardLink("week", date, entry.value.text, entry.key, entry.value.depth));
      if (writable.has(category.id)) cell.append(cellAddButton(category, date));
    }
  }
  if (week.some((date) => memos.get(date))) {
    const row = body.insertRow();
    const label = element("th", "데일리 메모", "week-category");
    label.scope = "row";
    row.append(label);
    for (const [index, date] of week.entries()) {
      const cell = row.insertCell();
      cell.className = weekDayClass(date, index);
      if (memos.get(date)) cell.append(element("p", memos.get(date), "summary-text"));
    }
  }
  const scroll = element("div", "", "board-grid-scroll");
  scroll.append(table);
  host.append(scroll);
  if (host === content) {
    installBoardCategoryOrder(body);
    columnLayout?.enableBoardColumnWidths(table, active.tagFilterScope ?? id, ["업무", ...weekdayLabels]);
    scroll.scrollLeft = weekGridScroll;
    scroll.addEventListener(
      "scroll",
      () => {
        weekGridScroll = scroll.scrollLeft;
      },
      { passive: true },
    );
  }
  if (host !== content) return;
  if (!groups.length && (tagFilter?.active || !body.rows.length))
    content.append(
      element(
        "p",
        tagFilter?.active ? "선택한 태그에 해당하는 업무가 없습니다." : "이번 주에 표시할 기록이 없습니다.",
        "week-empty",
      ),
      ...emptyActions(),
    );
}

// U4: 빈 보드에는 다음 행동 — 업무가 없으면 [첫 업무 만들기], 있으면 [기록 추가]
function boardLink(mode, date, label, key, depth) {
  const link = element("a", label, depth ? "context-entry sub-record" : "context-entry");
  const params = new URLSearchParams({ date });
  if (key) params.set("record", key);
  link.href = `/app/${id}/${mode}?${params}`;
  return link;
}
function renderBoardContext(categories) {
  if (!contextHost) return;
  if (!matchMedia("(min-width:1100px)").matches) {
    contextHost.replaceChildren();
    return;
  }
  const week = days(),
    date = selectedDate();
  const rows = records("entry_item")
    .filter((row) => row.value.date >= week[0] && row.value.date <= week[6])
    .sort(itemSort);
  const groups = groupByWork(rows, categories, week[0], week[6]);
  const top = element("header", "", "context-heading");
  top.append(
    boardLink(boardMode, date, boardMode === "day" ? "데일리 보드" : "주간 보드"),
    element("span", week[0] + " – " + week[6]),
  );
  contextHost.replaceChildren(top);
  if (boardMode === "week") {
    const memos = new Map(records("day_memo").map(({ value }) => [value.date, value.text]));
    renderWeekGrid(week, groups, memos, new Map(), new Map(), new Map(), contextHost);
  } else {
    for (const { category, dates } of groups) {
      const box = element("section", "", "week-work-group work-stripe");
      box.dataset.workColor = category.color;
      box.append(element("h2", category.name));
      for (const row of dates.get(date) ?? [])
        box.append(boardLink("day", date, row.value.text, row.key, row.value.depth));
      contextHost.append(box);
    }
  }
}
let memoOperation;
let memoTextDialog;
const memoUndo = new Map();
function memoRelations(doc, send) {
  const boxes = doc?.boxes.filter((box) => box.id) ?? [];
  if (boxes.length < 2) return null;
  const names = new Map(
    boxes.map((box) => [
      box.id,
      box.title || box.body?.split("\n")[0]?.slice(0, 60) || box.caption || "메모 객체",
    ]),
  );
  const edges = new Map((doc.edges ?? []).filter((edge) => edge.id).map((edge) => [edge.id, edge]));
  const button = element("button", "관계선 관리", "quiet journal-tool-link");
  button.type = "button";
  button.onclick = () => {
    if (memoOperation || memoTextDialog?.open) return;
    const modal = (memoTextDialog = element("dialog", "", "record-dialog memo-text-dialog"));
    modal.setAttribute("aria-label", "메모 관계선 관리");
    const form = element("form", "", "record-editor");
    form.append(element("h2", "관계선 관리"));
    const picker = (label, values) => {
      const field = element("label", label);
      const select = element("select");
      select.setAttribute("aria-label", label);
      for (const [value, name] of values) select.add(new window.Option(name, value));
      field.append(select);
      form.append(field);
      return select;
    };
    const current = picker("관계선", [
      ["", "새 관계선"],
      ...[...edges].map(([id, edge]) => [
        id,
        (names.get(edge.from) ?? "메모") + " — " + (names.get(edge.to) ?? "메모"),
      ]),
    ]);
    const from = picker("시작 객체", names);
    const to = picker("연결할 객체", names);
    const dir = picker("방향", [
      ["one", "한 방향"],
      ["both", "양방향"],
      ["none", "화살표 없음"],
    ]);
    const style = picker("선 모양", [
      ["solid", "실선"],
      ["dash", "점선"],
    ]);
    const field = element("label", "이름표");
    const label = element("input");
    label.maxLength = 20;
    field.append(label);
    const actions = element("div", "", "actions");
    const save = element("button", "저장", "primary");
    save.type = "submit";
    const remove = element("button", "관계선 삭제", "quiet");
    const dismiss = element("button", "닫기", "quiet");
    remove.type = dismiss.type = "button";
    const feedback = element("p", "", "status");
    feedback.setAttribute("role", "status");
    actions.append(save, remove, dismiss);
    form.append(field, actions, feedback);
    const renderFields = () => {
      const edge = edges.get(current.value);
      from.value = edge?.from ?? boxes[0].id;
      to.value = edge?.to ?? boxes[1].id;
      dir.value = edge?.dir ?? "one";
      style.value = edge?.dash ? "dash" : "solid";
      label.value = edge?.label ?? "";
      remove.hidden = !edge;
      feedback.textContent = "";
    };
    current.onchange = renderFields;
    const apply = async (payload) => {
      if (memoOperation) return;
      for (const control of form.elements) control.disabled = true;
      feedback.textContent = "저장하는 중입니다.";
      await send(payload);
      for (const control of form.elements) control.disabled = false;
    };
    form.onsubmit = (event) => {
      event.preventDefault();
      if (from.value === to.value) {
        feedback.textContent = "서로 다른 객체를 선택해 주세요.";
        return;
      }
      void apply({
        action: current.value ? "edit-edge" : "create-edge",
        object: current.value || undefined,
        relation: {
          from: from.value,
          to: to.value,
          dir: dir.value,
          label: label.value,
          dash: style.value === "dash",
        },
      });
    };
    remove.onclick = () => {
      if (current.value && confirm("선택한 관계선을 삭제할까요?"))
        void apply({ action: "delete-edge", object: current.value });
    };
    dismiss.onclick = () => {
      if (!memoOperation) modal.close();
    };
    modal.oncancel = (event) => {
      if (memoOperation) event.preventDefault();
    };
    modal.onclose = () => {
      modal.remove();
      if (memoTextDialog === modal) memoTextDialog = null;
      if (button.isConnected) button.focus();
    };
    renderFields();
    modal.append(form);
    journal.append(modal);
    modal.showModal();
  };
  return button;
}
function memoEditing(row, week) {
  if (active.schema !== 20 || (row ? !row.boardEdit || !row.value.boxes : !week)) return null;
  const board = row?.boardEdit ?? null;
  const boardId = row?.key ?? week;
  const send = async (
    payload,
    onError,
    opId = crypto.randomUUID(),
    save = (attempt) => request("/memo-board", attempt),
  ) => {
    if (memoOperation) return;
    const attempt = (memoOperation = { ...payload, board, week, opId });
    try {
      const receipt = await save(attempt);
      if (memoOperation !== attempt) return;
      if (receipt?.undo && attempt.action === "delete-objects")
        memoUndo.set(boardId, { undo: receipt.undo, opId: crypto.randomUUID() });
      if (attempt.action === "restore-objects") memoUndo.delete(boardId);
      memoTextDialog?.close();
      const refreshed = await reloadWorkspace();
      if (memoOperation === attempt)
        status.textContent = refreshed
          ? "메모보드를 저장했습니다."
          : "저장했습니다. 새로고침하면 변경 내용을 확인할 수 있습니다.";
      return { refreshed };
    } catch (error) {
      if (memoOperation !== attempt) return;
      if (error.status === 401 || error.status === 404) return recover(error);
      onError?.(error);
      const imageError = {
        MEMO_IMAGE_LIMIT: "온라인 공간의 이미지 용량이나 개수 한도를 확인해 주세요.",
        MEMO_IMAGE_FORMAT: "이미지 파일 형식을 확인해 주세요.",
        MEMO_IMAGE_NOT_READY: "이미지 전송 상태를 확인하지 못했습니다. 파일을 다시 선택해 주세요.",
        MEMO_IMAGE_UNAVAILABLE: "이미지 저장에 연결하지 못했습니다. 다시 시도해 주세요.",
        MEMO_IMAGE_UPLOAD: "이미지를 전송하지 못했습니다. 다시 시도해 주세요.",
      }[error.message];
      const message =
        imageError ??
        (error.message === "MEMO_BOARD_CONFLICT"
          ? memoTextDialog?.open
            ? "다른 기기에서 메모보드를 변경했습니다. 초안을 복사한 뒤 새로고침해 주세요."
            : "다른 기기에서 메모보드를 변경했습니다. 새로고침한 뒤 다시 시도해 주세요."
          : error.message === "MEMO_EDGE_EXISTS"
            ? "두 객체 사이에 이미 관계선이 있습니다."
            : "메모보드를 저장하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.");
      status.textContent = message;
      const noteStatus = memoTextDialog?.querySelector("[role=status]");
      if (noteStatus) noteStatus.textContent = message;
    } finally {
      if (memoOperation === attempt) memoOperation = null;
    }
  };
  const imageUpload = active.canAddMemoImages
    ? memoImageUpload({
        request,
        submit: (position, opId, save, onError) => send(position, onError, opId, save),
        busy: () => memoOperation || memoTextDialog?.open || loading,
        status,
      })
    : null;
  const open = (action, box, focus) => {
    if (memoOperation || memoTextDialog?.open) return;
    const modal = element("dialog", "", "record-dialog memo-text-dialog");
    memoTextDialog = modal;
    modal.setAttribute("aria-label", action === "edit" ? "글 상자 편집" : "글 상자 추가");
    const form = element("form", "", "record-editor");
    const title = element("h2", modal.getAttribute("aria-label"));
    const text = element("textarea");
    text.setAttribute("aria-label", "메모 본문");
    text.rows = 8;
    text.maxLength = 15000;
    text.required = true;
    if (box) text.value = box.editableText;
    else if (!board && week) {
      const span = days();
      text.value = records("day_memo")
        .map(({ value }) => value)
        .filter(({ date, text }) => date >= span[0] && date <= span[6] && text?.trim())
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(({ date, text }) => date + "\n" + text)
        .join("\n\n");
    }
    const feedback = element("p", "", "status");
    feedback.setAttribute("role", "status");
    const actions = element("div", "", "actions");
    const save = element("button", "저장", "primary");
    save.type = "submit";
    const close = element("button", "닫기", "quiet");
    close.type = "button";
    const dismiss = () => {
      if (!memoOperation && (text.value === text.defaultValue || confirm("입력한 메모를 닫을까요?")))
        modal.close();
    };
    text.defaultValue = text.value;
    close.onclick = dismiss;
    modal.oncancel = (event) => {
      event.preventDefault();
      dismiss();
    };
    modal.onclose = () => {
      modal.remove();
      if (memoTextDialog === modal) memoTextDialog = null;
      if (focus.isConnected) focus.focus();
    };
    actions.append(save, close);
    form.append(title, text, actions, feedback);
    modal.append(form);
    journal.append(modal);
    modal.showModal();
    text.focus();
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (!text.value.trim() || memoOperation) return;
      save.disabled = text.readOnly = true;
      feedback.textContent = "저장하는 중입니다.";
      await send({ action, ...(box ? { object: box.id } : {}), text: text.value });
      save.disabled = text.readOnly = false;
    };
  };
  const add = iconize(element("button", "글 상자 추가", "quiet journal-tool-link"), "textbox");
  add.type = "button";
  add.onclick = () => open("add", undefined, add);
  async function openRich(box, opener) {
    if (memoOperation || memoTextDialog?.open) return;
    const modal = (memoTextDialog = element("dialog", "", "record-dialog memo-text-dialog"));
    const title = box ? "메모 서식 편집" : "서식 메모 작성";
    modal.setAttribute("aria-label", title);
    const form = element("form", "", "record-editor");
    const toolbar = element("div", "", "memo-format-tools actions");
    toolbar.setAttribute("role", "group");
    toolbar.setAttribute("aria-label", "메모 서식");
    const body = element("div", "", "memo-format-body");
    const feedback = element("p", "편집기를 불러오는 중입니다.", "status");
    feedback.setAttribute("role", "status");
    const buttons = element("div", "", "actions");
    const save = element("button", "저장", "primary");
    const cancel = element("button", "닫기", "quiet");
    save.type = "submit";
    save.disabled = true;
    cancel.type = "button";
    buttons.append(save, cancel);
    form.append(element("h2", title), toolbar, body, buttons, feedback);
    modal.append(form);
    journal.append(modal);
    modal.showModal();
    let editor, original;
    const changed = () => editor && JSON.stringify(editor.getJSON()) !== original;
    const dismiss = () => {
      if (!memoOperation && (!changed() || confirm("입력한 메모를 닫을까요?"))) modal.close();
    };
    cancel.onclick = dismiss;
    modal.oncancel = (event) => {
      event.preventDefault();
      dismiss();
    };
    modal.onclose = () => {
      editor?.destroy();
      modal.remove();
      if (memoTextDialog === modal) memoTextDialog = null;
      if (opener.isConnected) opener.focus();
    };
    try {
      const { mountMemoDocument } = await import("/assets/memo-document.js");
      if (!modal.open) return;
      editor = mountMemoDocument(
        body,
        box?.richContent ?? {
          type: "doc",
          content: (box?.editableText ?? "")
            .split("\n")
            .map((text) => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) })),
        },
      );
      original = JSON.stringify(editor.getJSON());
      feedback.textContent = "";
      save.disabled = false;
      editor.commands.focus("start");
    } catch {
      feedback.textContent = "메모 편집기를 불러오지 못했습니다.";
      return;
    }
    const marks = [];
    const command = (label, run, mark) => {
      const button = element("button", label, "quiet");
      button.type = "button";
      button.onpointerdown = (event) => {
        if (event.pointerType === "mouse") event.preventDefault();
      };
      button.onclick = () => run(editor.chain().focus());
      if (mark) marks.push([button, mark]);
      toolbar.append(button);
    };
    for (const [label, mark] of [
      ["굵게", "bold"],
      ["기울임", "italic"],
      ["밑줄", "underline"],
      ["취소선", "strike"],
      ["형광펜", "highlight"],
    ])
      command(label, (chain) => chain.toggleMark(mark).run(), mark);
    command("제목", (chain) => chain.toggleHeading({ level: 2 }).run(), "heading");
    command("글머리표", (chain) => chain.toggleBulletList().run(), "bulletList");
    command("번호 목록", (chain) => chain.toggleOrderedList().run(), "orderedList");
    command("체크 목록", (chain) => chain.toggleTaskList().run(), "taskList");
    command("구분선", (chain) => chain.setHorizontalRule().run());
    const selectMark = (label, mark, field, values) => {
      const input = element("select");
      input.setAttribute("aria-label", label);
      input.add(new window.Option(label, ""));
      for (const [value, text] of values) input.add(new window.Option(text, value));
      input.onchange = () => {
        editor
          .chain()
          .focus()
          .setMark(mark, { [field]: input.value })
          .run();
        input.value = "";
      };
      toolbar.append(input);
    };
    selectMark("글자 크기", "fontSize", "size", [
      ["s", "작게"],
      ["m", "보통"],
      ["l", "크게"],
      ["xl", "아주 크게"],
    ]);
    selectMark("글자 색", "textColor", "color", [
      ["gray", "회색"],
      ["orange", "주황"],
      ["blue", "파랑"],
      ["green", "초록"],
      ["red", "빨강"],
    ]);
    const link = element("input");
    link.setAttribute("aria-label", "메모 링크 주소");
    link.placeholder = "https://";
    toolbar.append(link);
    command("링크 적용", (chain) => {
      const raw = link.value.trim();
      if (!raw) return chain.extendMarkRange("link").unsetLink().run();
      try {
        const url = new URL(raw);
        if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw new Error();
        chain.setLink({ href: url.href }).run();
        link.value = "";
      } catch {
        feedback.textContent = "웹 링크 주소를 확인해 주세요.";
      }
    });
    const syncMarks = () => {
      for (const [button, mark] of marks) button.setAttribute("aria-pressed", String(editor.isActive(mark)));
    };
    editor.on("transaction", syncMarks);
    syncMarks();
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (memoOperation || !editor?.getText().trim()) {
        feedback.textContent = "메모 본문을 입력해 주세요.";
        return;
      }
      for (const input of form.elements) input.disabled = true;
      editor.setEditable(false);
      feedback.textContent = "저장하는 중입니다.";
      await send({ action: box ? "edit-rich" : "add-rich", object: box?.id, content: editor.getJSON() });
      if (!modal.open) return;
      editor.setEditable(true);
      for (const input of form.elements) input.disabled = false;
    };
  }
  const addRich = iconize(element("button", "서식 메모 작성", "quiet journal-tool-link"), "rich");
  addRich.type = "button";
  addRich.onclick = () => void openRich(undefined, addRich);
  function objectForm(box, focus, kind) {
    if (memoOperation || memoTextDialog?.open) return;
    const modal = (memoTextDialog = element("dialog", "", "record-dialog memo-text-dialog"));
    const caption = kind === "caption";
    const heading = caption ? "이미지 설명 편집" : box ? "링크 카드 편집" : "링크 카드 추가";
    modal.setAttribute("aria-label", heading);
    const form = element("form", "", "record-editor");
    form.append(element("h2", heading));
    const fields = caption
      ? [["이미지 설명", box.caption, "text", 200]]
      : [
          ["링크 주소", box?.url, "url", 2048],
          ["제목", box?.title, "text", 200],
          ["설명", box?.body, "text", 200],
        ];
    const inputs = fields.map(([name, defaultValue, type, maxLength]) => {
      const label = element("label", name);
      const input = element("input");
      input.type = type;
      input.maxLength = maxLength;
      input.defaultValue = defaultValue ?? "";
      input.required = type === "url";
      label.append(input);
      form.append(label);
      return input;
    });
    const feedback = element("p", "", "status");
    feedback.setAttribute("role", "status");
    const actions = element("div", "", "actions");
    const save = element("button", "저장", "primary");
    const dismiss = element("button", "닫기", "quiet");
    save.type = "submit";
    dismiss.type = "button";
    const close = () => {
      if (
        !memoOperation &&
        (!inputs.some((input) => input.value !== input.defaultValue) || confirm("입력한 내용을 닫을까요?"))
      )
        modal.close();
    };
    dismiss.onclick = close;
    modal.oncancel = (event) => {
      event.preventDefault();
      close();
    };
    modal.onclose = () => {
      modal.remove();
      if (memoTextDialog === modal) memoTextDialog = null;
      if (focus.isConnected) focus.focus();
    };
    actions.append(save, dismiss);
    form.append(actions, feedback);
    form.onsubmit = async (event) => {
      event.preventDefault();
      const [value, title, note] = inputs.map((input) => input.value.trim());
      if (!caption) {
        try {
          const url = new URL(value);
          if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error();
        } catch {
          feedback.textContent = "웹 링크 주소를 확인해 주세요.";
          inputs[0].focus();
          return;
        }
      }
      for (const control of form.elements) control.disabled = true;
      feedback.textContent = "저장하는 중입니다.";
      await send(
        caption
          ? { action: kind, object: box.id, text: value }
          : {
              action: box ? "edit-link" : "add-link",
              object: box?.id,
              card: { url: value, title, note },
            },
      );
      for (const control of form.elements) control.disabled = false;
    };
    modal.append(form);
    journal.append(modal);
    modal.showModal();
    inputs[0].focus();
  }
  const addLink = iconize(element("button", "링크 카드 추가", "quiet journal-tool-link"), "link");
  addLink.type = "button";
  addLink.onclick = () => objectForm(undefined, addLink, "link");
  const selectMode = element("button", "여러 객체 선택", "quiet memo-multi-mode");
  selectMode.type = "button";
  selectMode.setAttribute("aria-pressed", "false");
  const selectedBoxes = new Set();
  const selectableBoxes = new Map();
  const removeSelected = element("button", "선택한 객체 삭제", "quiet memo-remove-selected memo-multi-mode");
  removeSelected.type = "button";
  removeSelected.hidden = true;
  let pendingRemoval;
  const undoRemoval = element("button", "객체 삭제 취소", "quiet journal-tool-link");
  undoRemoval.type = "button";
  undoRemoval.onclick = async () => {
    const pending = memoUndo.get(boardId);
    if (!pending || memoOperation) return;
    undoRemoval.disabled = true;
    try {
      const result = await send(
        { action: "restore-objects", undo: pending.undo },
        (error) => {
          if (error.status === 409) {
            memoUndo.delete(boardId);
            undoRemoval.remove();
          }
        },
        pending.opId,
      );
      if (result?.refreshed) status.textContent = "삭제한 객체와 연결을 복원했습니다.";
    } finally {
      undoRemoval.disabled = false;
    }
  };
  async function deleteObjects(objects) {
    if (memoOperation || memoTextDialog?.open || !objects.length) return;
    const sameAttempt = pendingRemoval && JSON.stringify(objects) === JSON.stringify(pendingRemoval.objects);
    if (!sameAttempt) {
      if (!confirm(`메모 객체 ${objects.length}개와 해당 객체의 연결을 삭제할까요?`)) return;
      pendingRemoval = { objects, opId: crypto.randomUUID() };
    }
    const { opId } = pendingRemoval;
    const result = await send(
      { action: "delete-objects", objects },
      (error) => {
        if (error.status < 500) pendingRemoval = undefined;
      },
      opId,
    );
    if (result) pendingRemoval = undefined;
  }
  removeSelected.onclick = () => void deleteObjects([...selectedBoxes]);
  let selecting = false;
  function refreshSelection() {
    selectMode.setAttribute("aria-pressed", String(selecting));
    selectMode.textContent = selectedBoxes.size ? `${selectedBoxes.size}개 선택 · 해제` : "여러 객체 선택";
    removeSelected.hidden = !selecting || !selectedBoxes.size;
    for (const [key, { button, card }] of selectableBoxes) {
      const selected = selectedBoxes.has(key);
      button.hidden = !selecting;
      button.setAttribute("aria-pressed", String(selected));
      card.toggleAttribute("data-memo-selected", selected);
    }
  }
  selectMode.onclick = () => {
    selecting = !selecting;
    selectedBoxes.clear();
    refreshSelection();
  };
  const importControl = element("span", "", "memo-import-control");
  const chooseMarkdown = iconize(element("button", "Markdown 가져오기", "quiet journal-tool-link"), "import");
  chooseMarkdown.type = "button";
  const markdownInput = element("input");
  markdownInput.type = "file";
  markdownInput.accept = ".md,.markdown";
  markdownInput.multiple = true;
  markdownInput.hidden = true;
  const retryMarkdown = element("button", "Markdown 가져오기 재시도", "quiet journal-tool-link");
  retryMarkdown.type = "button";
  retryMarkdown.hidden = true;
  let pendingMarkdown;
  chooseMarkdown.onclick = () => markdownInput.click();
  markdownInput.onchange = () => {
    const files = Array.from(markdownInput.files);
    markdownInput.value = "";
    if (files.length) void importMarkdown(files);
  };
  retryMarkdown.onclick = () => {
    if (pendingMarkdown && !memoOperation && !memoTextDialog?.open) void saveMarkdown(pendingMarkdown);
  };
  importControl.append(chooseMarkdown, markdownInput, retryMarkdown);

  async function saveMarkdown(attempt) {
    pendingMarkdown = attempt;
    retryMarkdown.hidden = true;
    chooseMarkdown.disabled = true;
    try {
      const result = await send(
        attempt.payload,
        (error) => {
          if (error.status < 500) pendingMarkdown = undefined;
        },
        attempt.opId,
      );
      if (result) {
        pendingMarkdown = undefined;
        if (result.refreshed)
          status.textContent = `Markdown 메모 ${attempt.payload.documents.length}개를 가져왔습니다.${attempt.excluded ? " 첨부 데이터는 제외했습니다." : ""}`;
      }
    } finally {
      chooseMarkdown.disabled = Boolean(pendingMarkdown);
      retryMarkdown.hidden = !pendingMarkdown;
      if (pendingMarkdown) retryMarkdown.focus();
    }
  }

  async function importMarkdown(files, position) {
    if (memoOperation || memoTextDialog?.open || chooseMarkdown.disabled) return;
    chooseMarkdown.disabled = true;
    try {
      const { isMarkdownFile, markdownToNote, MARKDOWN_MAX_FILES } = await import("/assets/memo-markdown.js");
      if (!importControl.isConnected) return;
      if (
        files.length > MARKDOWN_MAX_FILES ||
        files.reduce((bytes, file) => bytes + file.size, 0) > 120000 ||
        files.some((file) => !isMarkdownFile(file.name))
      ) {
        status.textContent = "합계 120KB 이하의 Markdown 파일을 최대 10개 선택해 주세요.";
        return;
      }
      const decoder = new TextDecoder("utf-8", { fatal: true });
      const documents = [];
      let excluded = false;
      for (const file of files) {
        const source = decoder.decode(await file.arrayBuffer());
        if (source.includes("\0")) throw new Error("MARKDOWN_INVALID_ENCODING");
        const parsed = markdownToNote(source);
        if (!parsed.text.trim() || parsed.text.length > 15000) {
          status.textContent = "각 파일의 본문은 1~15,000자여야 합니다.";
          return;
        }
        documents.push({ id: crypto.randomUUID(), content: parsed.content });
        excluded ||= parsed.excluded;
      }
      const payload = { action: "add-markdown", documents, ...position };
      if (new TextEncoder().encode(JSON.stringify(payload)).byteLength > 160000) {
        status.textContent = "메모 데이터가 너무 큽니다. 파일을 나누어 가져와 주세요.";
        return;
      }
      if (!importControl.isConnected || memoTextDialog?.open || memoOperation) return;
      await saveMarkdown({ payload, excluded, opId: crypto.randomUUID() });
    } catch {
      if (importControl.isConnected) status.textContent = "UTF-8로 저장된 Markdown 파일을 확인해 주세요.";
    } finally {
      chooseMarkdown.disabled = Boolean(pendingMarkdown);
    }
  }
  return {
    tools: [
      add,
      addRich,
      addLink,
      imageUpload?.controls,
      importControl,
      row?.value.boxes.filter((box) => box.position && box.id).length > 1 ? selectMode : null,
      board && active.canDeleteMemoObjects ? removeSelected : null,
      memoUndo.has(boardId) ? undoRemoval : null,
      memoRelations(row?.value, send),
    ].filter(Boolean),
    select(box, card) {
      if (!box.position || !box.id) return null;
      const button = element("button", "선택", "quiet memo-multi-opt");
      button.type = "button";
      button.hidden = true;
      button.setAttribute(
        "aria-label",
        (box.title || box.caption || box.body?.split("\n")[0]?.slice(0, 60) || "메모 객체") + " 선택",
      );
      button.setAttribute("aria-pressed", "false");
      const toggle = () => {
        if (selectedBoxes.has(box.id)) selectedBoxes.delete(box.id);
        else if (selectedBoxes.size < 100) selectedBoxes.add(box.id);
        refreshSelection();
      };
      button.onclick = toggle;
      card.addEventListener(
        "click",
        (event) => {
          if (!event.shiftKey || !matchMedia("(min-width: 768px)").matches || selectableBoxes.size < 2)
            return;
          event.preventDefault();
          event.stopPropagation();
          selecting = true;
          toggle();
        },
        true,
      );
      selectableBoxes.set(box.id, { card, button, position: box.position });
      return button;
    },
    bindImport(host) {
      imageUpload?.bindPaste(host);
      host.ondragover = (event) => {
        if (!event.dataTransfer?.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      };
      host.ondrop = (event) => {
        if (!event.dataTransfer?.files.length) return;
        event.preventDefault();
        const { left, top } = host.getBoundingClientRect();
        const coordinate = (value) => Math.min(16000, Math.max(0, Math.round(value)));
        const position =
          host.classList.contains("memo-spatial") && matchMedia("(min-width: 768px)").matches
            ? {
                x: coordinate(event.clientX - left + host.scrollLeft),
                y: coordinate(event.clientY - top + host.scrollTop),
              }
            : undefined;
        const files = Array.from(event.dataTransfer.files);
        if (!imageUpload?.drop(files, position)) void importMarkdown(files, position);
      };
    },
    edit: (box, button) => open("edit", box, button),
    rich: (box, button) => void openRich(box, button),
    options(box, focus) {
      const update =
        (action, extra = {}) =>
        () =>
          void send({ action, object: box.id, ...extra });
      return [
        ...(box.kind === "link" ? [["링크 카드 편집", () => objectForm(box, focus, "link")]] : []),
        ...(box.kind === "image" ? [["이미지 설명 편집", () => objectForm(box, focus, "caption")]] : []),
        ["복제", update("duplicate")],
        ["맨 앞으로", update("front")],
        ["맨 뒤로", update("back")],
        ...(box.position?.h ? [["높이를 내용에 맞춤", update("resize-height", { height: null })]] : []),
        ...(active.canDeleteMemoObjects ? [["객체 삭제", () => void deleteObjects([box.id])]] : []),
      ];
    },
    place(grip, card, box, type, reflow) {
      let drag;
      const original = {
        x: box.position.x,
        y: box.position.y,
        width: box.position.w,
        height: box.position.h,
      };
      const group = () =>
        type === "move" && selectedBoxes.has(box.id) && selectedBoxes.size > 1 ? [...selectedBoxes] : null;
      const groupOffset = (objects, x, y) => {
        const axis = (name, desired) => {
          const coordinates = objects.map((id) => selectableBoxes.get(id).position[name]);
          return Math.round(
            Math.max(-Math.min(...coordinates), Math.min(16000 - Math.max(...coordinates), desired)),
          );
        };
        return { dx: axis("x", x - original.x), dy: axis("y", y - original.y) };
      };
      const apply = ({ x, y, width, height }) => {
        const objects = group();
        if (objects) {
          const { dx, dy } = groupOffset(objects, x, y);
          for (const id of objects) {
            const { card, position } = selectableBoxes.get(id);
            card.style.setProperty("--memo-x", position.x + dx + "px");
            card.style.setProperty("--memo-y", position.y + dy + "px");
          }
          reflow?.();
          return;
        }
        card.style.setProperty("--memo-x", x + "px");
        card.style.setProperty("--memo-y", y + "px");
        card.style.setProperty("--memo-w", width + "px");
        if (height) card.style.setProperty("--memo-h", height + "px");
        else card.style.removeProperty("--memo-h");
        reflow?.();
      };
      const moved = (dx, dy) =>
        type === "move"
          ? {
              ...original,
              x: Math.round(Math.max(0, Math.min(16000, original.x + dx))),
              y: Math.round(Math.max(0, Math.min(16000, original.y + dy))),
            }
          : type === "height"
            ? {
                ...original,
                height: Math.round(
                  Math.max(80, Math.min(1200, (original.height ?? drag?.height ?? card.offsetHeight) + dy)),
                ),
              }
            : { ...original, width: Math.round(Math.max(80, Math.min(1600, original.width + dx))) };
      const finish = (next) => {
        if (memoOperation || Object.keys(original).every((key) => next[key] === original[key])) {
          apply(original);
          return;
        }
        const objects = group();
        if (objects) {
          const offset = groupOffset(objects, next.x, next.y);
          if (offset.dx || offset.dy)
            void send({ action: "place-many", objects, ...offset }, () => apply(original));
          return;
        }
        const geometry =
          type === "move"
            ? { action: "place", x: next.x, y: next.y }
            : type === "height"
              ? { action: "resize-height", height: next.height }
              : { action: "resize", width: next.width };
        void send({ object: box.id, ...geometry }, () => apply(original));
      };
      grip.onpointerdown = (event) => {
        if (!event.isPrimary || event.button !== 0 || memoOperation) return;
        event.preventDefault();
        grip.focus();
        grip.setPointerCapture(event.pointerId);
        drag = { pointer: event.pointerId, x: event.clientX, y: event.clientY, height: card.offsetHeight };
      };
      grip.onpointermove = (event) => {
        if (drag?.pointer === event.pointerId) apply(moved(event.clientX - drag.x, event.clientY - drag.y));
      };
      grip.onpointerup = (event) => {
        if (drag?.pointer !== event.pointerId) return;
        const next = moved(event.clientX - drag.x, event.clientY - drag.y);
        drag = undefined;
        finish(next);
      };
      grip.onlostpointercapture = () => {
        if (drag) apply(original);
        drag = undefined;
      };
      grip.onkeydown = (event) => {
        const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[
          event.key
        ];
        if (!step) return;
        if ((type === "height" && step[1] === 0) || (type === "width" && step[0] === 0)) return;
        event.preventDefault();
        finish(moved(...step));
      };
    },
  };
}
let dayMemoHandle;
function mountDayMemoWidth(memo) {
  if (!dayMemoHandle) {
    const panel = element("div", "", "day-memo-panel");
    panel.id = "day-memo-panel";
    mountPanelResize(panel, {
      key: "day-memo",
      label: "주간 메모 너비 조절",
      property: "--day-memo-width",
      scope: columns,
      direction: 1,
      minimum: 220,
      initial: 400,
      maximum: 720,
      media: widePanels,
    });
    dayMemoHandle = panel;
  }
  dayMemoHandle.querySelector("details")?.remove();
  dayMemoHandle.prepend(memo);
  return dayMemoHandle;
}
function memoImageAssets(rows) {
  const images = new Map();
  const imageFormats = new Map();
  for (const { value } of rows) {
    images.set(value.id, base + "/note-image/" + value.token);
    imageFormats.set(value.id, value.mime);
  }
  return { images, imageFormats };
}

function boardMemo(categories) {
  const week = weekId(),
    date = selectedDate();
  const row = records("week_note").find((r) => r.value.week_id === week);
  const note = row?.value;
  const editing = memoEditing(row, week);
  const { images, imageFormats } = memoImageAssets(
    records("note_asset").filter(({ value }) => value.weekId === week),
  );
  const memo = element("details", "", "board-memo");
  memo.open = memoExpanded ?? matchMedia("(min-width:1100px)").matches;
  memo.addEventListener("toggle", () => {
    if (memo.isConnected) memoExpanded = memo.open;
  });
  const open = iconize(boardLink("notes", date, "크게 보기"), "expand");
  const related = memoRecords(week, categories);
  memo.append(
    element("summary", "주간 메모"),
    open,
    ...(editing?.tools ?? []),
    memoExportControls(week + " 주간 메모", note, [], images, related, status),
    renderNotes(week, note, [], images, related, { canvas: true, editing, imageFormats }),
  );
  return memo;
}
function emptyActions() {
  if (tagFilter?.active || active?.schema !== 20) return [];
  const actions = element("div", "", "actions week-empty-actions");
  const button = element("button", records("category").length ? "기록 추가" : "첫 업무 만들기", "primary");
  button.type = "button";
  button.addEventListener("click", () => beginEntry(selectedDate()));
  actions.append(button);
  return [actions];
}

function weekDayClass(date, index) {
  if (date === localDate()) return "week-is-today";
  if (date === selectedDate()) return "week-is-selected";
  return index >= 5 ? "week-is-weekend" : "";
}

// WJB-26121101 R4: 휴대폰 주간 = 업무×요일 한 주 요약(칸 = 기록 수, 누르면 그 날) + 고른 날의 기록
function weekOverview(week, groups) {
  const table = element("table", "", "week-overview");
  table.setAttribute("aria-label", "한 주 요약");
  const head = element("tr");
  head.append(element("th", "", "week-overview-corner"));
  for (const [index, day] of week.entries()) {
    const cell = element("th", weekdayLabels[index], weekDayClass(day, index));
    cell.scope = "col";
    cell.title = shortDay(day);
    head.append(cell);
  }
  const thead = element("thead");
  thead.append(head);
  const tbody = element("tbody");
  for (const { category, dates } of groups) {
    const line = element("tr");
    const name = element("th", category.name, "week-overview-work work-stripe");
    name.scope = "row";
    name.dataset.workColor = category.color;
    line.append(name);
    for (const [index, day] of week.entries()) {
      const count = (dates.get(day) ?? []).filter((item) => item.value.text?.trim()).length;
      const cell = element("td", "", weekDayClass(day, index));
      const pick = element("button", count ? String(count) : "", "week-overview-cell");
      pick.type = "button";
      pick.dataset.count = String(count);
      pick.setAttribute("aria-label", `${category.name} · ${shortDay(day)} · 기록 ${count}개`);
      pick.setAttribute("aria-pressed", String(day === selectedDate()));
      pick.addEventListener("click", () => {
        if (changeDate(day)) content.querySelector(`[data-week-date="${day}"]`)?.focus();
      });
      cell.append(pick);
      line.append(cell);
    }
    tbody.append(line);
  }
  table.append(thead, tbody);
  return table;
}

function renderDayList(week, groups, memoText, writable, marks, tagsByWork) {
  const date = selectedDate();
  if (view === "week" && groups.length) content.append(weekOverview(week, groups));
  const row = element("div", "", "week-days");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", "요일 선택");
  for (const [index, day] of week.entries()) {
    const selectDay = weekDayButton(day, index, marks.get(day));
    const group = element("span", "", "board-day-choice");
    group.append(selectDay, dayMenu(day, selectDay));
    row.append(group);
  }
  content.append(row);
  const list = element("div", "", "week-work-list");
  const orderKeys = boardCategoryKeys();
  const previous = new Map();
  if (view === "day") {
    for (const row of records("entry_item")) {
      const { date: day, category_id: work, text } = row.value;
      if (day >= date || !text?.trim()) continue;
      const latest = previous.get(work);
      if (!latest || latest[0].value.date < day) previous.set(work, [row]);
      else if (latest[0].value.date === day) latest.push(row);
    }
  }
  for (const { category, dates, state } of groups) {
    const items = dates.get(date) ?? [];
    if (
      (!items.length && !canShowEmpty(state)) ||
      (view === "day" &&
        recordedOnly &&
        !hasRecordedText(items) &&
        !(fromOriginalLink && items.some((item) => item.key === selectedRecordKey)))
    )
      continue;
    const section = element("section", "", "week-work-group work-stripe");
    section.dataset.workColor = category.color;
    const label = element("header", "", "week-work-heading");
    const name = element("h2", category.name);
    label.append(
      name,
      boardCategoryGrip(section, category, orderKeys.get(category.id)),
      workMenu(category, date, writable, name),
    );
    appendWorkStatus(label, state);
    appendWorkTags(label, tagsByWork.get(category.id));
    section.append(label);
    appendBoardRecords(section, items, date, writable.get(category.id));
    if (!items.length && writable.has(category.id))
      section.append(cellAddButton(category, date, "기록 추가"));
    const prior = previous.get(category.id);
    if (prior) {
      const history = element("details", "", "previous-records");
      history.append(element("summary", "이전 기록 · " + prior[0].value.date));
      for (const entry of prior.sort(itemSort))
        history.append(boardLink("day", entry.value.date, entry.value.text, entry.key, entry.value.depth));
      section.append(history);
    }
    list.append(section);
  }
  installBoardCategoryOrder(list);
  if (!list.firstElementChild) {
    list.append(
      element(
        "p",
        tagFilter?.active ? "선택한 태그의 기록이 없습니다." : "이 날의 기록이 없습니다.",
        "week-empty",
      ),
      ...emptyActions(),
    );
  }
  if (memoText) {
    const memo = element("section", "", "week-memo");
    memo.id = "day-memo";
    memo.tabIndex = -1;
    memo.append(element("h2", "데일리 메모"), element("p", memoText, "summary-text"));
    list.append(memo);
  }
  const layout = element("div", "", "week-compact-layout");
  layout.append(list);
  content.append(layout);
}

function groupByWork(items, categories, start, end) {
  const periods = records("category_period").map(({ value }) => ({
    categoryId: value.category_id,
    startDate: value.start_date,
    endDate: value.end_date,
  }));
  const dated = new Set(periods.map(({ categoryId }) => categoryId));
  const available = [...categories.values()]
    .filter(({ id }) => dated.has(id) && (tagFilter?.matches(id) ?? true))
    .map(({ id, sort_order }) => ({ id, sortOrder: sort_order }));
  const visible = visibleCategories(
    available,
    periods,
    start,
    end,
    new Set(items.map(({ value }) => value.category_id)),
  );
  const grouped = new Map(
    visible.map(({ category: { id }, state }) => [
      id,
      { category: workCategory(categories, id), dates: new Map(), state },
    ]),
  );
  for (const item of items) {
    const { category_id: id, date } = item.value;
    if (!grouped.has(id)) {
      grouped.set(id, { category: workCategory(categories, id), dates: new Map() });
    }
    const { dates } = grouped.get(id);
    if (!dates.has(date)) dates.set(date, []);
    dates.get(date).push(item);
  }
  return [...grouped.values()].sort(
    (a, b) => a.category.order - b.category.order || a.category.name.localeCompare(b.category.name, "ko"),
  );
}

function rememberSearchTrail(hits = searchHits) {
  searchNavigation?.rememberTrail(selectedDate(), hits.slice(0, searchUi.searchResultLimit));
}

function prependModalSearchTrail() {
  if (!fromSearch || !searchNavigation) return;
  const navigation = element("nav", "", "search-trail search-trail-in-panel");
  navigation.setAttribute("aria-label", "검색 결과 이동");
  searchNavigation.renderTrail(navigation);
  if (!navigation.hidden) preview.prepend(navigation);
}

function renderSearch(categories) {
  const week = days();
  searchPeriod.options[1].textContent = `선택한 주 (${shortDate(week[0])}–${shortDate(week[6])})`;
  const query = queryInput.value.trim();
  if (!query) {
    searchHits = [];
    content.append(element("p", "검색어를 입력해 주세요.", "week-empty"));
    renderRecordPanel(categories);
    return;
  }
  if (searchIndexedRows !== keys) {
    searchIndex = searchData.buildSearchIndex(id, keys.values());
    searchIndexedRows = keys;
  }
  const { hits, terms, pattern } = searchData.findSearchHits(searchIndex, query, {
    type: searchType.value,
    work: workFilter.value,
    range: searchPeriod.value === "week" ? [week[0], week[6]] : null,
  });
  searchHits = hits;
  searchUi.renderSearchResults(content, {
    hits,
    terms,
    pattern,
    findContext: searchData.matchedSearchFields,
    highlight: highlightedText,
    renderRecord(key) {
      const item = keys.get("entry_item:" + key);
      const excerpt =
        item.value.text?.length > 160 ? searchData.snippet(item.value.text, terms, 160) : undefined;
      return recordControl(item, pattern, excerpt);
    },
    onOrigin: rememberSearchTrail,
  });
  renderRecordPanel(categories, pattern);
}

function renderImportant(items, categories, start, end) {
  const pending = items.filter(({ value }) => value.flagged);
  const completed = items
    .filter(({ value }) => {
      if (value.flagged || !value.flag_done_at || value.completion_was_flagged === 0) return false;
      const time = new Date(value.flag_done_at);
      if (!Number.isFinite(time.getTime())) return false;
      const date = localDate(time);
      return date >= start && date <= end;
    })
    .sort((a, b) => b.value.flag_done_at.localeCompare(a.value.flag_done_at));
  pendingImportant.textContent = `진행 중 · ${pending.length}`;
  pendingImportant.setAttribute("aria-pressed", String(!showDoneImportant));
  doneImportant.textContent = `이 주 완료 · ${completed.length}`;
  doneImportant.setAttribute("aria-pressed", String(showDoneImportant));
  if (showDoneImportant) {
    if (completed.length) renderImportantGroup("이 주에 완료한 중요 업무", completed, categories, true);
    else content.append(element("p", "선택한 주에 완료한 중요 업무가 없습니다.", "week-empty"));
    return;
  }
  if (!pending.length) {
    content.append(element("p", "진행 중인 중요 업무가 없습니다.", "week-empty"));
    return;
  }
  const byKey = new Map(pending.map((item) => [item.key, item]));
  const groups = groupImportant(
    pending.map(({ key, value }) => ({
      id: key,
      categoryId: value.category_id,
      categoryOrder: workCategory(categories, value.category_id).order,
      date: value.date,
      startTime: value.start_time,
      dueDate: value.due_date,
      seq: value.seq,
    })),
    localDate(),
  );
  const labels = {
    due: "마감 업무",
    late: "지난 업무",
    today: "오늘",
    thisWeek: "이번 주",
    later: "다음 주 이후",
  };
  for (const group of groups)
    renderImportantGroup(
      labels[group.key],
      group.items.map(({ id }) => byKey.get(id)),
      categories,
    );
}

function renderImportantGroup(title, items, categories, completed = false) {
  const section = element("section", "", "important-group");
  const heading = element("h2", title);
  const list = element("ul", "", "record-list");
  for (const item of items) {
    const value = item.value;
    const category = workCategory(categories, value.category_id);
    const row = element("li", "", "important-result work-stripe");
    row.dataset.workColor = category.color;
    const meta = `${category.name} · ${shortDay(value.date)}`;
    const completion = completed ? ` · 완료 ${localDate(new Date(value.flag_done_at))}` : "";
    row.append(element("p", meta + completion, "record-meta"), recordControl(item));
    list.append(row);
  }
  section.append(heading, list);
  content.append(section);
}

function updateWorkFilter(categories) {
  if (!workFilter) return;
  const selected =
    universeWorkToRestore ??
    searchWorkToRestore ??
    (workFilter.options.length === 1 && view === "cabinet" ? (address.get("work") ?? "") : workFilter.value);
  universeWorkToRestore = searchWorkToRestore = undefined;
  const options = [...categories.values()].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "ko"),
  );
  const all = element("option", "전체 업무");
  all.value = "";
  workFilter.replaceChildren(
    all,
    ...options.map(({ id, name }) => {
      const option = element("option", name);
      option.value = id;
      return option;
    }),
  );
  workFilter.value = categories.has(selected) ? selected : "";
}

function recordSource(item, categories) {
  if (!item || typeof item.value.date !== "string") return null;
  const { date, text, category_id } = item.value;
  const params = new URLSearchParams({ date, record: item.key });
  return {
    title: text?.trim().slice(0, 120) || "업무 기록",
    detail: [categories.get(category_id)?.name, date].filter(Boolean).join(" · "),
    categoryName: categories.get(category_id)?.name,
    color: categories.get(category_id)?.color,
    date,
    flagged: Boolean(item.value.flagged),
    done: !item.value.flagged && Boolean(item.value.flag_done_at),
    href: `/app/${id}/day?${params}`,
  };
}

function entriesById() {
  return new Map(records("entry_item").map((item) => [item.value.id, item]));
}

function memoRecords(week, categories) {
  const links = new Map();
  const connections = records("note_entry_link").filter(({ value }) => value.note_week_id === week);
  if (!connections.length) return links;
  const entries = entriesById();
  for (const { value } of connections) {
    const source = recordSource(entries.get(value.entry_id), categories);
    if (!source) continue;
    if (!links.has(value.box_id)) links.set(value.box_id, []);
    links.get(value.box_id).push(source);
  }
  return links;
}

const readCabiNote = (note) => request("/cabi-note?" + new URLSearchParams({ note }));
const cabiNoteSource = (key) => keys.get("cabi_note:" + key)?.note;
const cabiNoteImages = (noteId) =>
  new Map(
    records("cabi_asset")
      .filter(({ value }) => value?.noteId === noteId && value.token)
      .map(({ value }) => [value.id, "/api/spaces/" + id + "/note-image/" + value.token]),
  );
let cabiPreview;

const openCabiNote =
  pick("cabi-note-editor") &&
  mountCabiNoteEditor(pick("cabi-note-editor"), {
    read: readCabiNote,
    save: (payload) => request("/cabi-note", payload),
    reload: reloadWorkspace,
    sourceFor: cabiNoteSource,
    listDocuments: () => records("cabi_note").map(({ key, value }) => ({ key, title: value.title })),
    images: cabiNoteImages,
    recover,
  });

async function saveCabinetOrder(payload, source) {
  if (cabiOrderSaving || !payload) return;
  const attempt = (cabiOrderPending = { payload, source });
  cabiOrderSaving = true;
  cabiOrderRetry.hidden = true;
  render();
  status.textContent = "업무노트 순서를 저장하는 중입니다.";
  try {
    const { record } = await request("/cabi-note-order", payload);
    if (cabiOrderPending !== attempt) return;
    cabiOrderPending = undefined;
    applyWorkspaceRow(record);
    status.textContent = "업무노트 순서를 저장했습니다.";
  } catch (error) {
    if (cabiOrderPending !== attempt) return;
    if (error.status === 401 || error.status === 404) return recover(error);
    if (error.status < 500) cabiOrderPending = undefined;
    if (error.status === 409) {
      await reloadWorkspace();
      status.textContent = "다른 기기에서 목록을 바꿨습니다. 최신 순서를 확인해 주세요.";
    } else status.textContent = "순서를 확인하지 못했습니다. 다시 시도해 주세요.";
  } finally {
    cabiOrderSaving = false;
    cabiOrderRetry.hidden = !cabiOrderPending;
    if (complete) {
      render();
      const moved = [...content.querySelectorAll("[data-note-order]")].find(
        (row) => row.dataset.noteOrder === source,
      );
      (cabiOrderPending ? cabiOrderRetry : moved?.querySelector("[data-note-order-grip]"))?.focus();
    }
  }
}
cabiOrderToggle?.addEventListener("click", () => {
  cabiOrderMode = !cabiOrderMode;
  render();
});
cabiOrderRetry?.addEventListener("click", () => {
  if (cabiOrderPending) void saveCabinetOrder(cabiOrderPending.payload, cabiOrderPending.source);
});

function showCabinet(categories) {
  const orderState = records("app_meta")[0];
  const byId = records("cabi_note").sort((a, b) =>
    String(b.value.updated_at).localeCompare(String(a.value.updated_at)),
  );
  const ordered = cabinetOrderData.sortByNoteOrder(
    byId.map((row) => ({ ...row, id: row.value.id })),
    orderState?.value.noteOrder ?? [],
  );
  const canOrder = active.canManageCabinet && (!orderState || orderState.orderEdit);
  cabiOrderToggle.hidden = !canOrder || ordered.length < 2;
  cabiOrderToggle.disabled = cabiOrderSaving || Boolean(cabiOrderPending);
  cabiOrderToggle.setAttribute("aria-pressed", String(cabiOrderMode && Boolean(canOrder)));
  const entries = cabinetEntries({
    boards: records("cabi_board"),
    notes: ordered,
    materials: records("cabinet_item").sort(
      (a, b) =>
        a.value.sort_order - b.value.sort_order ||
        String(a.value.created_at ?? "").localeCompare(String(b.value.created_at ?? "")) ||
        a.key.localeCompare(b.key),
    ),
    bindings: records("cabinet_link"),
    categories,
  });
  cabinetLinks = entries.filter(({ kind }) => kind === "link");
  cabinetTools.update();
  cabiNoteManagement.update();
  let chooser = pick("cabinet-categories");
  if (!chooser) {
    chooser = element("nav", "", "cabinet-categories");
    chooser.id = "cabinet-categories";
    chooser.setAttribute("aria-label", "자료 업무 선택");
    content.before(chooser);
    mountPanelResize(chooser, {
      key: "cabinet-work-list",
      label: "Cabi.NET 업무 목록 너비 조절",
      property: "--cabinet-list-width",
      scope: columns,
      direction: 1,
      minimum: 128,
      initial: 220,
      maximum: 380,
      media: "(min-width:768px)",
    });
  }
  const today = localDate();
  const ongoing = new Set(
    records("category_period")
      .map(({ value }) => value)
      .filter(({ start_date, end_date }) => start_date <= today && (!end_date || end_date >= today))
      .map(({ category_id }) => category_id),
  );
  const onlyOngoing = cabinetScope.value === "ongoing";
  if (onlyOngoing && workFilter.value && !ongoing.has(workFilter.value)) workFilter.value = "";
  for (const option of workFilter.options)
    option.hidden = Boolean(option.value && onlyOngoing && !ongoing.has(option.value));
  for (const button of chooser.querySelectorAll("button")) button.remove();
  chooser.prepend(
    ...[...workFilter.options]
      .filter((option) => !option.hidden)
      .map((option) => {
        const button = element("button", option.textContent, "quiet");
        button.type = "button";
        button.setAttribute("aria-pressed", String(option.selected));
        button.onclick = () => {
          workFilter.value = option.value;
          updateResults();
        };
        return button;
      }),
  );
  const needle = cabinetQuery.value.trim().toLocaleLowerCase();
  const matches = entries.filter(
    ({ kind, value, categories }) =>
      (!cabinetKind.value || kind === cabinetKind.value) &&
      (!onlyOngoing || categories.some(({ id }) => ongoing.has(id))) &&
      (!workFilter.value || categories.some(({ id }) => id === workFilter.value)) &&
      (!needle || [value.title, value.text].some((text) => text?.toLocaleLowerCase().includes(needle))),
  );
  const ordering =
    cabiOrderMode && canOrder
      ? {
          busy: cabiOrderSaving || Boolean(cabiOrderPending),
          move(source, target, after) {
            if (cabiOrderSaving || cabiOrderPending || (selectedRecordKey && !canLeaveRecord())) return;
            const ids = ordered.map(({ id }) => id);
            const visible = matches.filter(({ kind }) => kind === "note").map(({ value }) => value.id);
            const order = cabinetOrderData.reorderNoteSlots(
              ids,
              visible,
              source,
              after ? { afterId: target } : { beforeId: target },
            );
            if (order.every((id, index) => id === ids[index])) return;
            void saveCabinetOrder(
              { opId: crypto.randomUUID(), edit: orderState?.orderEdit ?? null, order },
              source,
            );
          },
        }
      : null;
  if (matches.length)
    content.append(renderCabinet(matches, selectedRecordKey, viewRecord, cabinetLayout.value, ordering));
  else
    content.append(
      element(
        "p",
        entries.length ? "검색 조건에 맞는 자료가 없습니다." : "등록된 자료가 없습니다.",
        "week-empty",
      ),
    );

  const selected = entries.find(({ key }) => key === selectedRecordKey);
  if (!selected) return closePanel();
  if (fromSearch)
    content.querySelector(`[data-record-key="${selected.key}"]`)?.classList.add("search-origin");
  const restoreFocus = preview.contains(document.activeElement);
  heading.textContent = "자료 상세";
  const connections =
    selected.kind === "note"
      ? []
      : records("cabinet_link").filter(({ value }) => value.item_id === selected.value.id && value.entry_id);
  const entriesByKey = connections.length ? entriesById() : new Map();
  const related = connections
    .map(({ value }) => recordSource(entriesByKey.get(value.entry_id), categories))
    .filter(Boolean);
  const shared = new Set(selected.categories.map(({ id }) => id));
  const siblings = entries.filter(
    (item) => item.key !== selected.key && item.categories.some(({ id }) => shared.has(id)),
  );
  cabiPreview?.destroy();
  cabiPreview = null;
  const noteSource = selected.kind === "note" ? cabiNoteSource(selected.key) : null;
  const notePreview = noteSource ? element("div", "", "cabi-note-preview") : null;
  if (notePreview) notePreview.append(element("p", "업무노트를 불러오는 중입니다.", "status"));
  let boardPreview = null;
  let boardActions;
  if (selected.kind === "board") {
    const relatedEntries = new Map(),
      byId = entriesById();
    for (const { value } of records("cabi_entry_link")) {
      if (value.board_id !== selected.value.id) continue;
      const source = recordSource(byId.get(value.entry_id), categories);
      if (!source) continue;
      if (!relatedEntries.has(value.box_id)) relatedEntries.set(value.box_id, []);
      relatedEntries.get(value.box_id).push(source);
    }
    const { images, imageFormats } = memoImageAssets(
      records("cabi_asset").filter(({ value }) => value.boardId === selected.value.id),
    );
    const noteLinks = new Map(
      entries
        .filter((e) => e.kind === "note")
        .map((e) => [e.value.id, { title: e.value.title, href: `/app/${id}/cabinet?material=${e.key}` }]),
    );
    const editing = memoEditing(selected);
    boardActions = [
      ...(editing?.tools ?? []),
      memoExportControls(
        selected.value.title || "업무 메모보드",
        selected.value,
        [],
        images,
        relatedEntries,
        status,
      ),
    ];
    boardPreview = renderNotes("", selected.value, [], images, relatedEntries, {
      board: true,
      canvas: true,
      noteLinks,
      editing,
      imageFormats,
    });
  }
  preview.replaceChildren(
    renderMaterial(selected, related, siblings, viewRecord, notePreview ?? boardPreview),
  );
  if (boardActions) preview.prepend(...boardActions);
  if (notePreview) {
    const open = element("button", "업무노트 열기", "primary");
    open.type = "button";
    open.dataset.openCabiNote = "";
    open.addEventListener("click", () => openCabiNote(selected.key, open));
    const actions = cabiNoteManagement.actions(selected);
    actions.prepend(open);
    preview.append(actions);
    void showCabiDocument(notePreview, () => readCabiNote(noteSource), cabiNoteImages).then(
      (editor) => {
        if (notePreview.isConnected) cabiPreview = editor;
        else editor?.destroy();
      },
      () => {
        if (notePreview.isConnected)
          notePreview.replaceChildren(element("p", "업무노트 미리보기를 불러오지 못했습니다.", "status"));
      },
    );
  }
  if (selected.kind === "link" && active.canManageCabinet && syncHead !== undefined) {
    const actions = element("div", "", "actions");
    actions.append(cabinetTools.bindingButton(selected.key));
    preview.append(actions);
  }
  prependModalSearchTrail();
  preview.hidden = false;
  showPanel();
  if (restoreFocus) heading.focus();
}

function kanbanData() {
  const sections = records("kanban_section")
    .map(({ value }) => value)
    .sort((a, b) => a.sort_order - b.sort_order);
  const titles = new Map([["todo", "TODO"], ...sections.map(({ id, name }) => [id, name]), ["done", "DONE"]]);
  const settings = records("app_meta")[0]?.value;
  const order = kanbanRules.mergeColumnOrder(
    settings?.order ?? [],
    sections.map(({ id }) => id),
  );
  const counts = new Map();
  for (const { value } of records("entry_item")) {
    const section = value.kanban_section_id;
    if (value.depth === 0 && section && (value.flagged || !value.flag_done_at))
      counts.set(section, (counts.get(section) ?? 0) + 1);
  }
  return { titles, order, counts, sections, head: syncHead, icons: settings?.icons ?? {} };
}

function kanbanBulkCell() {
  if (!active?.canManageKanban || syncHead === undefined) return null;
  const rows = [];
  let include = false;
  let previousCell = "";
  for (const { key, value, edit } of records("entry_item").sort(itemSort)) {
    const cell = JSON.stringify([value.date, value.category_id]);
    if (cell !== previousCell) include = false;
    previousCell = cell;
    if (value.depth === 0) include = visibleKanbanCards.has(key);
    if (!include) continue;
    rows.push({
      key,
      edit,
      depth: value.depth,
      text: value.text,
      doneAt: value.flag_done_at,
      flagged: value.flagged,
      cell,
      selectable: value.depth === 0,
      context: value.depth === 0 ? visibleKanbanCards.get(key) : undefined,
    });
  }
  return { name: "현재 필터의 카드", head: syncHead, scope: "kanban", rows };
}

function renderKanban(items, categories, inWeek) {
  const { sectionIcon } = kanbanTools;
  const { sections, titles, order, icons } = kanbanData();
  const management = active.canManageKanban && syncHead !== undefined;
  visibleKanbanCards.clear();
  manageKanbanButton.hidden = !management;
  kanbanBulkButton.hidden = !management;
  const all = pick("board-period").value === "all";
  const sort = pick("kanban-sort").value;
  const cards = new Map(order.map((key) => [key, []]));
  const cardDates = new Map();
  for (const card of items) {
    const value = card.value;
    if (Number(value.depth) !== 0) continue;
    const done = Boolean(value.flag_done_at && !value.flagged);
    const completed = done ? new Date(value.flag_done_at) : null;
    const date =
      completed && Number.isFinite(completed.getTime())
        ? dateKey(new Date(Date.UTC(completed.getFullYear(), completed.getMonth(), completed.getDate())))
        : value.date;
    cardDates.set(card.key, date);
    (cards.get(done ? "done" : value.kanban_section_id) ?? cards.get("todo")).push(card);
  }
  if (!cards.has(selectedKanbanSection)) selectedKanbanSection = order[0];
  const tabs = element("div", "", "kanban-tabs");
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "표시할 칸반 섹션");
  const board = element("div", "", "kanban-board");
  const lanes = new Map();
  const buttons = new Map();
  for (const key of order) {
    const settings = kanbanPreferences.get(key);
    const custom = key !== "todo" && key !== "done";
    const period = custom ? settings.period : null;
    const laneCards = cards.get(key);
    const completeLane = sort
      ? kanbanRules
          .sortCards(
            laneCards.map((card) => ({
              card,
              date: cardDates.get(card.key),
              seq: card.value.seq,
              dueDate: card.value.due_date,
              categoryOrder: categories.get(card.value.category_id)?.sort_order ?? 0,
            })),
            sort,
          )
          .map(({ card }) => card)
      : orderCards(laneCards, settings.order);
    const range = periodRange(period, localDate());
    const items = completeLane.filter(({ key, value }) => {
      if (workFilter.value && value.category_id !== workFilter.value) return false;
      const date = cardDates.get(key);
      if (!period) return all || inWeek(date);
      return (!range.from || date >= range.from) && (!range.to || date <= range.to);
    });
    const title = titles.get(key);
    for (const { key: card, value } of items)
      visibleKanbanCards.set(
        card,
        `${title} · ${categories.get(value.category_id)?.name ?? "업무 미지정"} · ${value.date}`,
      );
    const tab = element("button", "", "quiet kanban-tab kanban-section-label");
    tab.append(sectionIcon(key, title, icons[key]), element("span", `${title} ${items.length}`));
    tab.type = "button";
    tab.dataset.kanbanTabTarget = key;
    const lane = element("section", "", "kanban-lane");
    lane.dataset.state = key === "done" ? "done" : "open";
    lane.dataset.kanbanLane = key;
    const head = element("header", "", "kanban-lane-head");
    const color = sections.find(({ id }) => id === key)?.color;
    if (Object.hasOwn(sectionWorkColors, color)) lane.dataset.workColor = sectionWorkColors[color];
    if (color === "gray") lane.dataset.sectionColor = color;
    const laneHeading = element("h2", "", "kanban-section-label");
    laneHeading.append(sectionIcon(key, title, icons[key]), element("span", title));
    laneHeading.tabIndex = -1;
    head.append(laneHeading, element("span", `${items.length}장`, "record-meta"));
    const actions = element("div", "", "kanban-lane-settings");
    if (management) {
      const grip = element("button", "⠿", "quiet kanban-handle kanban-lane-grip");
      grip.type = "button";
      grip.dataset.laneOrderGrip = "";
      grip.setAttribute("aria-label", title + " 섹션 순서 이동");
      grip.setAttribute("aria-description", "섹션 머리를 끌거나 왼쪽·오른쪽 방향키를 사용합니다.");
      actions.append(grip);
      const add = element("button", "카드 추가", "quiet kanban-add");
      add.type = "button";
      add.setAttribute("aria-label", title + " 카드 추가");
      add.addEventListener("click", () => {
        if (!canLeaveRecord() || loading || changingStatus) return;
        discardPanelSelection();
        kanbanAdd.open(key, selectedDate(), workFilter.value);
      });
      actions.append(add);
    }
    if (custom) {
      const periodButton = element("button", "기간 설정", "quiet");
      periodButton.type = "button";
      periodButton.dataset.kanbanPeriod = key;
      periodButton.setAttribute("aria-label", `${title} 기간 설정`);
      periodButton.addEventListener("click", () => showSectionPeriod(key, title));
      actions.append(periodButton);
      if (period) {
        actions.append(element("span", sectionPeriodLabel(period), "kanban-period-chip"));
      }
    }
    if (settings.order?.length) {
      const resetOrder = element("button", "기본 정렬", "quiet");
      resetOrder.type = "button";
      resetOrder.setAttribute("aria-label", `${title} 기본 정렬`);
      resetOrder.addEventListener("click", () => {
        const persisted = kanbanPreferences.set(key, { order: undefined });
        render();
        focusKanbanSection(key);
        status.textContent = persisted
          ? "기본 정렬로 돌아갔습니다."
          : "현재 탭에서 기본 정렬로 돌아갔습니다.";
      });
      actions.append(resetOrder);
    }
    if (actions.childElementCount) head.append(actions);
    lane.append(head);
    if (items.length) {
      const list = element("ul", "", "record-list");
      const destinations = order.filter((other) => other !== key).map((other) => [other, titles.get(other)]);
      for (const item of items)
        list.append(
          kanbanCard(
            item,
            workCategory(categories, item.value.category_id),
            destinations,
            items.length > 1,
            management && editable(item),
          ),
        );
      if (items.length > 1 || management)
        enableCardReordering(
          list,
          (source, target, after) => {
            const next = reorderVisibleCards(
              completeLane.map(({ key }) => key),
              items.map(({ key }) => key),
              source,
              target,
              after,
            );
            if (!next) return;
            const persisted = kanbanPreferences.set(key, { order: next });
            const sorting = pick("kanban-sort");
            sorting.value = sorting.dataset.current = "";
            render();
            content.querySelector(`[data-kanban-handle="${source}"]`)?.focus();
            status.textContent = persisted
              ? "카드 순서를 바꿨습니다."
              : "현재 탭에서 카드 순서를 바꿨습니다.";
          },
          undefined,
          undefined,
          undefined,
          management && {
            target(hit, source) {
              if (
                !editable(keys.get("entry_item:" + source)) ||
                pendingKanbanMove ||
                loading ||
                changingStatus
              )
                return null;
              const target = hit?.closest("[data-kanban-lane], [data-kanban-tab-target]");
              const destination = target?.dataset.kanbanLane ?? target?.dataset.kanbanTabTarget;
              return destination && destination !== key && content.contains(target) ? target : null;
            },
            move(source, target, pointer) {
              const item = keys.get("entry_item:" + source);
              const to = target.dataset.kanbanLane ?? target.dataset.kanbanTabTarget;
              if (editable(item) && canLeaveRecord()) startKanbanMove(item, to, pointer !== "touch");
            },
          },
        );
      lane.append(list);
    } else lane.append(element("p", "카드가 없습니다.", "week-empty"));
    lanes.set(key, lane);
    buttons.set(key, tab);
    tab.addEventListener("click", () => {
      if (!canLeaveRecord()) return;
      discardPanelSelection();
      selectedKanbanSection = key;
      updateKanbanSelection(lanes, buttons);
    });
    tabs.append(tab);
    board.append(lane);
  }
  updateKanbanSelection(lanes, buttons);
  if (management)
    enableCardReordering(
      board,
      moveKanbanSection,
      "data-kanban-lane",
      "data-lane-order-grip",
      undefined,
      undefined,
      true,
    );
  kanbanBulkButton.disabled = !visibleKanbanCards.size;
  content.append(tabs, board);
  revealKanbanTab(buttons.get(selectedKanbanSection));
}

// U2: 선택한 섹션 탭이 가로 목록 밖에 있으면 보이는 곳으로 밀어 준다(세로 스크롤은 건드리지 않음)
function revealKanbanTab(button) {
  const row = button?.parentElement;
  if (!row || row.scrollWidth <= row.clientWidth) return;
  const box = button.getBoundingClientRect();
  const frame = row.getBoundingClientRect();
  if (box.left < frame.left || box.right > frame.right)
    row.scrollLeft += box.left - frame.left - (frame.width - box.width) / 2;
}

function updateKanbanSelection(lanes, buttons) {
  for (const [key, lane] of lanes) {
    const selected = key === selectedKanbanSection;
    lane.dataset.selected = String(selected);
    buttons.get(key).setAttribute("aria-pressed", String(selected));
  }
  revealKanbanTab(buttons.get(selectedKanbanSection));
}

function focusKanbanSection(key) {
  const buttons = content.querySelectorAll("[data-kanban-period]");
  const button = [...buttons].find((item) => item.dataset.kanbanPeriod === key);
  const lane = [...content.querySelectorAll("[data-kanban-lane]")].find(
    (item) => item.dataset.kanbanLane === key,
  );
  const tab = [...content.querySelectorAll("[data-kanban-tab-target]")].find(
    (item) => item.dataset.kanbanTabTarget === key,
  );
  (journal.dataset.layout === "wide" ? (button ?? lane?.querySelector("h2")) : tab)?.focus();
}

function sectionPeriodLabel(period) {
  if (period.name !== "custom") return sectionPeriods[period.name];
  if (period.from && period.to) return period.from + " – " + period.to;
  if (period.from) return period.from + " 이후";
  if (period.to) return period.to + " 이전";
  return sectionPeriods.all;
}

function showSectionPeriod(key, title) {
  if (!canLeaveRecord()) return;
  if (selectedRecordKey) discardPanelSelection();
  const current = kanbanPreferences.get(key).period;
  sectionPeriodDialog.dataset.section = key;
  pick("section-period-title").textContent = title + " · 기간 설정";
  sectionPeriodChoice.value = current?.name ?? "inherit";
  sectionPeriodFrom.value = current?.from ?? "";
  sectionPeriodTo.value = current?.to ?? "";
  pick("section-period-dates").hidden = sectionPeriodChoice.value !== "custom";
  sectionPeriodDialog.showModal();
  sectionPeriodChoice.focus();
}

function currentUniverse() {
  if (universeSnapshot !== keys) {
    universeSnapshot = keys;
    universeGraph = universeData.buildUniverse(keys.values());
  }
  return universeGraph;
}

const evidencePack =
  universePeriod &&
  mountEvidencePack(pick("evidence-dialog"), {
    scope: () => active?.startScope,
    space: id,
    graph: currentUniverse,
    reload: reloadWorkspace,
    download: downloadMarkdown,
    buildPack: universeData.buildPack,
    kinds: universeData.universeKinds,
  });
pick("universe-evidence")?.addEventListener("click", () => {
  if (complete) evidencePack.open();
});

function collectEvidence(key) {
  status.textContent = addEvidence(active?.startScope, id, key);
}

const restoreRelationButton = pick("universe-restore-relation");
const relationHistoryHost = pick("universe-relation-history");
const relationUndo = pick("universe-relation-undo");
const relationRedo = pick("universe-relation-redo");
function setRelationHistory(spec) {
  relationHistory = spec;
  if (!relationHistoryHost) return;
  relationHistoryHost.hidden = !spec;
  relationUndo.hidden = spec?.reverted === true;
  relationRedo.hidden = spec?.reverted !== true;
}
async function stepRelationHistory(revert, control) {
  const history = relationHistory;
  if (!history || Boolean(history.reverted) === revert || control.disabled) return;
  const creation = !history.before;
  const restoring = creation && !revert;
  if (!history.pending) {
    const row = keys.get("universe_relation:" + history.key);
    if (!restoring && (!row?.edit || row.rev !== history.rev)) {
      setRelationHistory(undefined);
      status.textContent = "다른 기기에서 연결을 변경했습니다.";
      return;
    }
    history.pending = {
      action: creation ? (restoring ? "restore-relation" : "delete-relation") : "edit",
      edit: restoring ? history.undo : row.edit,
      values: creation ? {} : revert ? history.before : history.after,
      opId: crypto.randomUUID(),
      editedAt: new Date().toISOString(),
    };
  }
  control.disabled = true;
  try {
    const result = await request("/universe-edit", history.pending);
    setRelationHistory({
      ...history,
      pending: undefined,
      reverted: revert,
      rev: result.rev,
      undo: result.undo,
    });
    const loaded = await reloadWorkspace();
    status.textContent =
      loaded && revert
        ? "연결 변경을 실행 취소했습니다."
        : loaded
          ? "연결 변경을 다시 실행했습니다."
          : "저장했습니다. 새로고침으로 확인해 주세요.";
  } catch (error) {
    if (error.status === 401 || error.status === 404) recover(error);
    else if (error.status === 409) {
      setRelationHistory(undefined);
      status.textContent = "연결 상태가 바뀌어 실행 기록을 적용할 수 없습니다.";
    } else status.textContent = "저장 결과를 확인하지 못했습니다. 다시 시도해 주세요.";
  } finally {
    control.disabled = false;
  }
}
if (relationUndo) relationUndo.onclick = () => void stepRelationHistory(true, relationUndo);
if (relationRedo) relationRedo.onclick = () => void stepRelationHistory(false, relationRedo);
restoreRelationButton?.addEventListener("click", async () => {
  if (!universeRelationUndo) return;
  restoreRelationButton.disabled = true;
  try {
    await request("/universe-edit", universeRelationUndo);
    universeRelationUndo = undefined;
    restoreRelationButton.hidden = true;
    status.textContent = (await reloadWorkspace())
      ? "삭제한 연결을 복원했습니다."
      : "연결을 복원했습니다. 새로고침으로 확인해 주세요.";
  } catch (error) {
    if (error.status === 401 || error.status === 404) recover(error);
    else if (error.status === 409) {
      status.textContent =
        error.message === "UNIVERSE_RELATION_DUPLICATE"
          ? "같은 연결이 이미 있어 복원할 수 없습니다."
          : "연결이나 원본 항목이 변경되어 복원할 수 없습니다.";
    } else status.textContent = "복원 결과를 확인하지 못했습니다. 다시 시도해 주세요.";
  } finally {
    restoreRelationButton.disabled = false;
  }
});

function createUniverseRelationButton(node, graph) {
  if (!active.canManageUniverseRelations || !universeData.RELATION_KINDS.includes(node.kind)) return null;
  const trigger = element("button", "직접 연결 추가", "quiet");
  trigger.type = "button";
  trigger.onclick = () => {
    const endpoint = ({ kind, id, week }) => ({ kind, id, week: week ?? null });
    const targets = [...graph.nodes.values()]
      .filter(({ key, kind }) => key !== node.key && universeData.RELATION_KINDS.includes(kind))
      .map(({ key, kind, title, date, week }) => [
        key,
        [title, universeData.universeKinds[kind], week ?? date].filter(Boolean).join(" · "),
      ]);
    openUniverseEdit({
      host: journal,
      title: "직접 연결 추가",
      description: "연결 시작 항목 · " + node.title,
      fields: [
        {
          name: "target",
          label: "연결 대상",
          searchOptions(query) {
            const term = query.trim().toLocaleLowerCase("ko");
            const matches = [];
            for (const item of targets) {
              if (item[1].toLocaleLowerCase("ko").includes(term)) matches.push(item);
              if (matches.length === 60) break;
            }
            return Object.fromEntries(matches);
          },
        },
        { name: "type", label: "연결 유형", options: universeData.relationLabels, value: "related" },
        { name: "note", label: "관계 메모", max: universeData.RELATION_NOTE_MAX },
      ],
      trigger,
      submitAction: "create-relation",
      send: ({ values: { target, ...values }, ...payload }) =>
        request("/universe-edit", {
          ...payload,
          values: { ...values, from: endpoint(node), to: endpoint(graph.nodes.get(target)) },
        }),
      saved: async (_, result) => {
        setRelationHistory({ key: result.key, rev: result.rev });
        status.textContent = (await reloadWorkspace())
          ? "직접 연결을 추가했습니다."
          : "연결을 추가했습니다. 새로고침으로 확인해 주세요.";
      },
      recover,
    });
  };
  return trigger;
}

function renderUniverseTimebar(graph, anchor) {
  const host = pick("universe-timebar");
  const level = universePeriod.value;
  const dates = [...graph.nodes.values()]
    .filter((node) => node.kind === "entry" && node.date)
    .map((node) => node.date);
  const activeLevel = level === "all" ? "year" : level;
  const buckets = universeData.timeBuckets(dates, activeLevel, anchor);
  const highest = Math.max(1, ...buckets.map(({ count }) => count));
  const drill = { year: "month", month: "week", week: "day", day: "day" };
  const levels = element("div", "", "universe-time-levels");
  const choose = (next, day = selectedDate()) => {
    universePeriod.value = next;
    changeDate(day);
  };
  for (const [value, name] of [
    ["all", "전체"],
    ["year", "년"],
    ["month", "월"],
    ["week", "주"],
    ["day", "일"],
  ]) {
    const button = element("button", name, "quiet");
    button.type = "button";
    button.setAttribute("aria-pressed", String(level === value));
    button.onclick = () => choose(value);
    levels.append(button);
  }
  const bars = element("div", "", "universe-time-buckets");
  for (const { label, from, count } of buckets) {
    const button = element("button", "", "quiet");
    button.type = "button";
    button.setAttribute("aria-label", label + " · 기록 " + count + "개");
    button.title = button.getAttribute("aria-label");
    const bar = element("span", "", "universe-time-density");
    bar.style.setProperty("--activity", (count / highest) * 100 + "%");
    button.append(bar, element("span", label), element("small", String(count)));
    button.onclick = () => choose(drill[activeLevel], from);
    bars.append(button);
  }
  host.replaceChildren(levels, bars);
  host.hidden = false;
}
function renderUniverse(categories) {
  const graph = currentUniverse();
  const tag = universeTagToRestore ?? universeTag.value;
  universeTagToRestore = undefined;
  const tagOptions = [...graph.nodes.values()]
    .filter(({ kind }) => kind === "tag")
    .sort((a, b) => a.title.localeCompare(b.title, "ko"));
  const allTags = element("option", "전체 태그");
  allTags.value = "";
  universeTag.replaceChildren(
    allTags,
    ...tagOptions.map(({ id, title }) => {
      const option = element("option", title);
      option.value = id;
      return option;
    }),
  );
  universeTag.value = tagOptions.some(({ id }) => id === tag) ? tag : "";
  const anchor = selectedDate();
  const range = universeData.universeRange(anchor, universePeriod.value);
  renderUniverseTimebar(graph, anchor);
  pick("period-range").textContent = anchor;
  pick("universe-calendar").hidden = universePeriod.value === "all";
  pick("universe-range-status").textContent = range.label;
  const { sorted, groups } = universeData.browseUniverse(graph, {
    range,
    kind: universeKind.value,
    work: workFilter.value,
    tag: universeTag.value,
    query: universeQuery.value,
  });
  const rotate = pick("universe-rotate");
  const listToggle = pick("universe-list-toggle");
  const mapTools = pick("universe-map-tools");
  for (const button of mapTools.querySelectorAll("[data-universe-mode], [data-universe-dimension]")) {
    button.disabled = universeView.list;
    button.setAttribute(
      "aria-pressed",
      String(
        button.dataset.universeMode === universeView.mode ||
          button.dataset.universeDimension === universeView.dimension,
      ),
    );
  }
  const motionDisabled =
    universeView.list ||
    universeView.dimension !== "3d" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  rotate.disabled = motionDisabled;
  pick("universe-motion").disabled = motionDisabled;
  rotate.setAttribute("aria-pressed", String(!motionDisabled && universeView.rotate));
  rotate.textContent = !motionDisabled && universeView.rotate ? "회전 중지" : "자동 회전";
  listToggle.setAttribute("aria-pressed", String(universeView.list));
  listToggle.textContent = universeView.list ? "지도" : "목록";
  if (universeView.list || !sorted.length) {
    if (universeMap) {
      universeMap.host.hidden = true;
      universeMap.refresh();
    }
    universeUi.renderUniverseList(content, sorted, selectedRecordKey, viewRecord, categories, {
      size: universeListSize,
      expanded: (size) => {
        universeListSize = size;
      },
    });
  } else {
    if (!universeMap) {
      const host = element("div", "", "universe-map-view");
      host.setAttribute("role", "group");
      host.setAttribute("aria-label", "Universe 연결 지도");
      host.tabIndex = 0;
      universeMap = {
        host,
        ...universeMapUi.mountUniverseMap(host, universeView, viewRecord, () => {
          universeView.dimension = "2d";
          universeView.rotate = false;
          const message = pick("universe-map-status");
          message.textContent = "이 브라우저에서 3D를 열 수 없어 2D 지도로 전환했습니다.";
          message.hidden = false;
          render();
        }),
      };
    }
    universeMap.host.hidden = false;
    content.append(universeMap.host);
    universeMap.update(sorted, graph, selectedRecordKey);
  }
  const selected = groups.get(selectedRecordKey) ?? graph.nodes.get(selectedRecordKey);
  if (!selected) return closePanel();
  const restoreFocus = preview.contains(document.activeElement);
  heading.textContent = "연결 상세";
  preview.replaceChildren(
    universeUi.renderUniverseDetail(selected, graph, {
      workspace: id,
      anchor,
      select: viewRecord,
      categories,
      collect: collectEvidence,
      createRelation: (node) => createUniverseRelationButton(node, graph),
      editRelation: (key) => {
        const row = keys.get("universe_relation:" + key);
        const fields = [{ name: "note", label: "관계 메모", max: universeData.RELATION_NOTE_MAX }];
        if (active.canManageUniverseRelations)
          fields.unshift(
            {
              name: "type",
              label: "연결 유형",
              options: universeData.relationLabels,
              value: row?.value?.relation_type,
            },
            {
              name: "swap",
              label: "연결 방향",
              options: { keep: "현재 방향 유지", swap: "시작과 끝 바꾸기" },
              value: "keep",
            },
          );
        return universeEditButton(
          row,
          active.canManageUniverseRelations ? "관계 편집" : "관계 메모 편집",
          fields,
          true,
        );
      },
    }),
  );
  preview.hidden = false;
  showPanel();
  if (restoreFocus) heading.focus();
}

function universeEditButton(row, title, fields, canDelete = false) {
  if (!row?.edit || active.schema !== 20) return null;
  const trigger = element("button", title, "quiet");
  trigger.type = "button";
  trigger.onclick = () => {
    let submitted;
    openUniverseEdit({
      host: journal,
      title,
      fields: fields.map((field) => ({ ...field, value: field.value ?? row.value[field.name] })),
      trigger,
      canDelete,
      send: (payload) => {
        submitted = payload.values;
        return request("/universe-edit", { ...payload, edit: row.edit });
      },
      saved: async (action, result) => {
        if (action === "edit" && result?.key && submitted?.type)
          setRelationHistory({
            key: result.key,
            rev: result.rev,
            before: { type: row.value.relation_type, note: row.value.note, swap: submitted.swap },
            after: submitted,
          });
        if (result?.undo && restoreRelationButton) {
          if (relationHistory?.key === row.key) setRelationHistory(undefined);
          universeRelationUndo = {
            action: "restore-relation",
            edit: result.undo,
            values: {},
            opId: crypto.randomUUID(),
            editedAt: new Date().toISOString(),
          };
          restoreRelationButton.hidden = false;
        }
        const loaded = await reloadWorkspace();
        status.textContent = loaded
          ? action === "delete-relation"
            ? "연결을 삭제했습니다."
            : "변경 내용을 저장했습니다."
          : "저장했습니다. 새로고침으로 확인해 주세요.";
      },
      recover,
    });
  };
  return trigger;
}

function render() {
  if (!complete || !active || inlineEditor()) return;
  if (fromSearch) searchNavigation?.renderTrail(searchTrail);
  const categories = new Map(records("category").map(({ value }) => [value.id, value]));
  if (hasCalendar) {
    const cards = new Map(records("knowledge_card").map((row) => [row.value.id, row]));
    boardCardLinks = new Map();
    for (const { value } of records("knowledge_card_source")) {
      const card = cards.get(value.card_id);
      if (!card) continue;
      if (!boardCardLinks.has(value.source_id)) boardCardLinks.set(value.source_id, []);
      boardCardLinks.get(value.source_id).push(card);
    }
  }
  if (addEntryButton) addEntryButton.hidden = active?.schema !== 20;
  if (planningButton) planningButton.hidden = !active.canPlanJournal;
  scheduleCurrentRepeats();
  if (createKnowledge) createKnowledge.hidden = !active.canPlanJournal;
  if (addWorkButton) addWorkButton.hidden = active?.schema !== 20;
  if (categoryButton) categoryButton.hidden = active.schema !== 20 || !categories.size;
  content.className = `journal-${view}`;
  for (const link of journal.querySelectorAll("[data-view-link]")) {
    const target = new URL(link.href);
    if (contextHost && link.hasAttribute("data-web-back")) target.pathname = "/app/" + id + "/" + boardMode;
    target.searchParams.set("date", selectedDate());
    if (["important", "summary", "search", "export", "cabinet"].includes(link.dataset.viewLink)) {
      if ((hasCalendar ? view : boardMode) === "day") target.searchParams.set("board", "day");
      else target.searchParams.delete("board");
    }
    link.href = target.pathname + target.search;
  }
  renderBoardContext(categories);
  if (view === "insights") {
    progressPanel ??= mountProgressSummary(content, {
      date: selectedDate(),
      today: localDate(),
      download: downloadMarkdown,
      space: id,
    });
    progressPanel.update([...keys.values()]);
    return;
  }
  if (view === "export") {
    exportForm ??= mountJournalExport(content, selectedDate(), () => ({
      rows: [...keys.values()],
      workspace: currentSpaceLook().name,
    }));
    exportForm.updateCategories(categories);
    return;
  }
  if (view === "summary") {
    const week = days();
    pick("period-range").textContent =
      `${week[0].slice(0, 4)}. ${shortDate(week[0])} – ${shortDate(week[6])}`;
    journal.querySelector('[data-summary-tab="weekly"]').setAttribute("aria-current", "page");
    summaryPanel ??= mountWeeklySummary(content, {
      request,
      recover,
      reload: reloadWorkspace,
      applyRecord: applyWorkspaceRow,
    });
    summaryPanel.update(selectedDate(), [...keys.values()], active.schema === 20);
    return;
  }
  if (view === "settings") {
    workspaceSettings ??= mountWorkspaceSettings(content, {
      request,
      recover,
      reload: reloadWorkspace,
      applyRecord: applyWorkspaceRow,
      onDeleted: () => {
        sessionEvents?.postMessage({ type: "space-removed", id });
        reset();
        location.replace("/spaces?notice=space-removed");
      },
    });
    const row = records("app_meta")[0];
    workspaceSettings.update({
      look: row?.value.look ?? active,
      holiday: row?.value.holiday ?? { krEnabled: true, off: [], company: [] },
      rev: row?.rev ?? null,
      edit: row?.edit ?? null,
      writable: active.schema === 20 && (!row || Boolean(row.edit)),
    });
    if (active.canReorderCategories && syncHead !== undefined) {
      categoryOrder ??= mountCategoryOrder(pick("category-order"), {
        send: (payload) => request("/category-order", payload),
        reload: reloadWorkspace,
        recover,
      });
      categoryOrder.update(records("category"), syncHead);
    }
    if (active.canChangeCategoryLifecycle && syncHead !== undefined) {
      categoryLifecycle ??= mountCategoryLifecycle(pick("category-lifecycle"), {
        send: (payload) => request("/category-lifecycle", payload),
        reload: reloadWorkspace,
        recover,
        today: localDate,
      });
      const open = new Set(
        records("category_period")
          .filter(({ value }) => value.end_date === null)
          .map(({ value }) => value.category_id),
      );
      const occupied = new Set([...keys.values()].flatMap(({ value }) => value?.categoryIds ?? []));
      categoryLifecycle.update(
        records("category").map(({ key, value }) => ({
          key,
          name: value.name,
          color: value.color,
          order: value.sort_order,
          active: open.has(value.id),
          empty: !occupied.has(value.id),
        })),
        syncHead,
      );
    }
    if (active.canManageTags && syncHead !== undefined) {
      tagManagement ??= mountTagManagement(pick("tag-management"), {
        send: (payload) => request("/tags", payload),
        reload: reloadWorkspace,
        recover,
      });
      const counts = new Map();
      for (const { value } of records("category_tag"))
        counts.set(value.tag_id, (counts.get(value.tag_id) ?? 0) + 1);
      tagManagement.update(
        tagRows().map(({ key, value }) => ({
          key,
          name: value.name,
          order: value.sort_order,
          links: counts.get(value.id) ?? 0,
        })),
        syncHead,
      );
    }
    return;
  }
  const items = records("entry_item")
    .filter(({ value }) => typeof value.date === "string")
    .sort(itemSort);
  if (importantCount) {
    const badge = importantBadge(
      items
        .filter(({ value }) => value.flagged)
        .map(({ value }) => ({ date: value.date, dueDate: value.due_date })),
      localDate(),
    );
    importantCount.hidden = badge.label === null;
    importantCount.textContent = badge.label ?? "";
    importantCount.dataset.late = String(badge.late);
    if (badge.late)
      importantCount.parentElement.setAttribute(
        "aria-description",
        "지난 업무 또는 마감이 지난 업무가 있습니다.",
      );
    else importantCount.parentElement.removeAttribute("aria-description");
  }
  boardDrag?.cancelDrag();
  content.replaceChildren();
  if (view === "more") return renderMore();
  updateWorkFilter(categories);
  if (view === "cabinet") return showCabinet(categories);
  if (view === "search") return renderSearch(categories);
  if (view === "universe") return renderUniverse(categories);
  if (view === "knowledge") {
    const row = keys.get("knowledge_card:" + knowledgeKey);
    const works = row
      ? records("knowledge_card_category")
          .filter(({ value }) => value.card_id === row.value.id)
          .map(({ value }) => categories.get(value.category_id)?.name)
      : [];
    const heading = searchUi.renderKnowledgeCard(content, row, works);
    if (heading)
      universeUi.renderCardSources(
        heading.parentElement,
        currentUniverse(),
        knowledgeKey,
        id,
        selectedDate(),
        categories,
      );
    if (heading && knowledgeKey) {
      const collect = element("button", "근거 묶음에 담기", "quiet");
      collect.type = "button";
      collect.onclick = () => collectEvidence(knowledgeKey);
      heading.after(collect);
      const limits = universeData.CARD_LIMITS;
      const edit = universeEditButton(row, "지식 카드 편집", [
        { name: "title", label: "제목", max: limits.title, singleLine: true },
        { name: "summary", label: "요약", max: limits.summary },
        { name: "conditions", label: "적용 조건", max: limits.conditions },
        { name: "body", label: "본문", max: limits.body },
        { name: "status", label: "상태", options: searchUi.cardStatuses },
      ]);
      if (edit) collect.after(edit);
      if (active.canPlanJournal) {
        const sources = element("button", "출처·관련 업무 관리", "quiet");
        sources.type = "button";
        sources.onclick = () => void manageKnowledge(sources, knowledgeKey);
        (edit ?? collect).after(sources);
      }
    }
    if (heading && knowledgeKey !== focusedKnowledge) {
      heading.focus();
      focusedKnowledge = knowledgeKey;
    }
    return;
  }

  const week = days();
  const start = week[0];
  const end = week[6];
  const date = selectedDate();
  const inWeek = (day) => day >= start && day <= end;
  pick("period-range").textContent =
    view === "day"
      ? dayFormat.format(new Date(date + "T00:00:00Z"))
      : `${start.slice(0, 4)}. ${shortDate(start)} – ${shortDate(end)}`;
  if (view === "important") {
    renderImportant(items, categories, start, end);
    renderRecordPanel(categories);
    return;
  }
  if (view === "notes") {
    const week = weekId();
    const row = records("week_note").find(({ value }) => value.week_id === week);
    const note = row?.value;
    const editing = memoEditing(row, week);
    const oldMemos = records("day_memo")
      .map(({ value }) => value)
      .filter(({ date, text }) => inWeek(date) && text)
      .sort((a, b) => a.date.localeCompare(b.date));
    const { images, imageFormats } = memoImageAssets(
      records("note_asset").filter(({ value }) => value.weekId === week),
    );
    currentNoteMarkdown = noteMarkdown(week, note, oldMemos);
    notesDownload.disabled = !currentNoteMarkdown;
    const related = memoRecords(week, categories);
    content.append(
      ...(editing?.tools ?? []),
      memoExportControls(week + " 주간 메모", note, oldMemos, images, related, status),
      renderNotes(week, note, oldMemos, images, related, { canvas: true, editing, imageFormats }),
    );
    if (location.hash.startsWith("#memo-")) {
      const target = [...content.querySelectorAll(".note-card[id]")].find(
        ({ id }) => "#" + encodeURIComponent(id) === location.hash,
      );
      if (target) {
        if (fromSearch) target.classList.add("search-origin");
        if (focusedMemo !== location.hash + week) {
          focusedMemo = location.hash + week;
          target.focus();
          target.scrollIntoView({ block: "start" });
        }
      }
    }
    return;
  }
  if (view === "kanban") {
    destinationsByRecord.clear();
    renderKanban(items, categories, inWeek);
    renderRecordPanel(categories);
    return;
  }

  const tagsByWork = new Map();
  if (tagFilter) {
    const tags = tagRows().map(({ value }) => value);
    const links = records("category_tag").map(({ value }) => value);
    const rank = new Map(tags.map(({ id, name }, index) => [id, { index, name }]));
    for (const { category_id, tag_id } of links) {
      const tag = rank.get(tag_id);
      if (!tag) continue;
      if (!tagsByWork.has(category_id)) tagsByWork.set(category_id, []);
      tagsByWork.get(category_id).push(tag);
    }
    for (const [id, values] of tagsByWork)
      tagsByWork.set(
        id,
        values.sort((a, b) => a.index - b.index).map(({ name }) => name),
      );
    tagFilter.update(active.tagFilterScope, tags, links);
  }
  const openedCategory = fromOriginalLink
    ? keys.get("entry_item:" + selectedRecordKey)?.value.category_id
    : undefined;
  const weekly = items.filter(
    ({ value }) =>
      inWeek(value.date) &&
      (value.category_id === openedCategory || (tagFilter?.matches(value.category_id) ?? true)),
  );
  const memos = new Map(records("day_memo").map(({ value }) => [value.date, value.text]));
  const groups = groupByWork(weekly, categories, start, end);
  const writable = new Map(
    active.schema === 20 ? entryCategories(start).map(({ key, value }) => [value.id, key]) : [],
  );
  const marks = calendar.calendarMarks(
    start,
    end,
    records("app_meta")[0]?.value.holiday,
    records("day_mark").map(({ value }) => value),
  );
  renderDayMarkTools(marks.get(date), date);
  updateRecordedOnly(groups, date);
  if (view === "week" && matchMedia("(min-width:640px)").matches) {
    renderWeekGrid(week, groups, memos, writable, marks, tagsByWork);
  } else renderDayList(week, groups, memos.get(date), writable, marks, tagsByWork);
  const daily = element("div", "", "board-records");
  daily.append(...content.childNodes);
  const memo = boardMemo(categories);
  content.append(daily, view === "day" ? mountDayMemoWidth(memo) : memo);
  if (moveModeButton) moveModeButton.hidden = !content.querySelector("[data-board-grip]");
  if (fromSearch && view === "day" && location.hash === "#day-memo") {
    const memo = pick("day-memo");
    if (memo) {
      memo.classList.add("search-origin");
      if (focusedMemo !== date) {
        focusedMemo = date;
        memo.focus();
        memo.scrollIntoView({ block: "start" });
      }
    }
  }
  renderRecordPanel(categories);
}

// U4: 더 보기 = 기록 / 자료 / 설정 / 정보 묶음 + 아이콘
const moreGroups = [
  [
    "기록",
    [
      ["important", "star", "중요 업무"],
      ["summary", "summary", "요약"],
      ["notes", "note", "주간 메모"],
      ["export", "export", "내보내기"],
    ],
  ],
  [
    "탐색",
    [
      ["search", "search", "검색"],
      ["cabinet", "folder", "Cabi.NET"],
      ["universe", "universe", "Universe"],
    ],
  ],
  [
    "설정",
    [
      ["settings", "gear", "워크스페이스 설정"],
      ["/spaces", "space", "워크스페이스 관리"],
      ["/settings/account", "account", "계정 설정"],
      ["/settings/web", "gear", "웹 설정"],
    ],
  ],
];

let adminAccess;
function hasAdminAccess() {
  adminAccess ??= fetch("/api/account")
    .then((response) => (response.ok ? response.json() : null))
    .then(
      (info) => info?.usage?.admin === true,
      () => false,
    );
  return adminAccess;
}

function renderMore() {
  const wrap = element("div", "", "journal-more-groups");
  const source = new Map(moreGroups.flatMap(([, items]) => items).map((item) => [item[0], item]));
  const desktop = [
    ["자료", ["notes", "cabinet", "export"]],
    ["보기", ["important", "search", "summary", "universe"]],
    ["공간", ["/spaces", "settings", "/settings/web"]],
    ["계정", ["/settings/account"]],
  ].map(([heading, targets]) => [heading, targets.map((target) => source.get(target))]);
  // WJB-26121101 A10: 폭과 관계없이 같은 묶음(gpt-26120702 #13 자료·보기·공간·계정) — 좁은 화면은 한 열
  const groups = desktop;
  for (const [heading, items] of groups) {
    const group = element("section", "", "journal-more-group");
    const title = element("h2", heading);
    title.id = "more-" + heading;
    group.setAttribute("aria-labelledby", title.id);
    const list = element("ul", "", "journal-more-list");
    for (const [target, icon, label] of items) {
      const item = element("li");
      const link = element("a");
      link.href = target.startsWith("/") ? target : `/app/${id}/${target}?date=${selectedDate()}`;
      if (target === "cabinet") {
        link.target = "_blank";
        link.rel = "noopener";
      }
      link.insertAdjacentHTML("beforeend", iconLabel(icon, label));
      item.append(link);
      list.append(item);
    }
    if (heading === "계정") {
      void hasAdminAccess().then((allowed) => {
        if (!allowed || !list.isConnected) return;
        const item = element("li");
        const link = element("a", "", "nav-admin");
        link.href = "/settings/admin";
        link.insertAdjacentHTML("beforeend", iconLabel("shield", "관리"));
        item.append(link);
        list.append(item);
      });
    }
    group.append(title, list);
    wrap.append(group);
  }
  content.append(wrap);
}

function startKanbanMove(item, to, focus = true) {
  if (pendingKanbanMove || changingStatus || draft || loading) return;
  return saveKanbanMove({
    payload: { to, edit: item.edit, opId: crypto.randomUUID() },
    key: item.key,
    focus,
  });
}

async function saveKanbanMove(attempt) {
  if (changingStatus || draft || loading) return;
  const started = generation;
  pendingKanbanMove = attempt;
  changingStatus = true;
  kanbanMoveRetry.hidden = true;
  status.textContent = "카드를 이동하는 중입니다.";
  try {
    await request("/move", attempt.payload);
    if (started !== generation) return;
    pendingKanbanMove = undefined;
    selectedKanbanSection = attempt.payload.to;
    discardPanelSelection();
    changingStatus = false;
    if (await reloadWorkspace()) {
      const moved = content.querySelector(`[data-record-key="${attempt.key}"]`);
      if (attempt.focus) {
        if (moved) moved.focus({ preventScroll: true });
        else focusKanbanSection(attempt.payload.to);
      }
      status.textContent = "카드를 이동했습니다.";
    }
  } catch (error) {
    if (started !== generation) return;
    if (error.status === 401 || error.status === 404) return recover(error);
    if (error.status < 500) pendingKanbanMove = undefined;
    toneStatus(
      status,
      error.message === "SPACE_LIMIT"
        ? "저장 한도에 도달해 카드를 이동할 수 없습니다."
        : ["ENTRY_CONFLICT", "SPACE_CHANGED"].includes(error.message)
          ? "카드나 섹션이 바뀌었습니다. 새로고침 후 다시 이동해 주세요."
          : error.message === "READ_ONLY"
            ? "지금은 카드를 읽기만 할 수 있습니다."
            : pendingKanbanMove
              ? "이동을 확인하지 못했습니다. 같은 요청을 다시 시도할 수 있습니다."
              : "카드를 이동하지 못했습니다.",
    );
    const panelStatus = pick("record-panel-status");
    if (panelStatus) panelStatus.textContent = status.textContent;
    kanbanMoveRetry.hidden = !pendingKanbanMove;
    if (pendingKanbanMove) {
      if (dialog.open && dialog.matches(":modal")) {
        const retry = element("button", "같은 이동 다시 시도", "quiet");
        retry.type = "button";
        retry.addEventListener("click", () => {
          retry.remove();
          saveKanbanMove(attempt);
        });
        panelStatus?.after(retry);
        retry.focus();
      } else kanbanMoveRetry.focus();
    }
  } finally {
    if (started === generation) changingStatus = false;
  }
}
kanbanMoveRetry?.addEventListener("click", () => {
  if (pendingKanbanMove) saveKanbanMove(pendingKanbanMove);
});

function moveControls(item, destinations) {
  const actions = element("div", "", "actions card-move");
  const select = element("select");
  const marker = element("option", "이동할 섹션");
  marker.value = "";
  select.append(marker);
  select.setAttribute("aria-label", "이동할 섹션 " + item.value.text.slice(0, 40));
  for (const [key, title] of destinations) {
    const option = element("option", title);
    option.value = key;
    select.append(option);
  }
  const button = element("button", "이동", "quiet");
  button.type = "button";
  button.disabled = true;
  select.addEventListener("change", () => {
    button.disabled = !select.value;
  });
  button.addEventListener("click", async () => {
    if (!select.value || pendingKanbanMove) return;
    select.disabled = button.disabled = true;
    const attempt = startKanbanMove(item, select.value);
    if (attempt) await attempt;
    select.disabled = false;
    button.disabled = !select.value;
  });
  actions.append(select, button);
  return actions;
}

function showPanel() {
  if (transferDialog?.open) return;
  const modal = journal.dataset.layout === "single";
  if (dialog.open && dialog.matches(":modal") !== modal) {
    const focused = dialog.contains(document.activeElement) ? document.activeElement : null;
    dialog.close();
    if (modal) dialog.showModal();
    else dialog.show();
    focused?.focus();
  } else if (!dialog.open) {
    if (modal) dialog.showModal();
    else dialog.show();
  }
  dialog.closest(".journal-columns").classList.add("has-detail");
  if (restoreRelationButton) {
    if (modal) preview.before(restoreRelationButton, relationHistoryHost);
    else pick("universe-map-tools").append(restoreRelationButton, relationHistoryHost);
  }
  universeMap?.refresh();
}

function closePanel() {
  cabiPreview?.destroy();
  cabiPreview = null;
  if (dialog.open) dialog.close();
  dialog.closest(".journal-columns").classList.remove("has-detail");
  if (restoreRelationButton) pick("universe-map-tools").append(restoreRelationButton, relationHistoryHost);
  preview.replaceChildren();
  preview.hidden = true;
  universeMap?.refresh();
}

/* U3: 옮기기·정리 작업은 펼침 메뉴로 묶는다(주 작업 = 기록 편집·완료) */
function recordMoreMenu(buttons) {
  const menu = element("details", "", "record-more");
  const summary = element("summary", "옮기기·정리");
  const list = element("div", "", "web-popover record-more-list");
  list.setAttribute("role", "group");
  list.setAttribute("aria-label", "옮기기·정리");
  for (const button of buttons) {
    button.classList.add("record-more-item");
    button.addEventListener("click", () => menu.removeAttribute("open"));
  }
  list.append(...buttons);
  menu.append(summary, list);
  return menu;
}

function recordStateButtons(item) {
  const { value } = item;
  const done = !value.flagged && Boolean(value.flag_done_at);
  const actions = done
    ? [["reopen", "완료 취소"]]
    : [
        ["complete", "완료"],
        [
          value.flagged ? "clear-important" : "mark-important",
          value.flagged ? "중요 표시 해제" : "중요로 표시",
        ],
      ];
  return actions.map(([action, label]) => {
    const button = element("button", label, `quiet record-state-${action}`);
    button.type = "button";
    button.addEventListener("click", () => saveRecordState(item, action));
    return button;
  });
}

async function saveRecordState(item, action) {
  if (changingStatus || draft || loading) return;
  if (entryStateAttempt?.key !== item.key || entryStateAttempt.payload.action !== action) {
    entryStateAttempt = {
      key: item.key,
      payload: { action, edit: item.edit, opId: crypto.randomUUID(), editedAt: new Date().toISOString() },
    };
  }
  const started = generation;
  const panelStatus = pick("record-panel-status");
  const controls = [...preview.querySelectorAll(".record-panel-actions :is(button,select):not(:disabled)")];
  changingStatus = true;
  controls.forEach((control) => {
    control.disabled = true;
  });
  panelStatus.textContent = "상태를 저장하는 중입니다.";
  try {
    const saved = await request("/state", entryStateAttempt.payload);
    if (started !== generation) return;
    entryHistory?.remember(saved.history);
    entryStateAttempt = undefined;
    if (view === "kanban" && (action === "complete" || action === "reopen"))
      selectedKanbanSection = action === "complete" ? "done" : "todo";
    changingStatus = false;
    dirty = true;
    if (await load()) {
      const message = {
        "mark-important": "중요로 표시했습니다.",
        "clear-important": "중요 표시를 해제했습니다.",
        complete: "완료했습니다.",
        reopen: "완료를 취소했습니다.",
      }[action];
      const nextStatus = pick("record-panel-status");
      if (nextStatus) nextStatus.textContent = message;
      if (dialog.open) heading.focus();
    }
  } catch (error) {
    if (started !== generation) return;
    if (error.status === 401 || error.status === 404) return recover(error);
    if (error.status < 500) entryStateAttempt = undefined;
    if (["ENTRY_CONFLICT", "SPACE_CHANGED"].includes(error.message)) {
      changingStatus = false;
      const loaded = await load(true);
      const message = loaded
        ? "다른 기기에서 상태가 바뀌었습니다. 최신 기록을 확인해 주세요."
        : "상태를 저장하지 못했습니다. 새로고침으로 최신 기록을 확인해 주세요.";
      toneStatus(pick("record-panel-status") ?? status, message, loaded ? "warn" : "error");
      if (loaded && dialog.open) heading.focus();
    } else {
      toneStatus(
        panelStatus,
        error.message === "READ_ONLY"
          ? "지금은 이 기록을 읽기만 할 수 있습니다."
          : error.message === "SPACE_LIMIT"
            ? "저장 한도에 도달했습니다."
            : "저장을 확인하지 못했습니다. 다시 시도할 수 있습니다.",
      );
    }
  } finally {
    if (started === generation) changingStatus = false;
    controls.forEach((control) => {
      control.disabled = false;
    });
  }
}

function renderRecordPanel(categories, query) {
  if (
    transferDialog?.open ||
    structureDialog?.open ||
    bulkDialog?.open ||
    kanbanSectionDialog?.open ||
    kanbanCardDialog?.open
  )
    return;
  if (draft || changingStatus) {
    if (!inlineEditor()) showPanel();
    return;
  }
  const item = keys.get("entry_item:" + selectedRecordKey);
  if (!item) {
    closePanel();
    return;
  }
  const category = workCategory(categories, item.value.category_id);
  heading.textContent = "기록 상세";
  const meta = element("p", `${category.name} · ${item.value.date}`, "record-meta");
  const actions = element("div", "", "actions record-panel-actions");
  const collect = element("button", "근거 묶음에 담기", "quiet");
  collect.type = "button";
  collect.onclick = () => collectEvidence(item.key);
  actions.append(collect);
  if (["search", "important"].includes(view)) {
    const source = element("a", "원래 날짜에서 열기", "journal-tool-link");
    const matched = view === "search" && searchHits.find(({ recordKey }) => recordKey === item.key);
    source.href = matched ? matched.href : recordSource(item, categories).href;
    if (matched) source.addEventListener("click", () => rememberSearchTrail());
    actions.append(source);
  }
  if (editable(item)) {
    const edit = element("button", "기록 편집", "primary");
    edit.type = "button";
    edit.addEventListener("click", () => openEditor(item, category.name));
    actions.append(edit, ...recordStateButtons(item));
    const more = [];
    if (entryStructure && active.canOrganizeEntries && syncHead !== undefined) {
      const organize = element("button", "기록 정리", "quiet");
      organize.type = "button";
      organize.addEventListener("click", () => {
        if (!changingStatus && !draft && !loading) entryStructure.open(item.key);
      });
      more.push(organize);
    }
    if (entryBulk && (active.canUseBoardTools || active.canManageKanban) && syncHead !== undefined) {
      const bulk = element("button", "일괄 상태 변경", "quiet");
      bulk.type = "button";
      bulk.addEventListener("click", () => {
        if (!changingStatus && !draft && !loading) entryBulk.open(item.key);
      });
      more.push(bulk);
    }
    if (entryTransfer && active.canTransferEntries && syncHead !== undefined) {
      for (const [mode, label] of [
        ["move", "다른 날짜로 옮기기"],
        ["copy", "날짜 지정 복제"],
      ]) {
        const button = element("button", label, "quiet");
        button.type = "button";
        button.addEventListener("click", () => {
          if (!changingStatus && !draft && !loading) entryTransfer.open(item.key, mode);
        });
        more.push(button);
      }
    }
    if (more.length) actions.append(recordMoreMenu(more));
    const destinations = destinationsByRecord.get(item.key);
    if (destinations?.length) actions.append(moveControls(item, destinations));
  }
  const message = element("p", "", "status");
  message.id = "record-panel-status";
  message.setAttribute("role", "status");
  const restoreFocus = preview.contains(document.activeElement);
  preview.replaceChildren(meta, formatRecord(item, query, true), actions, message);
  prependModalSearchTrail();
  if (view === "kanban" && active.canManageKanban) preview.append(kanbanHistory(item.value.id));
  const cards = (boardCardLinks.get(item.value.id) ?? []).map(({ key, value }) => ({
    title: value.title,
    href: `/app/${id}/knowledge?date=${item.value.date}&card=${key}`,
  }));
  const relatedCards = renderRelatedList("관련 지식 카드", cards);
  if (relatedCards) preview.append(relatedCards);
  const related = linkedMaterials(item.value.id);
  if (related) preview.append(related);
  preview.hidden = false;
  showPanel();
  if (restoreFocus) heading.focus();
}

function kanbanHistory(itemId) {
  const history = records("item_status_log")
    .filter(({ value }) => value.item_id === itemId && typeof value.changed_at === "string")
    .sort((a, b) => b.value.changed_at.localeCompare(a.value.changed_at))
    .slice(0, 20);
  const panel = element("details", "", "kanban-history");
  panel.append(element("summary", "상태 변경 이력"));
  if (!history.length) panel.append(element("p", "기록된 상태 변경이 없습니다.", "record-meta"));
  else {
    const format = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" });
    const list = element("ol");
    for (const { value } of history) {
      const row = element("li");
      const changed = new Date(value.changed_at);
      const timestamp = Number.isFinite(changed.getTime()) ? format.format(changed) : value.changed_at;
      row.append(
        element("span", `${value.from_name ?? ""} → ${value.to_name ?? ""}`),
        element("small", timestamp, "record-meta"),
      );
      list.append(row);
    }
    panel.append(list);
  }
  return panel;
}

function linkedMaterials(entryId) {
  if (!entryId) return null;
  const links = [];
  for (const { value } of records("note_entry_link")) {
    if (value.entry_id !== entryId || !value.box_id) continue;
    const date = mondayOfWeek(value.note_week_id);
    if (!date) continue;
    links.push({
      title: "주간 메모 열기",
      detail: date + " 주간",
      href: `/app/${id}/notes?date=${date}#${encodeURIComponent(noteAnchor(value.box_id))}`,
    });
  }
  const materials = new Map(records("cabinet_item").map((row) => [row.value.id, row]));
  for (const { value } of records("cabinet_link")) {
    if (value.entry_id !== entryId) continue;
    const item = materials.get(value.item_id);
    if (!item) continue;
    const params = new URLSearchParams({ date: selectedDate(), material: item.key });
    links.push({
      title: item.value.title || "자료 열기",
      detail: item.value.kind === "folder" ? "Cabi.NET 폴더" : "Cabi.NET 링크",
      href: `/app/${id}/cabinet?${params}`,
    });
  }
  return renderRelatedList("연결 자료", links);
}

function viewRecord(key) {
  if (selectedRecordKey === key && dialog.open) return heading.focus();
  if (!canLeaveRecord()) return;
  closeEditor();
  const first = !selectedRecordKey;
  selectedRecordKey = key;
  updateAddress(first);
  render();
  heading.focus();
}

function warnBeforeLeaving(event) {
  event.preventDefault();
  event.returnValue = "";
}

function editorChanges() {
  const changes = {};
  if (textInput.value !== draft.original.text) changes.text = textInput.value.trim();
  if (startTimeInput.value !== draft.original.startTime) changes.startTime = startTimeInput.value || null;
  if (dueDateInput.value !== draft.original.dueDate) changes.dueDate = dueDateInput.value || null;
  return changes;
}

const changed = () => draft && Object.keys(editorChanges()).length > 0;

function syncDraftControls() {
  editor.querySelector('[type="submit"]').disabled = Boolean(draft?.conflict || textInput.disabled);
  for (const button of timingButtons)
    button.disabled = textInput.disabled || !pick(button.dataset.clearField).value;
  if (changed()) addEventListener("beforeunload", warnBeforeLeaving);
  else removeEventListener("beforeunload", warnBeforeLeaving);
}

function canLeaveRecord() {
  return (
    (summaryPanel?.canLeave() ?? true) &&
    (workspaceSettings?.canLeave() ?? true) &&
    !changingStatus &&
    !textInput.disabled &&
    (!changed() || confirm("저장하지 않은 편집을 버릴까요?"))
  );
}

function discardPanelSelection() {
  const previous = selectedRecordKey;
  closeEditor();
  closePanel();
  selectedRecordKey = null;
  if (previous)
    content.querySelector(`[data-record-key="${previous}"]`)?.setAttribute("aria-pressed", "false");
  updateAddress();
}

function dismissRecord() {
  if (!canLeaveRecord()) return;
  const previous = draft?.key ?? selectedRecordKey;
  closeEditor();
  if (hasRecordPanel && selectedRecordKey && history.state?.recordOpened) {
    history.back();
    return;
  }
  discardPanelSelection();
  if (previous) focusRecord(previous);
}

function changeDate(date) {
  if (!date || (universePeriod && date < "0100-01-01") || !canLeaveRecord()) return false;
  dateInput.value = date;
  if (universePeriod) universeListSize = 40;
  if (core || view === "important" || universePeriod) discardPanelSelection();
  else updateAddress();
  render();
  return true;
}

function openEditor(item, category, cell) {
  if (draft || changingStatus) return;
  editorContext.textContent = category ? `${category} · ${item.value.date}` : "";
  editorContext.hidden = !category;
  textInput.value = item.value.text;
  startTimeInput.value = item.value.start_time ?? "";
  dueDateInput.value = item.value.due_date ?? "";
  draft = {
    edit: item.edit,
    key: item.key,
    original: { text: textInput.value, startTime: startTimeInput.value, dueDate: dueDateInput.value },
    payload: null,
  };
  syncDraftControls();
  editorStatus.textContent = "";
  heading.textContent = "기록 편집";
  preview.hidden = true;
  editor.hidden = false;
  if (view === "search") tools.inert = true;
  if (cell && matchMedia("(min-width:640px)").matches) {
    if (dialog.open) closePanel();
    cell.append(editor);
    editor.classList.add("board-inline-editor");
  } else showPanel();
  textInput.focus();
}
function closeEditor() {
  if (inlineEditor()) {
    editorHome.append(editor);
    editor.classList.remove("board-inline-editor");
  }
  draft = null;
  composing = false;
  textInput.value = "";
  startTimeInput.value = "";
  dueDateInput.value = "";
  editor.hidden = true;
  if (view === "search") tools.inert = false;
  removeEventListener("beforeunload", warnBeforeLeaving);
  editorStatus.textContent = "";
}
let composing = false;
textInput.addEventListener("compositionstart", () => {
  composing = true;
});
textInput.addEventListener("compositionend", () => {
  composing = false;
});
editor.addEventListener("input", syncDraftControls);
textInput.addEventListener("keydown", (event) => {
  if (composing || event.isComposing || !inlineEditor() || textInput.disabled) return;
  if (event.key === "Escape" && canLeaveRecord()) {
    event.preventDefault();
    const key = draft.key;
    closeEditor();
    render();
    focusRecord(key);
  }
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    editor.requestSubmit();
  }
});
for (const button of timingButtons) {
  button.addEventListener("click", () => {
    const input = pick(button.dataset.clearField);
    input.value = "";
    syncDraftControls();
    input.focus();
  });
}
async function compareRecord(current) {
  editorStatus.replaceChildren(element("p", "다른 기기에서 수정했습니다. 최신 기록을 확인하는 중입니다."));
  const snapshot = { records: new Map(keys), cursor };
  try {
    await sync(generation, snapshot);
    if (draft !== current) return;
    const latest = snapshot.records.get("entry_item:" + current.key);
    if (!editable(latest) || !latest.value) {
      editorStatus.textContent = "이 기록을 더 이상 편집할 수 없습니다. 입력한 본문을 복사한 뒤 닫아 주세요.";
      return;
    }
    editorStatus.replaceChildren(
      element("strong", "다른 기기에서 수정한 기록"),
      element("p", latest.value.text),
      element(
        "small",
        `시작 ${latest.value.start_time ?? "미지정"} · 마감 ${latest.value.due_date ?? "미지정"}`,
      ),
    );
    const again = element("button", "내 입력으로 다시 편집", "quiet");
    again.type = "button";
    again.onclick = () => {
      const changes = editorChanges();
      current.edit = latest.edit;
      current.payload = null;
      current.conflict = false;
      current.original = {
        text: latest.value.text,
        startTime: latest.value.start_time ?? "",
        dueDate: latest.value.due_date ?? "",
      };
      if (!Object.hasOwn(changes, "text")) textInput.value = current.original.text;
      if (!Object.hasOwn(changes, "startTime")) startTimeInput.value = current.original.startTime;
      if (!Object.hasOwn(changes, "dueDate")) dueDateInput.value = current.original.dueDate;
      editorStatus.textContent = "저장할 내용을 확인해 주세요.";
      syncDraftControls();
      textInput.focus();
    };
    const server = element("button", "최신 기록 보기", "quiet");
    server.type = "button";
    server.onclick = async () => {
      closeEditor();
      dirty = true;
      await load(true);
      render();
    };
    editorStatus.append(again, server);
  } catch (error) {
    if (draft !== current) return;
    if (error.status === 401 || error.status === 404) return recover(error);
    const retry = element("button", "최신 기록 다시 확인", "quiet");
    retry.type = "button";
    retry.onclick = () => compareRecord(current);
    editorStatus.replaceChildren(retry);
  }
}
editor.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!draft || composing || textInput.disabled || draft.conflict) return;
  const current = draft;
  const changes = editorChanges();
  if (!Object.keys(changes).length) {
    closeEditor();
    render();
    heading.focus();
    return;
  }
  if (changes.text !== undefined && (!changes.text || [...changes.text].length > 2000)) {
    editorStatus.textContent = "기록은 1~2000자로 입력해 주세요.";
    return;
  }
  const previous = current.payload;
  if (!previous || ["text", "startTime", "dueDate"].some((field) => changes[field] !== previous[field]))
    current.payload = {
      ...changes,
      edit: current.edit,
      opId: crypto.randomUUID(),
      editedAt: new Date().toISOString(),
    };
  const controls = [...editor.querySelectorAll("button,textarea,input")];
  controls.forEach((control) => {
    control.disabled = true;
  });
  editorStatus.textContent = "저장하는 중입니다.";
  try {
    const saved = await request("/text", current.payload);
    if (draft !== current) return;
    entryHistory?.remember(saved.history);
    closeEditor();
    dirty = true;
    await load();
    if (dialog.open) heading.focus();
    else focusRecord(current.key);
    if (!status.textContent) status.textContent = "저장됐습니다.";
  } catch (error) {
    if (draft !== current) return;
    if (error.status === 401 || error.status === 404) return recover(error);
    if (error.message === "ENTRY_CONFLICT") {
      current.conflict = true;
      await compareRecord(current);
      return;
    }
    toneStatus(
      editorStatus,
      error.message === "READ_ONLY"
        ? "지금은 이 기록을 읽기만 할 수 있습니다."
        : "저장을 확인하지 못했습니다. 입력한 내용으로 다시 시도할 수 있습니다.",
    );
  } finally {
    controls.forEach((control) => {
      control.disabled = false;
    });
    syncDraftControls();
  }
});
pick("record-close").addEventListener("click", dismissRecord);
pick("journal-spaces").addEventListener("click", (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  showSpaces();
});
pick("space-picker-close").addEventListener("click", () => spacePicker.close());
spacePicker.addEventListener("close", () => {
  if (!spacePicker.open) spacePickerList.replaceChildren();
});
pick("record-cancel").addEventListener("click", () => {
  if (!canLeaveRecord()) return;
  const key = inlineEditor() && draft?.key;
  closeEditor();
  render();
  if (key) focusRecord(key);
  else heading.focus();
});
dialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  dismissRecord();
});
addEventListener("popstate", () => {
  if (!canLeaveRecord()) return updateAddress(true);
  const previous = selectedRecordKey;
  closeEditor();
  if (dateInput) dateInput.value = dateFromAddress();
  restoreUniverseFilters();
  if (hasRecordPanel) selectedRecordKey = recordFromAddress();
  render();
  if (dialog.open) heading.focus();
  else if (previous) focusRecord(previous);
});
refresh.addEventListener("click", () => load(!draft));
for (const direction of [
  ["period-prev", -1],
  ["period-next", 1],
]) {
  pick(direction[0])?.addEventListener("click", () => {
    const date = universePeriod
      ? universeData.shiftUniverseDate(selectedDate(), universePeriod.value, direction[1])
      : shift(selectedDate(), direction[1] * (view === "day" ? 1 : 7));
    if (!universePeriod || (/^\d{4}-/.test(date) && date >= "0100-01-01")) changeDate(date);
  });
}
dateInput?.addEventListener("change", () => {
  if (!changeDate(dateInput.value)) dateInput.value = dateFromAddress();
});
pick("journal-today")?.addEventListener("click", () => {
  changeDate(localDate());
});
matchMedia("(min-width:1100px)").addEventListener("change", () => {
  if (contextHost && !draft) render();
});
if (hasRecordPanel) {
  updateLayout();
  new ResizeObserver(updateLayout).observe(content.closest(".journal-body"));
}
if (universePeriod) {
  function updateUniverseFilters() {
    universeListSize = 40;
    discardPanelSelection();
    render();
  }
  for (const field of [universePeriod, universeKind, workFilter, universeTag])
    field.addEventListener("change", () => {
      updateUniverseFilters();
      field.focus();
    });
  pick("universe-reset").onclick = () => {
    universeKind.value = universeTag.value = workFilter.value = universeQuery.value = "";
    universePeriod.value = "week";
    universeTagToRestore = universeWorkToRestore = undefined;
    updateUniverseFilters();
  };
  universeQuery.addEventListener("input", (event) => {
    if (!event.isComposing) updateUniverseFilters();
  });
  universeQuery.addEventListener("compositionend", updateUniverseFilters);
}
function updateResults() {
  if (selectedRecordKey) discardPanelSelection();
  render();
}
function selectImportantView(done) {
  if (!canLeaveRecord()) return;
  discardPanelSelection();
  showDoneImportant = done;
  render();
}
pendingImportant?.addEventListener("click", () => selectImportantView(false));
doneImportant?.addEventListener("click", () => selectImportantView(true));
function updateSearch() {
  searchNavigation?.rememberFilters({
    query: queryInput.value,
    type: searchType.value,
    work: workFilter.value,
    period: searchPeriod.value,
  });
  updateResults();
}
if (queryInput) {
  queryInput.addEventListener("input", (event) => {
    if (!event.isComposing) updateSearch();
  });
  queryInput.addEventListener("compositionend", updateSearch);
  for (const filter of [searchType, workFilter, searchPeriod])
    filter.addEventListener("change", updateSearch);
  pick("search-reset").addEventListener("click", () => {
    queryInput.value = workFilter.value = searchType.value = "";
    searchPeriod.value = "all";
    searchNavigation?.clear();
    updateResults();
    queryInput.focus();
  });
}
cabinetQuery?.addEventListener("input", updateResults);
cabinetLayout?.addEventListener("change", render);
for (const filter of [cabinetQuery ? workFilter : null, cabinetKind, cabinetScope])
  filter?.addEventListener("change", updateResults);
if (view === "kanban") {
  for (const filter of [pick("board-period"), workFilter, pick("kanban-sort")]) {
    filter.dataset.current = filter.value;
    filter.addEventListener("change", () => {
      if (!canLeaveRecord()) {
        filter.value = filter.dataset.current;
        return;
      }
      filter.dataset.current = filter.value;
      discardPanelSelection();
      render();
    });
  }
}
if (sectionPeriodDialog) {
  for (const [name, label] of Object.entries(sectionPeriods)) {
    const option = element("option", label);
    option.value = name;
    sectionPeriodChoice.append(option);
  }
  sectionPeriodChoice.addEventListener("change", () => {
    pick("section-period-dates").hidden = sectionPeriodChoice.value !== "custom";
  });
  pick("section-period-cancel").addEventListener("click", () => sectionPeriodDialog.close());
  pick("section-period-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const key = sectionPeriodDialog.dataset.section;
    const name = sectionPeriodChoice.value;
    const period =
      name === "inherit" ? undefined : { name, from: sectionPeriodFrom.value, to: sectionPeriodTo.value };
    const persisted = kanbanPreferences.set(key, { period });
    sectionPeriodDialog.close();
    render();
    focusKanbanSection(key);
    status.textContent = persisted ? "섹션 기간을 적용했습니다." : "현재 탭에서 섹션 기간을 적용했습니다.";
  });
}
pick("journal-copy")?.addEventListener("click", async () => {
  try {
    if (!summaryPanel) return;
    await navigator.clipboard.writeText(summaryPanel.current().notes);
    status.textContent = "요약을 복사했습니다.";
  } catch {
    toneStatus(status, "요약을 복사하지 못했습니다. 본문을 선택해 복사할 수 있습니다.");
  }
});
function downloadMarkdown(markdown, filename) {
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
  const link = element("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

pick("journal-download")?.addEventListener("click", () => {
  if (!summaryPanel) return;
  const data = summaryPanel.current();
  downloadMarkdown("# " + data.label + "\n\n" + data.notes + "\n", weekId() + "-summary.md");
});
notesDownload?.addEventListener("click", () => {
  if (currentNoteMarkdown) downloadMarkdown(currentNoteMarkdown, weekId() + "-notes.md");
});
sessionEvents?.addEventListener("message", (event) => {
  if (event.data === "logout") {
    reset();
    location.replace("/login");
  } else if (event.data?.type === "space-removed" && event.data.id === id) {
    reset();
    location.replace("/spaces?notice=space-removed");
  }
});
addEventListener("pagehide", () => {
  if (complete && hasCalendar)
    rememberBoard(active?.startScope, id, view, {
      date: selectedDate(),
      vertical: content.closest(".journal-body").scrollTop,
      horizontal: weekGridScroll,
      focus: document.activeElement?.dataset.recordKey ?? selectedRecordKey,
    });
  reset({ preserveSearch: true });
});
addEventListener("pageshow", (event) => {
  if (!event.persisted) return;
  restoreUniverseFilters();
  if (hasRecordPanel) selectedRecordKey = recordFromAddress();
  if (dateInput) dateInput.value = dateFromAddress();
  load(true);
});
mountDateEcho();
// U1·U3: 떠 있는 상자(태그·칸반 필터, 기록 상세 옮기기·정리)는 바깥을 누르거나 Esc로 닫는다
const popoverFilters = () =>
  document.querySelectorAll(
    ".journal-tools details.journal-tag-filter[open]:has(> .web-popover), details.record-more[open]",
  );
document.addEventListener("pointerdown", (event) => {
  for (const details of popoverFilters()) if (!details.contains(event.target)) details.open = false;
});
document.addEventListener("keydown", (event) => {
  if (
    !event.defaultPrevented &&
    event.altKey &&
    event.shiftKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    event.code === "KeyW" &&
    !document.querySelector("dialog[open]:modal")
  ) {
    event.preventDefault();
    void showSpaces();
    return;
  }
  if (
    fromSearch &&
    event.altKey &&
    event.shiftKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.defaultPrevented
  ) {
    const direction = { ArrowLeft: "previous", ArrowRight: "next" }[event.key];
    const step =
      direction &&
      [...document.querySelectorAll(`[data-trail-direction="${direction}"]`)].find(
        (link) => link.getClientRects().length && (!dialog.matches(":modal") || dialog.contains(link)),
      );
    if (step) {
      event.preventDefault();
      step.click();
      return;
    }
  }
  if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
  const openFilters = popoverFilters();
  if (!openFilters.length && contextHost && !draft && canLeaveRecord()) {
    journal.querySelector(".journal-title [data-web-back]")?.click();
    return;
  }
  for (const details of openFilters) {
    details.open = false;
    details.querySelector("summary")?.focus();
  }
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) load();
});
setInterval(() => {
  if (!document.hidden && complete) load();
}, 30000);
load(true);
