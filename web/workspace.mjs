/* global Buffer */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { journalPlan } from "./.vercel/generated/journal-plan-data.mjs";
import { knowledgePlan } from "./.vercel/generated/knowledge-plan-data.mjs";
import { applyNoteDocument, applyRichNoteDocument, newNote, noteAssets, noteDocument } from "./cabi-note.mjs";
import { projectUniverseRecord } from "./universe-records.mjs";
import {
  CARD_LIMITS,
  CARD_STATUSES,
  RELATION_KINDS,
  RELATION_NOTE_MAX,
  RELATION_TYPES,
} from "./.vercel/generated/universe-source.mjs";
import { editableMemoDocument, memoDocumentText } from "./.vercel/generated/memo-document.mjs";
import { WebError } from "./upstream.mjs";
import {
  cabiNoteImage,
  editableMemoText,
  isLibraryView,
  libraryHas,
  noteImage,
  projectLibraryRecord,
  webUrl,
} from "./materials.mjs";
import {
  BOX_DEFAULT_W,
  EDGE_MAX,
  IMAGE_FIRST_W,
  IMAGE_MAX_EDGE,
  IMAGE_MAX_PIXELS,
  IMAGE_MIMES,
  clampImageWidth,
  clampLinkWidth,
  clampWidth,
  isSummaryWeek,
  linkedMemoBoxes,
  makeLinkBox,
  LINK_TEXT_MAX,
  CAPTION_MAX,
  snap,
  weekMemoText,
} from "./.vercel/generated/note-text.mjs";
import {
  cleanName,
  isColor,
  isIcon,
  NAME_MAX,
  normalizeCategoryName,
  normalizeTagName,
  TAG_NAME_MAX,
  workspaceLook,
} from "./.vercel/generated/workspace-look.mjs";
import { hash } from "../poc/v2-sync/hash-core.mjs";
import { checkCabinetCommand } from "../poc/v2-migration/cabinet-command.mjs";
import { checkKanbanCommand } from "../poc/v2-migration/kanban-command.mjs";
import { SECTION_ICONS } from "./.vercel/generated/kanban-data.js";
import {
  calendarPreferences,
  LABEL_MAX as dayMarkLabelMax,
  leaveKinds,
} from "./.vercel/generated/calendar-data.js";

const recordKey = /^[a-f0-9]{64}$/;
const sequence = /^(0|[1-9][0-9]{0,17})$/;
const tableName = /^[a-z_]{1,40}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const startTimePattern = /^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/;
const allowed = new Map([
  ["category", ["id", "name", "color", "sort_order"]],
  ["category_period", ["category_id", "start_date", "end_date"]],
  ["tag", ["id", "name", "sort_order"]],
  ["category_tag", ["category_id", "tag_id"]],
  ["kanban_section", ["id", "name", "color", "sort_order"]],
  ["day_memo", ["date", "text"]],
  ["weekly_summary", ["week_id", "edited_text", "ai_text"]],
  [
    "entry_item",
    [
      "id",
      "date",
      "category_id",
      "seq",
      "depth",
      "text",
      "flagged",
      "flag_done_at",
      "completion_was_flagged",
      "due_date",
      "start_time",
      "kanban_section_id",
    ],
  ],
]);
const reportFields = new Map([
  ...["category", "entry_item", "day_memo", "weekly_summary"].map((table) => [table, allowed.get(table)]),
  ["category_period", ["category_id", "start_date", "end_date"]],
  ["day_mark", ["date", "kind", "label"]],
  ["week_note", null],
  ["app_meta", null],
]);
const relatedFields = new Map([
  ["note_entry_link", ["note_week_id", "box_id", "entry_id"]],
  ["cabinet_link", ["item_id", "entry_id"]],
  ["cabinet_item", ["id", "title", "kind"]],
]);
const libraryEntryFields = ["id", "date", "category_id", "text"];
const categoryContent = new Set([
  "entry_item",
  "recurrence",
  "cabi_note",
  "cabi_board",
  "cabinet_link",
  "knowledge_card_category",
]);
const isReport = (view) => view === "export" || view === "summary";
const searchTables = new Set([
  "tag",
  "category_tag",
  "entry_item",
  "day_memo",
  "note_entry_link",
  "cabinet_link",
  "cabinet_item",
]);
const knowledgeFields = [
  "id",
  "card_type",
  "status",
  "title",
  "summary",
  "conditions",
  "body",
  "updated_at",
  "created_at",
];
const isProjection = (view) =>
  isReport(view) ||
  isLibraryView(view) ||
  ["settings", "kanban", "board", "search", "knowledge", "universe", "insights"].includes(view);
const sectionIconIds = new Set(SECTION_ICONS.map(({ id }) => id));
const historyFields = ["item_id", "from_name", "to_name", "changed_at", "source"];
const summaryPurpose = "/weekly-summary";
const cabiNotePurpose = "/cabi-note";
const memoBoardPurpose = "/memo-board";
const memoUndoPurpose = "/memo-board-undo";
const journalPlanPurpose = "/journal-plan";
const memoImageCommitPurpose = "/memo-image-commit";
const universeEditPurpose = "/universe-edit";
const universeUndoPurpose = "/universe-relation-undo";
const validRelationEnd = (end) =>
  end &&
  Object.keys(end).length === 3 &&
  RELATION_KINDS.includes(end.kind) &&
  typeof end.id === "string" &&
  [...end.id].length >= 1 &&
  [...end.id].length <= 128 &&
  !end.id.includes("\0") &&
  (end.kind === "note" ? isSummaryWeek(end.week) : end.week === null);
const universeEditableFields = {
  knowledge_card: {
    title: CARD_LIMITS.title,
    summary: CARD_LIMITS.summary,
    conditions: CARD_LIMITS.conditions,
    body: CARD_LIMITS.body,
  },
  universe_relation: { note: RELATION_NOTE_MAX },
};
const entryHistoryPurpose = "/entry-history";
const reversibleEntryFields = [
  "text",
  "start_time",
  "due_date",
  "flagged",
  "flag_done_at",
  "completion_was_flagged",
];
const memoBoardTables = new Set(["week_note", "cabi_board"]);
const maxMemoImageBytes = 8 * 1024 * 1024;
const memoImageTicketLimit = 380_000;
const memoCoordinate = (value) => Number.isInteger(value) && value >= 0 && value <= 16000;
function appendMemoPosition(boxes) {
  return {
    x: 24,
    y:
      24 +
      boxes.reduce(
        (end, box) =>
          Math.max(end, (Number(box?.y) || 0) + Math.max(120, Number(box?.frameH) || Number(box?.h) || 0)),
        0,
      ),
    z: 1 + boxes.reduce((top, box) => Math.max(top, Number(box?.z) || 0), 0),
  };
}
const cabiCategoryPurpose = "/cabi-category";
const cabiAssetPurpose = "/cabi-asset";
const cabiRemovePurpose = "/cabi-note-remove";
const cabiOrderPurpose = "/cabi-note-order";
const dayMarkPurpose = "/day-mark";
const appearancePurpose = "/appearance";
const entryCategoryPurpose = "/entry-category";
const tagPurpose = "/tag";
const categoryTagPurpose = "/category-tag";
const maxEntryBatch = 20;
const settingsKey = hash(["app_meta", ["settings"]]);
const appearanceTokenLimit = 370_000;
const maxSummary = 20_000;

export const workspaceIdPattern = "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
export const workspaceViews =
  "day|week|kanban|insights|important|search|summary|notes|cabinet|knowledge|universe|export|settings|more";
const invalid = () => new WebError("INVALID_REQUEST", 400);
const invalidUpstream = () => new WebError("WORKSPACE_UNAVAILABLE", 503);

function validDueDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day;
}

function settingsOf(row) {
  try {
    const settings = JSON.parse(row.value);
    return settings && typeof settings === "object" && !Array.isArray(settings) ? settings : null;
  } catch {
    return null;
  }
}

export function createWorkspaceAccess(upstream, secret) {
  const key = Buffer.from(hkdfSync("sha256", secret, "", "wj-web-entry-edit-v1", 32));
  const preferencesKey = Buffer.from(hkdfSync("sha256", secret, "", "wj-web-kanban-settings-v1", 32));
  const context = (session, id, purpose) => Buffer.from(session.accountId + "/" + id + purpose);

  function seal(session, id, value, purpose = "") {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(context(session, id, purpose));
    const bytes = Buffer.from(JSON.stringify(value));
    return Buffer.concat([iv, cipher.update(bytes), cipher.final(), cipher.getAuthTag()]).toString(
      "base64url",
    );
  }

  function open(session, id, token, purpose = "", max = 20_000) {
    if (
      typeof token !== "string" ||
      token.length < 50 ||
      token.length > max ||
      !/^[A-Za-z0-9_-]+$/.test(token)
    )
      throw invalid();
    try {
      const bytes = Buffer.from(token, "base64url");
      const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
      decipher.setAAD(context(session, id, purpose));
      decipher.setAuthTag(bytes.subarray(-16));
      const opened = Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]);
      return JSON.parse(opened);
    } catch {
      throw invalid();
    }
  }

  function entryHistory(session, id, base, value, result) {
    const changed = reversibleEntryFields.filter(
      (field) => (base.value[field] ?? null) !== (value[field] ?? null),
    );
    const rev = result.records?.find(({ table, key }) => table === "entry_item" && key === base.key)?.rev;
    if (!changed.length || !Number.isSafeInteger(rev) || rev <= base.rev) return null;
    const snapshot = (row) => Object.fromEntries(changed.map((field) => [field, row[field] ?? null]));
    return {
      key: base.key,
      rev,
      ticket: seal(
        session,
        id,
        { key: base.key, before: snapshot(base.value), after: snapshot(value) },
        entryHistoryPurpose,
      ),
    };
  }

  async function saveUniverseRelation(session, id, opId, action, values, base) {
    if (!upstream.universeRelationEnabled) throw new WebError("UNIVERSE_RELATION_UNAVAILABLE", 503);
    const { type, note, swap, from, to } = values;
    const count = Object.keys(values).length;
    const writesText = action === "create" || action === "update";
    if (
      (writesText &&
        (!RELATION_TYPES.includes(type) ||
          typeof note !== "string" ||
          [...note].length > RELATION_NOTE_MAX ||
          note.includes("\0"))) ||
      (action === "create" &&
        (count !== 4 ||
          !validRelationEnd(from) ||
          !validRelationEnd(to) ||
          ["kind", "id", "week"].every((field) => from[field] === to[field]))) ||
      (action === "update" && (count !== 3 || !["keep", "swap"].includes(swap))) ||
      (!writesText && count !== 0)
    )
      throw invalid();
    if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
    const command =
      action === "create"
        ? { action, type, note: note.trim(), from, to }
        : {
            action,
            key: base.key,
            baseRev: base.rev,
            ...(action === "update" ? { type, note: note.trim(), swap: swap === "swap" } : {}),
          };
    const result = await upstream.manageUniverseRelation(session, id, opId, command);
    if (result.applied === false) {
      if (result.reason === "duplicate") throw new WebError("UNIVERSE_RELATION_DUPLICATE", 409);
      if (result.reason === "missing") throw new WebError("UNIVERSE_RELATION_MISSING", 409);
      throw new WebError("UNIVERSE_EDIT_CONFLICT", 409);
    }
    if (result.applied !== true) throw invalidUpstream();
    if (
      typeof result.key !== "string" ||
      !recordKey.test(result.key) ||
      !Number.isSafeInteger(result.rev) ||
      result.rev !== (base?.rev ?? 0) + 1 ||
      (base && result.key !== base.key)
    )
      throw invalidUpstream();
    if (action !== "delete") return { saved: true, key: result.key, rev: result.rev };
    return {
      saved: true,
      rev: result.rev,
      undo: seal(session, id, { key: result.key, rev: result.rev }, universeUndoPurpose),
    };
  }

  function projectAppearance(record, session, id, rev) {
    if (record.table !== "app_meta" || record.key !== settingsKey) return null;
    const settings =
      record.value === null ? {} : record.value?.key === "settings" ? settingsOf(record.value) : null;
    const result = {
      key: settingsKey,
      table: "app_meta",
      rev,
      value: {
        look: settings?.workspace?.name ? workspaceLook(settings.workspace) : null,
        holiday: calendarPreferences(settings?.holiday),
      },
    };
    if (settings && Number.isSafeInteger(rev) && rev >= 0)
      result.edit = seal(session, id, { rev, value: record.value }, appearancePurpose);
    return result;
  }

  function project(record, session, id, rev, view, card = null) {
    if (!record || !recordKey.test(record.key)) throw invalidUpstream();
    if (view === "insights") {
      if (record.table === "note_entry_link") return project(record, session, id, null, null);
      if (record.table === "week_note") {
        return {
          table: record.table,
          key: record.key,
          value: record.value && {
            week_id: record.value.week_id,
            boxes: linkedMemoBoxes(record.value.doc),
          },
        };
      }
      return project(record, session, id, rev, "export");
    }
    if (view === "cabinet" && record.table === "app_meta") {
      if (record.key !== settingsKey || !upstream.cabinetManagementEnabled) return null;
      const settings = record.value === null ? {} : settingsOf(record.value);
      const order = settings?.ui?.cabiNoteOrder;
      const value = {
        noteOrder: Array.isArray(order)
          ? order.filter((id) => typeof id === "string" && id.length <= 64)
          : [],
      };
      const result = { table: record.table, key: record.key, rev, value };
      if (settings && Number.isSafeInteger(rev) && rev >= 0)
        result.orderEdit = seal(session, id, { rev, value: record.value }, cabiOrderPurpose);
      return result;
    }
    if (view === "universe" || (view === "knowledge" && record.table !== "app_meta")) {
      const mask = (digest) =>
        typeof digest === "string"
          ? createHmac("sha256", preferencesKey)
              .update(context(session, id, "/card-cabinet-source"))
              .update(digest)
              .digest("hex")
          : null;
      const result = projectUniverseRecord(record, card, view === "knowledge", mask);
      if (
        result?.value &&
        Object.hasOwn(universeEditableFields, record.table) &&
        (record.table !== "knowledge_card" || view === "knowledge") &&
        Number.isSafeInteger(record.value.revision) &&
        record.value.revision >= 0 &&
        Number.isSafeInteger(rev) &&
        rev >= 0 &&
        (rev === 0 || (typeof record.seq === "string" && sequence.test(record.seq) && record.seq !== "0"))
      ) {
        if (record.table === "universe_relation") result.rev = rev;
        result.edit = seal(
          session,
          id,
          { key: record.key, table: record.table, rev, seq: record.seq ?? "0" },
          universeEditPurpose,
        );
      }
      return result;
    }
    if (view === "search" && record.table === "category_period")
      return project(record, session, id, null, null);
    if (view === "search" || (view === "knowledge" && record.table === "app_meta")) {
      const { table, value, key } = record;
      if (table === "knowledge_card" || table === "knowledge_card_category") {
        const fields = table === "knowledge_card" ? knowledgeFields : ["card_id", "category_id"];
        const visible = value && value.deleted_at == null;
        return {
          key,
          table,
          value: visible ? Object.fromEntries(fields.map((field) => [field, value[field]])) : null,
        };
      }
      if (table === "category" || table === "app_meta") return project(record, session, id, null, null);
      if (table === "week_note" || table === "cabi_note") {
        const readable = value && projectLibraryRecord(table, value);
        if (table === "week_note" && readable?.boxes) {
          readable.boxes = readable.boxes.map(({ id, title, body, caption, url }) => ({
            id,
            title,
            body,
            caption,
            url,
          }));
        }
        return { key, table, value: readable };
      }
      return searchTables.has(table)
        ? project(record, session, id, table === "entry_item" ? rev : null, null)
        : null;
    }
    if (view === "board") {
      if (upstream.journalPlanningEnabled && ["recurrence", "recurrence_week"].includes(record.table)) {
        const value = record.value;
        const fields =
          record.table === "recurrence" ? ["id", "start_week", "end_week"] : ["recurrence_id", "week_id"];
        return {
          table: record.table,
          key: record.key,
          value: value && Object.fromEntries(fields.map((key) => [key, value[key]])),
        };
      }
      if (["week_note", "note_asset"].includes(record.table))
        return project(record, session, id, null, "notes");
      if (record.table === "knowledge_card" || record.table === "knowledge_card_source") {
        const row = projectUniverseRecord(record, null, false);
        if (!row?.value) return row;
        if (row.table === "knowledge_card") {
          const { id, title } = row.value;
          row.value = { id, title };
        } else {
          const { source_kind, source_id, card_id } = row.value;
          row.value = source_kind === "entry" ? { source_id, card_id } : null;
        }
        return row;
      }
      if (record.table === "day_mark") {
        const value =
          record.value === null
            ? null
            : {
                date: record.value.date,
                kind: record.value.kind,
                label: record.value.label ?? null,
              };
        const result = { key: record.key, table: record.table, value };
        if ((!value || leaveKinds.includes(value.kind)) && Number.isSafeInteger(rev) && rev >= 0)
          result.edit = seal(session, id, { key: record.key, rev, value: record.value }, dayMarkPurpose);
        return result;
      }
      const result = project(record, session, id, rev, null);
      if (result?.table === "app_meta" && result.value)
        result.value.holiday = calendarPreferences(settingsOf(record.value)?.holiday);
      return result;
    }
    if (view === "kanban") {
      if (record.table === "item_status_log") {
        if (!upstream.kanbanManagementEnabled) return null;
        const value =
          record.value === null
            ? null
            : Object.fromEntries(historyFields.map((field) => [field, record.value[field]]));
        return { table: record.table, key: record.key, value };
      }
      if (record.table === "app_meta" && record.value?.key === "settings") {
        const result = project(record, session, id, rev, null);
        const icons = settingsOf(record.value)?.ui?.kanbanColumns?.icons;
        result.value.icons = Object.fromEntries(
          Object.entries(icons ?? {}).filter(([, icon]) => sectionIconIds.has(icon)),
        );
        return result;
      }
      return project(record, session, id, rev, null);
    }
    if (view === "settings") {
      if (upstream.tagManagementEnabled && ["tag", "category_tag"].includes(record.table))
        return project(record, session, id, rev, null);
      if ((upstream.categoryOrderEnabled || upstream.categoryLifecycleEnabled) && record.table === "category")
        return project(record, session, id, null, null);
      if (upstream.categoryLifecycleEnabled) {
        if (record.table === "category_period") return project(record, session, id, null, null);
        if (categoryContent.has(record.table) || record.table === "universe_relation") {
          const value = record.value;
          const ids = categoryContent.has(record.table)
            ? [value?.category_id]
            : value && !value.deleted_at
              ? [value.from_kind === "category" && value.from_id, value.to_kind === "category" && value.to_id]
              : [];
          const categoryIds = ids.filter((id) => typeof id === "string" && id.length > 0);
          return { key: record.key, table: record.table, value: categoryIds.length ? { categoryIds } : null };
        }
      }
      return projectAppearance(record, session, id, rev);
    }
    const report = isReport(view);
    const fields =
      view && !report && record.table === "entry_item"
        ? libraryEntryFields
        : ((report ? reportFields : allowed).get(record.table) ??
          (!view ? relatedFields.get(record.table) : null));
    const settings = record.table === "app_meta";
    if (
      report ? !reportFields.has(record.table) : view ? !libraryHas(view, record.table) : !fields && !settings
    )
      return null;
    const result = { key: record.key, table: record.table, value: null };
    const revisionKnown = Number.isSafeInteger(rev) && rev >= 0;
    if (!view && record.table === "category_tag" && revisionKnown) {
      result.edit = seal(
        session,
        id,
        { key: record.key, rev, linked: record.value !== null },
        categoryTagPurpose,
      );
    }
    if (record.value === null) {
      if (view === "summary" && record.table === "weekly_summary" && revisionKnown) {
        result.rev = rev;
        result.edit = seal(session, id, { key: record.key, rev }, summaryPurpose);
      }
      return result;
    }
    if (!record.value || typeof record.value !== "object" || Array.isArray(record.value))
      throw invalidUpstream();
    if (record.table === "note_asset") {
      const image = noteImage(record.value);
      if (!image) return result;
      const { id: imageId, weekId, ...content } = image;
      result.value = {
        id: imageId,
        weekId,
        mime: content.mime,
        token: seal(session, id, content, "/note-image"),
      };
      return result;
    }
    if (record.table === "cabi_asset") {
      const value = record.value;
      if (value.owner_kind === "board" && view === "cabinet") {
        const image = cabiNoteImage({ ...value, owner_kind: "note" });
        if (image) {
          const { objectId, bytes, mime } = image;
          result.value = {
            id: image.id,
            boardId: value.owner_id,
            mime,
            token: seal(session, id, { objectId, bytes, mime }, "/note-image"),
          };
        }
        return result;
      }
      if (value.owner_kind !== "note" || typeof value.id !== "string" || typeof value.owner_id !== "string")
        return result;
      const image = cabiNoteImage(record.value);
      result.value = { id: value.id, noteId: value.owner_id };
      if (revisionKnown)
        result.asset = seal(
          session,
          id,
          { key: record.key, rev, id: value.id, noteId: value.owner_id },
          cabiAssetPurpose,
        );
      if (image)
        result.value.token = seal(
          session,
          id,
          { objectId: image.objectId, bytes: image.bytes, mime: image.mime },
          "/note-image",
        );
      return result;
    }
    if (settings) {
      if (record.value.key !== "settings") return null;
      const prefs = settingsOf(record.value);
      if (report) {
        result.value = {
          includeMemo: prefs?.summary?.includeMemo !== false,
          look: prefs?.workspace?.name ? workspaceLook(prefs.workspace) : null,
          holiday: calendarPreferences(prefs?.holiday),
        };
        return result;
      }
      const order = prefs?.ui?.kanbanColumns?.order;
      result.value = {
        order: Array.isArray(order) ? order.filter((x) => typeof x === "string").slice(0, 20) : [],
        look: prefs?.workspace?.name ? workspaceLook(prefs.workspace) : null,
      };
      return result;
    }
    if (view && !fields) {
      result.value = report
        ? { week_id: record.value.week_id, memo: weekMemoText(record.value.doc) }
        : projectLibraryRecord(record.table, record.value);
      if (
        !report &&
        memoBoardTables.has(record.table) &&
        revisionKnown &&
        (rev === 0 || (typeof record.seq === "string" && sequence.test(record.seq) && record.seq !== "0"))
      ) {
        result.boardEdit = seal(
          session,
          id,
          {
            table: record.table,
            key: record.key,
            rev,
            seq: record.seq ?? "0",
          },
          memoBoardPurpose,
        );
      }
      if (
        view === "cabinet" &&
        record.table === "cabi_note" &&
        revisionKnown &&
        (rev === 0 || (typeof record.seq === "string" && sequence.test(record.seq) && record.seq !== "0"))
      ) {
        result.note = seal(session, id, { key: record.key, rev, seq: record.seq ?? "0" }, cabiNotePurpose);
        if (upstream.cabinetManagementEnabled) {
          try {
            const assets = noteAssets(record.value);
            if (assets.length <= 499)
              result.remove = seal(
                session,
                id,
                {
                  key: record.key,
                  rev,
                  noteId: record.value.id,
                  locked: Boolean(record.value.delete_locked),
                  assets,
                },
                cabiRemovePurpose,
              );
          } catch (error) {
            if (error.message !== "NOTE_FORMAT_UNSUPPORTED") throw error;
          }
        }
      }
      return result;
    }
    result.value = Object.fromEntries(
      fields
        .filter((field) => Object.hasOwn(record.value, field))
        .map((field) => [field, record.value[field]]),
    );
    if (view === "summary" && record.table === "weekly_summary" && revisionKnown) {
      const { ai_text, ai_basis_hash, ai_saved_at, edited_basis_hash } = record.value;
      result.value.edited_basis_hash = edited_basis_hash ?? null;
      result.rev = rev;
      result.edit = seal(
        session,
        id,
        {
          key: record.key,
          rev,
          aiHash: hash([ai_text ?? null]),
          aiBasis: ai_basis_hash ?? null,
          aiSavedAt: ai_saved_at ?? null,
        },
        summaryPurpose,
      );
    }
    if (view === "cabinet" && record.table === "category" && revisionKnown)
      result.target = seal(session, id, { key: record.key, value: record.value, rev }, cabiCategoryPurpose);
    if (!view && record.table === "entry_item" && revisionKnown) {
      result.edit = seal(session, id, { key: record.key, value: record.value, rev });
    }
    if (!view && record.table === "category" && revisionKnown)
      result.target = seal(session, id, { key: record.key, value: record.value, rev }, entryCategoryPurpose);
    if (!view && record.table === "tag" && revisionKnown)
      result.target = seal(session, id, { key: record.key, value: record.value, rev }, tagPurpose);
    return result;
  }

  async function header(session, id) {
    const info = await upstream.header(session, id);
    if (info.workspaceId !== id || !recordKey.test(info.manifestHash)) throw invalidUpstream();
    const schema = info.header?.sourceSchema;
    if (!Number.isInteger(schema) || schema < 1 || schema > 20) throw new WebError("UNSUPPORTED_SCHEMA", 409);
    return { schema, manifest: info.manifestHash };
  }

  async function recordAtRevision(session, id, base, info) {
    if (base.rev !== 0)
      return (await upstream.pull(session, id, String(BigInt(base.seq) - 1n), 1)).changes?.[0];
    const keyNum = BigInt("0x" + base.key);
    const previousTable = {
      cabi_note: "cabi_entry_link",
      cabi_board: "cabi_asset",
      week_note: "universe_relation",
      knowledge_card: "kanban_section",
      universe_relation: "tag",
    };
    const after =
      keyNum === 0n
        ? [previousTable[base.table], "f".repeat(64)]
        : [base.table, (keyNum - 1n).toString(16).padStart(64, "0")];
    return (await upstream.records(session, id, info.manifest, after, 1)).records?.[0];
  }

  async function journalSnapshot(session, id, manifest) {
    const rows = new Map();
    let next = null;
    for (let pages = 0; ; pages++) {
      const page = await upstream.records(session, id, manifest, next);
      if (pages >= 256 || !Array.isArray(page.records)) throw invalidUpstream();
      for (const row of page.records) rows.set(row.table + ":" + row.key, { ...row, rev: 0 });
      if (!page.more) break;
      if (
        !Array.isArray(page.next) ||
        !tableName.test(page.next[0]) ||
        !recordKey.test(page.next[1]) ||
        (next?.[0] === page.next[0] && next[1] === page.next[1])
      )
        throw invalidUpstream();
      next = page.next;
    }
    let cursor = "0";
    for (let pages = 0; ; pages++) {
      const page = await upstream.pull(session, id, cursor);
      if (
        pages >= 256 ||
        !Array.isArray(page.changes) ||
        !sequence.test(page.next) ||
        (page.more && BigInt(page.next) <= BigInt(cursor))
      )
        throw invalidUpstream();
      for (const row of page.changes) rows.set(row.table + ":" + row.key, row);
      cursor = page.next;
      if (!page.more) return { rows: [...rows.values()], head: page.head ?? cursor };
    }
  }

  async function memoBoardRevision(session, id, board, week, adding, info) {
    if (board === null && adding && isSummaryWeek(week))
      return {
        base: { table: "week_note", key: hash(["week_note", [week]]), rev: null },
        value: { week_id: week },
        doc: { v: 1, boxes: [] },
      };
    const base = open(session, id, board, memoBoardPurpose);
    if (!memoBoardTables.has(base.table)) throw invalid();
    const row = await recordAtRevision(session, id, base, info);
    if (row?.table !== base.table || row.key !== base.key || (row.rev ?? 0) !== base.rev || !row.value)
      throw new WebError("MEMO_BOARD_CONFLICT", 409);
    let doc;
    try {
      doc = JSON.parse(row.value.doc);
    } catch {
      throw new WebError("MEMO_BOARD_FORMAT", 409);
    }
    if (doc?.v !== 1 || !Array.isArray(doc.boxes)) throw new WebError("MEMO_BOARD_FORMAT", 409);
    return { base, value: row.value, doc };
  }

  async function cabiNote(session, id, token) {
    const base = open(session, id, token, cabiNotePurpose);
    const info = await header(session, id);
    const row = await recordAtRevision(session, id, { ...base, table: "cabi_note" }, info);
    if (row?.key !== base.key || row.table !== "cabi_note" || !row.value || (row.rev ?? 0) !== base.rev)
      throw new WebError("NOTE_CONFLICT", 409);
    return { base, value: row.value, writable: info.schema === 20 };
  }

  function categoryTagChanges(session, id, categoryId, commands) {
    if (!Array.isArray(commands) || commands.length > 249) throw invalid();
    const changes = [];
    const seen = new Set();
    for (const command of commands) {
      if (!command || typeof command.on !== "boolean") throw invalid();
      const tag = open(session, id, command.tag, tagPurpose);
      const tagId = tag.value.id;
      if (seen.has(tagId)) throw invalid();
      seen.add(tagId);
      const key = hash(["category_tag", [categoryId, tagId]]);
      const base = command.link === null ? null : open(session, id, command.link, categoryTagPurpose);
      if (base && base.key !== key) throw invalid();
      if (command.on === (base?.linked ?? false)) throw invalid();
      if (command.on) {
        // Match the referenced tag revision in the same transaction so a deleted tag cannot gain a link.
        changes.push({ table: "tag", key: tag.key, baseRev: tag.rev, value: tag.value });
      }
      changes.push({
        table: "category_tag",
        key,
        baseRev: base?.rev ?? null,
        value: command.on ? { category_id: categoryId, tag_id: tagId } : null,
      });
    }
    return changes;
  }

  const spaceOrderScope = (session) =>
    createHmac("sha256", preferencesKey)
      .update(session.accountId + "/space-order")
      .digest("hex");

  return {
    spaceOrderScope,
    async saveCabiOrder(session, id, { opId, edit, order }) {
      if (!upstream.cabinetManagementEnabled) throw new WebError("CABINET_UNAVAILABLE", 503);
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        !Array.isArray(order) ||
        new Set(order).size !== order.length ||
        order.some((id) => typeof id !== "string" || !id || id.length > 64 || /[\r\n\0]/.test(id))
      )
        throw invalid();
      const base = edit === null ? null : open(session, id, edit, cabiOrderPurpose, appearanceTokenLimit);
      const settings = base?.value == null ? {} : settingsOf(base.value);
      if (!settings) throw invalid();
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const value = {
        key: "settings",
        value: JSON.stringify({ ...settings, ui: { ...settings.ui, cabiNoteOrder: order } }),
      };
      if (Buffer.byteLength(JSON.stringify(value)) > 250_000) throw new WebError("SPACE_LIMIT", 413);
      const change = { table: "app_meta", key: settingsKey, baseRev: base?.rev ?? null, value };
      const saved = await upstream.pushChanges(session, id, opId, [change]);
      if (saved.applied === false) throw new WebError("CABI_ORDER_CONFLICT", 409);
      const rev = saved.records?.[0]?.rev;
      if (saved.applied !== true || !Number.isSafeInteger(rev) || rev < 1) throw invalidUpstream();
      return { record: project(change, session, id, rev, "cabinet") };
    },
    async restoreEntry(session, id, { opId, ticket, edit, expectedRev, editedAt }) {
      const at = typeof editedAt === "string" ? Date.parse(editedAt) : NaN;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        !Number.isFinite(at) ||
        new Date(at).toISOString() !== editedAt ||
        !Number.isSafeInteger(expectedRev)
      )
        throw invalid();
      const proof = open(session, id, ticket, entryHistoryPurpose, 60000);
      const current = open(session, id, edit, "", 60000);
      if (current.key !== proof.key || typeof current.value?.text !== "string") throw invalid();
      if (
        current.rev !== expectedRev ||
        Object.entries(proof.after).some(([field, value]) => (current.value[field] ?? null) !== value)
      )
        throw new WebError("ENTRY_HISTORY_CONFLICT", 409);
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const value = {
        ...current.value,
        ...proof.before,
        updated_at: new Date(Math.max(at, (Date.parse(current.value.updated_at) || 0) + 1)).toISOString(),
      };
      const result = await upstream.pushEntry(session, id, opId, current.key, current.rev, value);
      if (result.applied === false) throw new WebError("ENTRY_HISTORY_CONFLICT", 409);
      if (result.applied !== true) throw invalidUpstream();
      return { saved: true, history: entryHistory(session, id, current, value, result) };
    },
    async saveCalendar(session, id, { opId, edit, krEnabled, company, off }) {
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        typeof krEnabled !== "boolean" ||
        !Array.isArray(company) ||
        !Array.isArray(off) ||
        off.some((date) => !validDueDate(date))
      )
        throw invalid();
      const dates = new Set();
      const holidays = company.map((item) => {
        const { date, name } = item ?? {};
        if (
          typeof date !== "string" ||
          !validDueDate(date.length === 5 ? "2000-" + date : date) ||
          typeof name !== "string" ||
          name.length > dayMarkLabelMax ||
          /[\r\n\0]/.test(name) ||
          dates.has(date)
        )
          throw invalid();
        dates.add(date);
        return { date, name: name.trim() };
      });
      const before = edit === null ? null : open(session, id, edit, appearancePurpose, appearanceTokenLimit);
      const prefs = before?.value == null ? {} : settingsOf(before.value);
      if (!prefs) throw invalid();
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const holiday = { ...prefs.holiday, krEnabled, company: holidays, off: [...new Set(off)] };
      const change = {
        table: "app_meta",
        key: settingsKey,
        baseRev: before?.rev ?? null,
        value: { key: "settings", value: JSON.stringify({ ...prefs, holiday }) },
      };
      const saved = await upstream.pushChanges(session, id, opId, [change]);
      if (saved.applied === false) throw new WebError("CALENDAR_CONFLICT", 409);
      const rev = saved.records?.[0]?.rev;
      if (saved.applied !== true || !Number.isSafeInteger(rev) || rev < 1) throw invalidUpstream();
      return { record: projectAppearance(change, session, id, rev) };
    },
    async saveAppearance(session, id, payload) {
      const { opId, edit, name, color, icon, editedAt } = payload;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        typeof name !== "string" ||
        !cleanName(name) ||
        name.trim().replace(/\s+/g, " ").length > NAME_MAX ||
        !isColor(color) ||
        !isIcon(icon) ||
        !Number.isSafeInteger(editedAt) ||
        editedAt < 0 ||
        editedAt > Date.now() + 300000
      )
        throw invalid();
      const before = edit === null ? null : open(session, id, edit, appearancePurpose, appearanceTokenLimit);
      const prefs = before?.value == null ? {} : settingsOf(before.value);
      if (!prefs) throw invalid();
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const previous = prefs.workspace?.updatedAt;
      const updatedAt = Math.max(editedAt, Number.isSafeInteger(previous) ? previous + 1 : 0);
      if (!Number.isSafeInteger(updatedAt)) throw invalid();
      const workspace = { name: cleanName(name), color, icon, updatedAt };
      const change = {
        table: "app_meta",
        key: settingsKey,
        baseRev: before?.rev ?? null,
        value: { key: "settings", value: JSON.stringify({ ...prefs, workspace }) },
      };
      const saved = await upstream.pushChanges(session, id, opId, [change]);
      if (saved.applied === false) throw new WebError("APPEARANCE_CONFLICT", 409);
      const rev = saved.records?.[0]?.rev;
      if (saved.applied !== true || !Number.isSafeInteger(rev) || rev < 1) throw invalidUpstream();
      return { record: projectAppearance(change, session, id, rev) };
    },
    async saveSummary(session, id, payload) {
      const { opId, weekId, edit, ai, text, basis, editedAt } = payload;
      const at = typeof editedAt === "string" ? Date.parse(editedAt) : NaN;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        !isSummaryWeek(weekId) ||
        (text !== null && (typeof text !== "string" || text.length > maxSummary)) ||
        (text === null ? basis !== null : typeof basis !== "string" || !recordKey.test(basis)) ||
        (ai !== null && (typeof ai !== "string" || ai.length > maxSummary)) ||
        !Number.isFinite(at) ||
        new Date(at).toISOString() !== editedAt
      )
        throw invalid();
      const recordId = hash(["weekly_summary", [weekId]]);
      const base = edit === null ? null : open(session, id, edit, summaryPurpose);
      if (
        (base && base.key !== recordId) ||
        (base?.aiHash ? base.aiHash !== hash([ai]) : ai !== null) ||
        (text === null && !base?.aiHash)
      )
        throw invalid();
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const change = {
        key: recordId,
        table: "weekly_summary",
        baseRev: base?.rev ?? null,
        value: {
          week_id: weekId,
          ai_text: ai,
          ai_basis_hash: base?.aiBasis ?? null,
          ai_saved_at: base?.aiSavedAt ?? null,
          edited_text: text,
          edited_basis_hash: basis,
          edited_at: text === null ? null : editedAt,
        },
      };
      const result = await upstream.pushChanges(session, id, opId, [change]);
      if (result.applied === false) throw new WebError("SUMMARY_CONFLICT", 409);
      const rev = result.records?.[0]?.rev;
      if (result.applied !== true || !Number.isSafeInteger(rev) || rev < 1) throw invalidUpstream();
      return { record: project(change, session, id, rev, "summary") };
    },
    async noteImage(session, id, token, signal) {
      let asset;
      try {
        asset = open(session, id, token, "/note-image");
      } catch {
        throw new WebError("ASSET_NOT_FOUND", 404);
      }
      const response = await upstream.readAsset(session, id, asset.objectId, signal);
      return { ...asset, response };
    },
    async grantMemoImage(session, id, { board, week, opId, image, images, x, y }, origin) {
      if (!upstream.memoImageOrigin) throw new WebError("MEMO_IMAGE_UNAVAILABLE", 503);
      const batch = images === undefined ? [{ ...image, id: opId }] : images;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        !Array.isArray(batch) ||
        batch.length < 1 ||
        batch.length > 8 ||
        batch.some((item) => {
          const { id, mime, width, height, bytes, sha256 } = item ?? {};
          return (
            typeof id !== "string" ||
            !uuid.test(id) ||
            !IMAGE_MIMES.includes(mime) ||
            ![width, height].every((size) => Number.isInteger(size) && size >= 1 && size <= IMAGE_MAX_EDGE) ||
            width * height > IMAGE_MAX_PIXELS ||
            !Number.isInteger(bytes) ||
            bytes < 1 ||
            bytes > maxMemoImageBytes ||
            typeof sha256 !== "string" ||
            !recordKey.test(sha256)
          );
        }) ||
        ((x !== undefined || y !== undefined) && (!memoCoordinate(x) || !memoCoordinate(y)))
      )
        throw invalid();
      const ids = new Set(batch.map(({ id }) => id));
      if (ids.size !== batch.length) throw invalid();
      const info = await header(session, id);
      if (info.schema !== 20) throw new WebError("READ_ONLY", 403);
      const { base, value, doc } = await memoBoardRevision(session, id, board, week, true, info);
      if (doc.boxes.some((box) => ids.has(box?.id))) throw new WebError("MEMO_BOARD_CONFLICT", 409);
      const weekly = base.table === "week_note";
      const place = appendMemoPosition(doc.boxes);
      const stamp = new Date().toISOString();
      const table = weekly ? "note_asset" : "cabi_asset";
      const changes = batch.map(({ id: objectId, mime, width, height, bytes, sha256 }, index) => {
        const w = clampImageWidth(Math.min(IMAGE_FIRST_W, width));
        doc.boxes.push({
          id: objectId,
          kind: "image",
          asset: objectId,
          caption: "",
          x: snap(Math.min(16000, (x ?? place.x) + index * 24)),
          y: snap(Math.min(16000, (y ?? place.y) + index * 24)),
          z: place.z + index,
          w,
        });
        return {
          table,
          key: hash([table, [objectId]]),
          baseRev: null,
          value: {
            id: objectId,
            ...(weekly ? { week_id: value.week_id } : { owner_kind: "board", owner_id: value.id }),
            mime,
            width,
            height,
            bytes,
            created_at: stamp,
            thumb_mime: null,
            dataRef: { objectId, sha256, bytes },
            thumbRef: null,
          },
        };
      });
      const next = { ...value, doc: JSON.stringify(doc), updated_at: stamp };
      if (!weekly) next.revision = value.revision + 1;
      if (Buffer.byteLength(JSON.stringify(next)) > 262144) throw new WebError("SPACE_LIMIT", 413);
      changes.push({ table: base.table, key: base.key, baseRev: base.rev, value: next });
      const uploads = await Promise.all(
        batch.map(({ id: objectId, bytes, sha256, mime }) =>
          upstream.grantMemoImage(session, { workspaceId: id, objectId, bytes, sha256, mime, origin }),
        ),
      );
      const ticket = seal(session, id, { opId, changes }, memoImageCommitPurpose);
      return { ...(images === undefined ? uploads[0] : { uploads }), ticket };
    },
    async commitMemoImage(session, id, { ticket }) {
      if (!upstream.memoImageOrigin) throw new WebError("MEMO_IMAGE_UNAVAILABLE", 503);
      // The exact batch survives a lost reply and can be replayed by the sync RPC.
      const { opId, changes } = open(session, id, ticket, memoImageCommitPurpose, memoImageTicketLimit);
      const result = await upstream.pushChanges(session, id, opId, changes);
      if (result.applied === false) throw new WebError("MEMO_BOARD_CONFLICT", 409);
      if (result.applied !== true) throw invalidUpstream();
      return { saved: true };
    },
    async planJournal(session, id, payload) {
      if (!upstream.journalPlanningEnabled) throw new WebError("JOURNAL_PLAN_UNAVAILABLE", 503);
      if (payload.action === "commit") {
        const { opId, head, changes } = open(session, id, payload.ticket, journalPlanPurpose, 920000);
        const result = await upstream.applyJournalPlan(session, id, opId, { head, changes });
        if (result.applied === false) throw new WebError("JOURNAL_PLAN_CONFLICT", 409);
        if (result.applied !== true) throw invalidUpstream();
        return { saved: true };
      }
      const info = await header(session, id);
      if (info.schema !== 20) throw new WebError("READ_ONLY", 403);
      const { rows, head } = await journalSnapshot(session, id, info.manifest);
      const plan = ["knowledge-options", "knowledge-save"].includes(payload.action)
        ? knowledgePlan(rows, payload)
        : journalPlan(rows, payload);
      if (!plan) throw invalid();
      if (!plan.changes) return plan;
      const { changes, ...preview } = plan;
      if (!changes.length) return preview;
      if (changes.length > 500 || Buffer.byteLength(JSON.stringify(changes)) > 670000)
        throw new WebError("SPACE_LIMIT", 413);
      return {
        ...preview,
        ticket: seal(session, id, { opId: randomUUID(), head, changes }, journalPlanPurpose),
      };
    },
    async open(session, id, view, { searchNavigation = false, startNavigation = false } = {}) {
      const info = await header(session, id);
      const spaces = await upstream.list(session);
      const space = spaces.find((s) => s.id === id);
      if (!space) throw new WebError("SPACE_NOT_FOUND", 404);
      const result = { ...info, name: space.name, color: space.color, icon: space.icon };
      if (upstream.entryTransferEnabled && info.schema === 20) result.canTransferEntries = true;
      if (upstream.entryStructureEnabled && info.schema === 20) result.canOrganizeEntries = true;
      if (upstream.entryBoardToolsEnabled && info.schema === 20 && view === "board")
        result.canUseBoardTools = true;
      if (upstream.tagManagementEnabled && view === "settings" && info.schema === 20)
        result.canManageTags = true;
      if (upstream.categoryOrderEnabled && ["settings", "board"].includes(view) && info.schema === 20)
        result.canReorderCategories = true;
      if (upstream.categoryLifecycleEnabled && view === "settings" && info.schema === 20)
        result.canChangeCategoryLifecycle = true;
      if (view === "cabinet" && upstream.cabinetManagementEnabled && info.schema === 20)
        result.canManageCabinet = true;
      if (upstream.memoDeletionEnabled && info.schema === 20) result.canDeleteMemoObjects = true;
      if (upstream.memoImageOrigin && info.schema === 20) result.canAddMemoImages = true;
      if (upstream.journalPlanningEnabled && info.schema === 20) result.canPlanJournal = true;
      if (view === "universe" && upstream.universeRelationEnabled && info.schema === 20)
        result.canManageUniverseRelations = true;
      if (view === "kanban") {
        if (upstream.kanbanManagementEnabled && info.schema === 20) result.canManageKanban = true;
        result.kanbanPreferenceScope = createHmac("sha256", preferencesKey)
          .update(context(session, id, "/kanban"))
          .digest("hex");
      }
      if (view === "board") {
        result.tagFilterScope = createHmac("sha256", preferencesKey)
          .update(context(session, id, "/board-tags"))
          .digest("hex");
      }
      if (startNavigation) result.startScope = spaceOrderScope(session);
      if (searchNavigation)
        result.searchScope = createHmac("sha256", preferencesKey)
          .update(context(session, id, "/search-navigation"))
          .digest("hex");
      return result;
    },
    async records(session, id, query) {
      const view = query.get("view");
      const card = query.get("card");
      if (view === "knowledge" && card !== null && !recordKey.test(card)) throw invalid();
      const manifest = query.get("manifest");
      const table = query.get("table");
      const cursor = query.get("key");
      if (
        !recordKey.test(manifest) ||
        (view !== null && !isProjection(view)) ||
        ((table !== null || cursor !== null) &&
          (table === null || !tableName.test(table) || !recordKey.test(cursor)))
      )
        throw invalid();
      const page = await upstream.records(session, id, manifest, table ? [table, cursor] : null);
      if (
        !Array.isArray(page.records) ||
        typeof page.more !== "boolean" ||
        (page.more &&
          (!Array.isArray(page.next) ||
            !tableName.test(page.next[0]) ||
            !recordKey.test(page.next[1]) ||
            (page.next[0] === table && page.next[1] === cursor)))
      )
        throw invalidUpstream();
      return {
        records: page.records.map((row) => project(row, session, id, 0, view, card)).filter(Boolean),
        next: page.more ? page.next : null,
      };
    },
    async changes(session, id, query) {
      const view = query.get("view");
      const card = query.get("card");
      if (view === "knowledge" && card !== null && !recordKey.test(card)) throw invalid();
      const after = query.get("after");
      if (!sequence.test(after) || (view !== null && !isProjection(view))) throw invalid();
      const page = await upstream.pull(session, id, after);
      if (
        !Array.isArray(page.changes) ||
        typeof page.more !== "boolean" ||
        !sequence.test(page.next) ||
        (page.head !== undefined && (typeof page.head !== "string" || !sequence.test(page.head))) ||
        BigInt(page.next) < BigInt(after) ||
        (page.more && page.next === after)
      )
        throw invalidUpstream();
      return {
        records: page.changes.map((row) => project(row, session, id, row.rev, view, card)).filter(Boolean),
        next: page.next,
        ...(upstream.entryTransferEnabled ||
        upstream.entryStructureEnabled ||
        upstream.entryBoardToolsEnabled ||
        upstream.kanbanManagementEnabled ||
        upstream.cabinetManagementEnabled ||
        upstream.tagManagementEnabled ||
        upstream.categoryOrderEnabled ||
        upstream.categoryLifecycleEnabled
          ? { head: page.head !== undefined && BigInt(page.head) > BigInt(page.next) ? page.head : page.next }
          : {}),
        more: page.more,
      };
    },
    async moveCard(session, id, payload) {
      const { opId, to, edit } = payload;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        typeof to !== "string" ||
        !to ||
        [...to].length > 64
      )
        throw invalid();
      const base = open(session, id, edit);
      if (base.value?.depth !== 0) throw invalid();
      const result = await upstream.moveCard(session, id, opId, base.key, base.rev, to);
      if (result.applied === false) throw new WebError("ENTRY_CONFLICT", 409);
      if (result.applied !== true) throw invalidUpstream();
      return { saved: true };
    },
    async saveDayMark(session, id, payload) {
      const { opId, date, kind, label, edit, editedAt } = payload;
      const at = typeof editedAt === "string" ? Date.parse(editedAt) : NaN;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        !validDueDate(date) ||
        (kind !== null && !leaveKinds.includes(kind)) ||
        (label !== null &&
          (kind !== "other" ||
            typeof label !== "string" ||
            label.length > dayMarkLabelMax ||
            /[\r\n\0]/.test(label))) ||
        !Number.isFinite(at) ||
        new Date(at).toISOString() !== editedAt
      )
        throw invalid();
      const key = hash(["day_mark", [date]]);
      const base = edit === null ? null : open(session, id, edit, dayMarkPurpose);
      if ((base && base.key !== key) || (kind === null && !base?.value)) throw invalid();
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const updatedAt = new Date(Math.max(at, (Date.parse(base?.value?.updated_at) || 0) + 1)).toISOString();
      const value =
        kind === null
          ? null
          : {
              ...base?.value,
              date,
              kind,
              label: label?.trim() || null,
              updated_at: updatedAt,
            };
      const change = { table: "day_mark", key, baseRev: base?.rev ?? null, value };
      const saved = await upstream.pushChanges(session, id, opId, [change]);
      if (saved.applied === false) throw new WebError("DAY_MARK_CONFLICT", 409);
      if (saved.applied !== true) throw invalidUpstream();
      return { saved: true };
    },
    async saveUniverseText(session, id, { edit, opId, editedAt, values, action = "edit" }) {
      const at = typeof editedAt === "string" ? Date.parse(editedAt) : NaN;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        !Number.isFinite(at) ||
        new Date(at).toISOString() !== editedAt ||
        at > Date.now() + 300000 ||
        !values ||
        typeof values !== "object" ||
        Array.isArray(values)
      )
        throw invalid();
      if (action === "create-relation") return saveUniverseRelation(session, id, opId, "create", values);
      if (action === "restore-relation")
        return saveUniverseRelation(
          session,
          id,
          opId,
          "restore",
          values,
          open(session, id, edit, universeUndoPurpose),
        );
      const base = open(session, id, edit, universeEditPurpose);
      if (base.table === "universe_relation" && upstream.universeRelationEnabled) {
        if (action === "delete-relation")
          return saveUniverseRelation(session, id, opId, "delete", values, base);
        if (action === "edit" && Object.hasOwn(values, "type"))
          return saveUniverseRelation(session, id, opId, "update", values, base);
      }
      const limits = universeEditableFields[base.table];
      const { status, ...fields } = values;
      const removing = action === "delete-relation";
      if (
        !limits ||
        !["edit", "delete-relation"].includes(action) ||
        (status !== undefined && (base.table !== "knowledge_card" || !CARD_STATUSES.includes(status))) ||
        (removing
          ? base.table !== "universe_relation" || Object.keys(values).length !== 0
          : Object.keys(fields).length !== Object.keys(limits).length ||
            Object.entries(limits).some(
              ([name, max]) =>
                typeof fields[name] !== "string" ||
                [...fields[name]].length > max ||
                fields[name].includes("\0"),
            ) ||
            (base.table === "knowledge_card" && (!fields.title.trim() || /[\r\n]/.test(fields.title))))
      )
        throw invalid();
      const info = await header(session, id);
      if (info.schema !== 20) throw new WebError("READ_ONLY", 403);
      const row = await recordAtRevision(session, id, base, info);
      if (
        row?.table !== base.table ||
        row.key !== base.key ||
        (row.rev ?? 0) !== base.rev ||
        !row.value ||
        row.value.deleted_at != null ||
        !Number.isSafeInteger(row.value.revision) ||
        row.value.revision >= Number.MAX_SAFE_INTEGER
      )
        throw new WebError("UNIVERSE_EDIT_CONFLICT", 409);
      const updatedAt = new Date(Math.max(at, (Date.parse(row.value.updated_at) || 0) + 1)).toISOString();
      const value = {
        ...row.value,
        ...(removing
          ? { deleted_at: updatedAt }
          : Object.fromEntries(Object.keys(limits).map((name) => [name, fields[name].trim()]))),
        revision: row.value.revision + 1,
        updated_at: updatedAt,
      };
      if (status !== undefined && status !== row.value.status) {
        value.status = status;
        if (status === "reviewed") value.reviewed_at = updatedAt;
        if (status === "draft") value.reviewed_at = null;
      }
      const outcome = await upstream.pushChanges(session, id, opId, [
        { table: base.table, key: base.key, baseRev: base.rev, value },
      ]);
      if (outcome.applied === false) throw new WebError("UNIVERSE_EDIT_CONFLICT", 409);
      if (outcome.applied !== true) throw invalidUpstream();
      return { saved: true };
    },
    async saveMemoBoard(session, id, payload) {
      const {
        board,
        week,
        opId,
        action,
        object,
        text,
        content,
        x,
        y,
        width,
        height,
        relation,
        card,
        documents,
        objects,
        dx,
        dy,
      } = payload;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        ![
          "add",
          "edit",
          "add-rich",
          "add-markdown",
          "edit-rich",
          "place",
          "place-many",
          "delete-objects",
          "restore-objects",
          "resize",
          "create-edge",
          "edit-edge",
          "delete-edge",
          "add-link",
          "edit-link",
          "caption",
          "duplicate",
          "front",
          "back",
          "resize-height",
        ].includes(action)
      )
        throw invalid();
      if (action === "restore-objects") {
        if (!upstream.memoDeletionEnabled) throw new WebError("MEMO_DELETION_UNAVAILABLE", 503);
        const deletion = open(session, id, payload.undo, memoUndoPurpose);
        const result = await upstream.restoreMemoObjects(session, id, opId, deletion);
        if (result.applied === false) throw new WebError("MEMO_BOARD_CONFLICT", 409);
        if (result.applied !== true) throw invalidUpstream();
        return { saved: true };
      }
      if (action === "delete-objects") {
        if (!upstream.memoDeletionEnabled) throw new WebError("MEMO_DELETION_UNAVAILABLE", 503);
        if (
          !Array.isArray(objects) ||
          objects.length < 1 ||
          objects.length > 100 ||
          objects.some((key) => typeof key !== "string" || !key || key.length > 128) ||
          new Set(objects).size !== objects.length
        )
          throw invalid();
        const base = open(session, id, board, memoBoardPurpose);
        if (!memoBoardTables.has(base.table)) throw invalid();
        if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
        const result = await upstream.deleteMemoObjects(session, id, opId, {
          table: base.table,
          key: base.key,
          baseRev: base.rev,
          objects,
        });
        if (result.applied === false) throw new WebError("MEMO_BOARD_CONFLICT", 409);
        if (result.applied !== true) throw invalidUpstream();
        return {
          saved: true,
          ...(result.undoable ? { undo: seal(session, id, opId, memoUndoPurpose) } : {}),
        };
      }
      if (
        action === "place-many" &&
        (!Array.isArray(objects) ||
          objects.length < 2 ||
          objects.length > 100 ||
          objects.some((key) => typeof key !== "string" || !key || key.length > 128) ||
          new Set(objects).size !== objects.length ||
          ![dx, dy].every((delta) => Number.isInteger(delta) && Math.abs(delta) <= 16000))
      )
        throw invalid();
      if (
        (action === "place" || (action === "add-markdown" && (x !== undefined || y !== undefined))) &&
        (!Number.isInteger(x) || x < 0 || x > 16000 || !Number.isInteger(y) || y < 0 || y > 16000)
      )
        throw invalid();
      if (action === "resize" && (!Number.isInteger(width) || width < 80 || width > 1600)) throw invalid();
      if (
        action === "resize-height" &&
        height !== null &&
        (!Number.isInteger(height) || height < 80 || height > 1200)
      )
        throw invalid();
      if (action === "caption" && (typeof text !== "string" || text.length > CAPTION_MAX)) throw invalid();
      if (
        ["add-link", "edit-link"].includes(action) &&
        (!webUrl(card?.url) ||
          card.url.length > 2048 ||
          [card.title, card.note].some((part) => typeof part !== "string" || part.length > LINK_TEXT_MAX))
      )
        throw invalid();
      if (
        ["add", "edit"].includes(action) &&
        (typeof text !== "string" || !text.trim() || text.length > 15000)
      )
        throw invalid();
      const rich = ["add-rich", "edit-rich"].includes(action);
      const formatted = rich ? editableMemoDocument(content) : null;
      if (
        rich &&
        (!formatted || !memoDocumentText(formatted).trim() || memoDocumentText(formatted).length > 15000)
      )
        throw invalid();
      let imports;
      if (action === "add-markdown") {
        if (!Array.isArray(documents) || !documents.length || documents.length > 10) throw invalid();
        imports = documents.map((document) => ({
          id: document?.id,
          content: editableMemoDocument(document?.content),
        }));
        if (
          new Set(imports.map(({ id }) => id)).size !== imports.length ||
          imports.some(
            ({ id, content }) =>
              typeof id !== "string" ||
              !uuid.test(id) ||
              !content ||
              !memoDocumentText(content).trim() ||
              memoDocumentText(content).length > 15000,
          )
        )
          throw invalid();
      }
      const info = await header(session, id);
      if (info.schema !== 20) throw new WebError("READ_ONLY", 403);
      const adding = ["add", "add-rich", "add-link", "add-markdown"].includes(action);
      const { base, value, doc } = await memoBoardRevision(session, id, board, week, adding, info);
      if (action === "place-many") {
        const selected = new Set(objects);
        const boxes = doc.boxes.filter((box) => selected.has(box?.id));
        if (boxes.length !== selected.size) throw new WebError("MEMO_BOARD_CONFLICT", 409);
        if (
          boxes.some(
            ({ x, y }) =>
              ![x, y].every(
                (coordinate) => Number.isFinite(coordinate) && coordinate >= 0 && coordinate <= 16000,
              ),
          )
        )
          throw new WebError("MEMO_BOARD_FORMAT", 409);
        const offset = (axis, delta) => {
          const values = boxes.map((box) => box[axis]);
          const grid = Math.sign(delta) * snap(Math.abs(delta));
          return Math.max(-Math.min(...values), Math.min(16000 - Math.max(...values), grid));
        };
        const left = offset("x", dx);
        const top = offset("y", dy);
        for (const box of boxes) {
          box.x += left;
          box.y += top;
        }
      } else if (imports) {
        const existing = new Set(doc.boxes.map((box) => box?.id));
        if (imports.some(({ id }) => existing.has(id))) throw new WebError("MEMO_BOARD_CONFLICT", 409);
        const place = appendMemoPosition(doc.boxes);
        doc.boxes.push(
          ...imports.map(({ id, content }, index) => ({
            id,
            content,
            kind: "text",
            x: snap(Math.min(16000, (x ?? place.x) + (x === undefined ? 0 : index * 24))),
            y: snap(Math.min(16000, (y ?? place.y) + (y === undefined ? index * 144 : index * 24))),
            w: BOX_DEFAULT_W,
            z: place.z + index,
            bg: null,
          })),
        );
      } else if (action.endsWith("-edge")) {
        const edges = doc.edges ?? [];
        if (!Array.isArray(edges)) throw new WebError("MEMO_BOARD_FORMAT", 409);
        const index = action === "create-edge" ? -1 : edges.findIndex((edge) => edge?.id === object);
        if (action !== "create-edge" && (index < 0 || typeof object !== "string" || !object))
          throw new WebError("MEMO_BOARD_CONFLICT", 409);
        if (action === "delete-edge") edges.splice(index, 1);
        else {
          const { from, to, dir, label, dash } = relation ?? {};
          if (
            typeof from !== "string" ||
            typeof to !== "string" ||
            !from ||
            !to ||
            from === to ||
            !["one", "both", "none"].includes(dir) ||
            typeof label !== "string" ||
            label.length > 20 ||
            typeof dash !== "boolean" ||
            ![from, to].every((key) => doc.boxes.some((box) => box?.id === key))
          )
            throw invalid();
          if (
            edges.some(
              (edge, i) =>
                i !== index &&
                ((edge?.from === from && edge.to === to) || (edge?.from === to && edge.to === from)),
            )
          )
            throw new WebError("MEMO_EDGE_EXISTS", 409);
          const update = { from, to, dir, label: label.trim(), dash };
          if (index >= 0) edges[index] = { ...edges[index], ...update };
          else {
            if (edges.length >= EDGE_MAX) throw new WebError("SPACE_LIMIT", 413);
            edges.push({ id: opId, ...update });
          }
        }
        if (edges.length) doc.edges = edges;
        else delete doc.edges;
      } else {
        if (adding) {
          const place = appendMemoPosition(doc.boxes);
          place.y = snap(Math.min(16000, place.y));
          doc.boxes.push(
            action === "add-link"
              ? makeLinkBox(opId, webUrl(card.url), place, card.title, card.note)
              : {
                  id: opId,
                  kind: "text",
                  ...place,
                  w: BOX_DEFAULT_W,
                },
          );
        }
        const box = doc.boxes.find((item) => item?.id === (adding ? opId : object));
        if (!box) throw new WebError("MEMO_BOARD_CONFLICT", 409);
        if (action === "place") {
          Object.assign(box, { x: snap(x), y: snap(y) });
        } else if (action === "resize") {
          const clamp =
            box.kind === "image" ? clampImageWidth : box.kind === "link" ? clampLinkWidth : clampWidth;
          box.w = clamp(width);
        } else if (action === "resize-height") {
          if (height === null) {
            delete box.frameH;
            delete box.heightSet;
          } else {
            box.frameH = height;
            if (box.kind === "text") box.heightSet = true;
          }
        } else if (action === "edit-link") {
          if (box.kind !== "link") throw invalid();
          const link = makeLinkBox(box.id, webUrl(card.url), box, card.title, card.note);
          Object.assign(box, { url: link.url, title: link.title, note: link.note });
        } else if (action === "caption") {
          if (box.kind !== "image") throw invalid();
          box.caption = text.replace(/\s+/g, " ").trim();
        } else if (action === "duplicate") {
          const clone = { ...box };
          delete clone.refs;
          doc.boxes.push({
            ...clone,
            id: opId,
            x: snap(Math.min(16000, Number(box.x || 0) + 24)),
            y: snap(Math.min(16000, Number(box.y || 0) + 24)),
            z: 1 + doc.boxes.reduce((z, item) => Math.max(z, Number(item?.z) || 0), 0),
          });
        } else if (action === "front" || action === "back") {
          const others = doc.boxes.filter((item) => item !== box).sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
          const order = action === "front" ? [...others, box] : [box, ...others];
          for (const [index, item] of order.entries()) item.z = index + 1;
        } else if (action !== "add-link") {
          if (
            box.kind !== "text" ||
            box.widget ||
            box.resource ||
            (action === "edit" && !editableMemoText(box.content)) ||
            (action === "edit-rich" && !editableMemoDocument(box.content))
          )
            throw new WebError("MEMO_BOARD_FORMAT", 409);
          box.content = formatted ?? {
            type: "doc",
            content: text.split(/\r?\n/).map((line) => ({
              type: "paragraph",
              ...(line ? { content: [{ type: "text", text: line }] } : {}),
            })),
          };
        }
      }
      const serialized = JSON.stringify(doc);
      if (Buffer.byteLength(serialized) > 900_000) throw new WebError("SPACE_LIMIT", 413);
      const next = { ...value, doc: serialized, updated_at: new Date().toISOString() };
      if (base.table === "cabi_board") next.revision = value.revision + 1;
      const result = await upstream.pushChanges(session, id, opId, [
        {
          table: base.table,
          key: base.key,
          baseRev: base.rev,
          value: next,
        },
      ]);
      if (result.applied === false) throw new WebError("MEMO_BOARD_CONFLICT", 409);
      if (result.applied !== true) throw invalidUpstream();
      return { saved: true };
    },
    async readCabiNote(session, id, token) {
      const { value, writable } = await cabiNote(session, id, token);
      return { ...noteDocument(value), writable };
    },
    async saveCabiNote(session, id, payload) {
      const { note, opId, title, blocks, content, editedAt } = payload;
      const at = typeof editedAt === "string" ? Date.parse(editedAt) : NaN;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        !Number.isFinite(at) ||
        new Date(at).toISOString() !== editedAt ||
        at > Date.now() + 300000
      )
        throw invalid();
      const { base, value, writable } = await cabiNote(session, id, note);
      if (!writable) throw new WebError("READ_ONLY", 403);
      const updatedAt = new Date(Math.max(at, (Date.parse(value.updated_at) || 0) + 1)).toISOString();
      if ((blocks === undefined) === (content === undefined)) throw invalid();
      const updated =
        content === undefined
          ? applyNoteDocument(value, title, blocks, updatedAt)
          : applyRichNoteDocument(value, title, content, updatedAt);
      const result = await upstream.pushChanges(session, id, opId, [
        { table: "cabi_note", key: base.key, baseRev: base.rev, value: updated },
      ]);
      if (result.applied === false) throw new WebError("NOTE_CONFLICT", 409);
      if (result.applied !== true) throw invalidUpstream();
      const row = result.records?.find(({ table, key }) => table === "cabi_note" && key === base.key);
      const noteToken =
        row?.rev === base.rev + 1 && typeof row.seq === "string" && row.seq !== "0" && sequence.test(row.seq)
          ? seal(session, id, { key: base.key, rev: row.rev, seq: row.seq }, cabiNotePurpose)
          : null;
      return { saved: true, note: noteToken, title: updated.title };
    },
    async manageCabiNote(session, id, payload) {
      if (!upstream.cabinetManagementEnabled) throw new WebError("CABINET_UNAVAILABLE", 503);
      const { opId, action } = payload;
      if (typeof opId !== "string" || !uuid.test(opId)) throw invalid();
      let key;
      let changes;
      if (action === "create") {
        const category = open(session, id, payload.category, cabiCategoryPurpose);
        const timestamp = payload.editedAt;
        const at = typeof timestamp === "string" ? Date.parse(timestamp) : NaN;
        if (!Number.isFinite(at) || at > Date.now() + 300000 || new Date(at).toISOString() !== timestamp)
          throw invalid();
        if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
        key = hash(["cabi_note", [opId]]);
        changes = [
          { table: "category", key: category.key, baseRev: category.rev, value: category.value },
          {
            table: "cabi_note",
            key,
            baseRev: null,
            value: newNote(opId, category.value.id, payload.title, timestamp),
          },
        ];
      } else if (action === "lock" || action === "move") {
        if (action === "lock" && typeof payload.locked !== "boolean") throw invalid();
        const source = await cabiNote(session, id, payload.note).catch((error) => {
          if (error.message === "NOTE_CONFLICT") throw new WebError("ENTRY_CONFLICT", 409);
          throw error;
        });
        if (!source.writable) throw new WebError("READ_ONLY", 403);
        key = source.base.key;
        let next = { ...source.value, delete_locked: Number(payload.locked) };
        const guards = [];
        if (action === "move") {
          const category = open(session, id, payload.category, cabiCategoryPurpose);
          const at = typeof payload.editedAt === "string" ? Date.parse(payload.editedAt) : NaN;
          if (
            !Number.isFinite(at) ||
            at > Date.now() + 300000 ||
            new Date(at).toISOString() !== payload.editedAt ||
            category.value.id === source.value.category_id
          )
            throw invalid();
          guards.push({ table: "category", key: category.key, baseRev: category.rev, value: category.value });
          next = {
            ...source.value,
            category_id: category.value.id,
            revision: source.value.revision + 1,
            updated_at: new Date(Math.max(at, (Date.parse(source.value.updated_at) || 0) + 1)).toISOString(),
          };
        }
        changes = [
          ...guards,
          {
            table: "cabi_note",
            key,
            baseRev: source.base.rev,
            value: next,
          },
        ];
      } else if (action === "delete") {
        const base = open(session, id, payload.note, cabiRemovePurpose, 80000);
        if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
        if (base.locked) throw new WebError("NOTE_DELETE_LOCKED", 409);
        if (!Array.isArray(payload.assets) || payload.assets.length > 499) throw invalid();
        key = base.key;
        const assets = new Map();
        for (const token of payload.assets) {
          const asset = open(session, id, token, cabiAssetPurpose);
          if (asset.noteId !== base.noteId || assets.has(asset.id)) throw invalid();
          assets.set(asset.id, { table: "cabi_asset", key: asset.key, baseRev: asset.rev, value: null });
        }
        if (base.assets.some((id) => !assets.has(id))) throw new WebError("ENTRY_CONFLICT", 409);
        changes = [{ table: "cabi_note", key, baseRev: base.rev, value: null }, ...assets.values()];
      } else throw invalid();
      const result = await upstream.pushChanges(session, id, opId, changes);
      if (result.applied === false) throw new WebError("ENTRY_CONFLICT", 409);
      if (result.applied !== true) throw invalidUpstream();
      return { key };
    },
    async manageCabinet(session, id, payload) {
      if (!upstream.cabinetManagementEnabled) throw new WebError("CABINET_UNAVAILABLE", 503);
      const { opId, ...command } = payload;
      if (typeof opId !== "string" || !uuid.test(opId) || !checkCabinetCommand(command)) throw invalid();
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const result = await upstream.manageCabinet(session, id, opId, command);
      if (result.applied === false) throw new WebError("ENTRY_CONFLICT", 409);
      if (result.applied !== true || typeof result.key !== "string" || !recordKey.test(result.key))
        throw invalidUpstream();
      return { key: result.key };
    },
    async manageKanban(session, id, payload) {
      if (!upstream.kanbanManagementEnabled) throw new WebError("KANBAN_UNAVAILABLE", 503);
      const { opId, ...command } = payload;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        !checkKanbanCommand(command) ||
        (command.icon != null && !sectionIconIds.has(command.icon))
      )
        throw invalid();
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const result = await upstream.manageKanban(session, id, opId, command);
      if (result.applied === false) {
        const reason = {
          name: "KANBAN_NAME_EXISTS",
          limit: "KANBAN_SECTION_LIMIT",
          category: "ENTRY_TARGET_CHANGED",
        };
        throw new WebError(reason[result.reason] ?? "ENTRY_CONFLICT", 409);
      }
      if (result.applied !== true) throw invalidUpstream();
      if (command.action === "card-create" && !recordKey.test(result.key)) throw invalidUpstream();
      return { key: result.key, section: result.section };
    },
    async changeEntryBulkState(session, id, payload) {
      const { opId, action, head, keys, scope } = payload;
      const kanban = scope === "kanban";
      if (scope !== undefined && !kanban) throw invalid();
      if (!(kanban ? upstream.kanbanManagementEnabled : upstream.entryBoardToolsEnabled))
        throw new WebError("ENTRY_BULK_UNAVAILABLE", 503);
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        !["complete", "reopen"].includes(action) ||
        typeof head !== "string" ||
        !sequence.test(head) ||
        !Array.isArray(keys) ||
        keys.length < 1 ||
        keys.length > 500 ||
        keys.some((key) => typeof key !== "string" || !recordKey.test(key)) ||
        new Set(keys).size !== keys.length
      )
        throw invalid();
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const outcome = await upstream.changeEntryBulkState(session, id, opId, {
        action,
        head,
        keys,
        ...(kanban ? { scope } : {}),
      });
      if (outcome.applied === false) {
        if (outcome.reason === "position") throw new WebError("ENTRY_POSITION_UNAVAILABLE", 409);
        throw new WebError("ENTRY_CONFLICT", 409);
      }
      if (outcome.applied !== true || !Number.isInteger(outcome.count) || outcome.count < keys.length)
        throw invalidUpstream();
      return { count: outcome.count };
    },
    async changeEntryStructure(session, id, payload) {
      if (!upstream.entryStructureEnabled) throw new WebError("ENTRY_STRUCTURE_UNAVAILABLE", 503);
      const { opId, edit, action, head, target } = payload;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        typeof head !== "string" ||
        !sequence.test(head) ||
        !["indent", "outdent", "up", "down", "place", "delete"].includes(action)
      )
        throw invalid();
      const base = open(session, id, edit);
      if (![0, 1].includes(base.value?.depth)) throw invalid();
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const command = { key: base.key, baseRev: base.rev, head, action };
      if (action === "place") {
        if (
          !target ||
          !validDueDate(target.date) ||
          typeof target.category !== "string" ||
          !recordKey.test(target.category) ||
          typeof target.after !== "boolean" ||
          (target.anchor !== null && (typeof target.anchor !== "string" || !recordKey.test(target.anchor)))
        )
          throw invalid();
        command.target = {
          date: target.date,
          category: target.category,
          anchor: target.anchor,
          after: target.after,
        };
      } else if (target !== undefined) throw invalid();
      const outcome = await upstream.changeEntryStructure(session, id, opId, command);
      if (outcome.applied === false) {
        if (outcome.reason === "category") throw new WebError("ENTRY_TARGET_CHANGED", 409);
        if (outcome.reason === "position") throw new WebError("ENTRY_POSITION_UNAVAILABLE", 409);
        throw new WebError("ENTRY_CONFLICT", 409);
      }
      if (outcome.applied !== true) throw invalidUpstream();
      return { saved: true };
    },
    async transferEntry(session, id, payload) {
      if (!upstream.entryTransferEnabled) throw new WebError("TRANSFER_UNAVAILABLE", 503);
      const { opId, edit, date, mode, head } = payload;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        !["move", "copy"].includes(mode) ||
        typeof head !== "string" ||
        !sequence.test(head) ||
        !validDueDate(date)
      )
        throw invalid();
      const base = open(session, id, edit);
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      if (typeof base.value?.text !== "string" || (mode === "move" && date === base.value.date))
        throw invalid();
      const result = await upstream.transferEntry(session, id, opId, {
        key: base.key,
        baseRev: base.rev,
        head,
        date,
        mode,
      });
      if (result.applied === false) {
        if (result.reason === "category") throw new WebError("TRANSFER_CATEGORY", 409);
        if (result.reason === "note-limit") throw new WebError("TRANSFER_NOTE_LIMIT", 409);
        if (result.reason === "order") throw new WebError("TRANSFER_ORDER", 409);
        throw new WebError("ENTRY_CONFLICT", 409);
      }
      const transfer = result.transfer;
      if (
        result.applied !== true ||
        !recordKey.test(transfer?.key) ||
        !Number.isInteger(transfer.count) ||
        transfer.count < 1 ||
        transfer.count > 500 ||
        (mode === "move" && transfer.key !== base.key)
      )
        throw invalidUpstream();
      return { key: transfer.key, count: transfer.count };
    },
    async setEntryState(session, id, payload) {
      const { opId, action, edit, editedAt } = payload;
      const at = typeof editedAt === "string" ? Date.parse(editedAt) : NaN;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        !["mark-important", "clear-important", "complete", "reopen"].includes(action) ||
        !Number.isFinite(at) ||
        new Date(at).toISOString() !== editedAt
      )
        throw invalid();
      const base = open(session, id, edit);
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      if (typeof base.value?.text !== "string" || ![0, 1].includes(base.value.depth)) throw invalid();
      const done = !base.value.flagged && Boolean(base.value.flag_done_at);
      if (done !== (action === "reopen")) throw invalid();
      const changesCompletion = action === "complete" || action === "reopen";
      let result;
      let history;
      if (changesCompletion && base.value.depth === 0) {
        result = await upstream.moveCard(session, id, opId, base.key, base.rev, done ? "todo" : "done");
      } else {
        const updatedAt = new Date(Math.max(at, (Date.parse(base.value.updated_at) || 0) + 1)).toISOString();
        const value = { ...base.value, updated_at: updatedAt };
        if (action === "complete") {
          value.completion_was_flagged = value.flagged ? 1 : 0;
          value.flagged = 0;
          value.flag_done_at = updatedAt;
        } else if (action === "reopen") {
          value.flagged = value.completion_was_flagged === 0 ? 0 : 1;
          value.flag_done_at = null;
        } else {
          value.flagged = action === "mark-important" ? 1 : 0;
          value.flag_done_at = null;
        }
        result = await upstream.pushEntry(session, id, opId, base.key, base.rev, value);
        history = entryHistory(session, id, base, value, result);
      }
      if (result.applied === false) throw new WebError("ENTRY_CONFLICT", 409);
      if (result.applied !== true) throw invalidUpstream();
      return { saved: true, ...(history ? { history } : {}) };
    },
    async saveCategory(session, id, payload) {
      const { opId, edit, name, color, editedAt, tags = [] } = payload;
      const normal = typeof name === "string" && normalizeCategoryName(name);
      const at = typeof editedAt === "string" ? Date.parse(editedAt) : NaN;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        !normal ||
        /\p{Cc}/u.test(normal) ||
        !isColor(color) ||
        !Number.isFinite(at) ||
        new Date(at).toISOString() !== editedAt
      )
        throw invalid();
      const base = open(session, id, edit, entryCategoryPurpose);
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const nextName = name === base.value.name ? base.value.name : normal;
      const changedAppearance = base.value.name !== nextName || base.value.color !== color;
      const change = {
        table: "category",
        key: base.key,
        baseRev: base.rev,
        value: changedAppearance
          ? {
              ...base.value,
              name: nextName,
              color,
              updated_at: new Date(Math.max(at, (Date.parse(base.value.updated_at) || 0) + 1)).toISOString(),
            }
          : base.value,
      };
      const links = categoryTagChanges(session, id, base.value.id, tags);
      const result = await upstream.pushChanges(session, id, opId, [change, ...links]);
      if (result.applied === false) throw new WebError("CATEGORY_CONFLICT", 409);
      const revision = result.records?.find(({ key }) => key === base.key)?.rev;
      if (result.applied !== true || !Number.isSafeInteger(revision) || revision <= base.rev)
        throw invalidUpstream();
      return { saved: true };
    },
    async changeCategoryLifecycle(session, id, payload) {
      if (!upstream.categoryLifecycleEnabled) throw new WebError("CATEGORY_LIFECYCLE_UNAVAILABLE", 503);
      const { opId, key, action, head, date } = payload;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        typeof key !== "string" ||
        !recordKey.test(key) ||
        !["archive", "restart", "delete"].includes(action) ||
        typeof head !== "string" ||
        !sequence.test(head) ||
        !validDueDate(date)
      )
        throw invalid();
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const outcome = await upstream.changeCategoryLifecycle(session, id, opId, { key, action, head, date });
      if (outcome.applied === false) {
        if (outcome.reason === "not-empty") throw new WebError("CATEGORY_NOT_EMPTY", 409);
        if (outcome.reason === "date") throw new WebError("CATEGORY_DATE_INVALID", 409);
        throw new WebError("CATEGORY_LIFECYCLE_CONFLICT", 409);
      }
      if (outcome.applied !== true) throw invalidUpstream();
      return { saved: true };
    },
    async reorderCategories(session, id, payload) {
      if (!upstream.categoryOrderEnabled) throw new WebError("CATEGORY_ORDER_UNAVAILABLE", 503);
      const { opId, key, before, head } = payload;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        typeof key !== "string" ||
        !recordKey.test(key) ||
        (before !== null && (typeof before !== "string" || !recordKey.test(before))) ||
        key === before ||
        typeof head !== "string" ||
        !sequence.test(head)
      )
        throw invalid();
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const outcome = await upstream.reorderCategories(session, id, opId, { key, before, head });
      if (outcome.applied === false) throw new WebError("CATEGORY_ORDER_CONFLICT", 409);
      if (outcome.applied !== true) throw invalidUpstream();
      return { saved: true };
    },
    async manageTag(session, id, payload) {
      if (!upstream.tagManagementEnabled) throw new WebError("TAG_MANAGEMENT_UNAVAILABLE", 503);
      const { opId, action, head, key, direction } = payload;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        typeof head !== "string" ||
        !sequence.test(head) ||
        !["create", "rename", "move", "delete"].includes(action) ||
        (action !== "create" && (typeof key !== "string" || !recordKey.test(key)))
      )
        throw invalid();
      const command = { action, head, ...(action === "create" ? {} : { key }) };
      if (action === "create" || action === "rename") {
        const name = typeof payload.name === "string" ? normalizeTagName(payload.name) : "";
        if (!name || name.length > TAG_NAME_MAX || /\p{Cc}/u.test(name)) throw invalid();
        command.name = name;
      }
      if (action === "move") {
        if (!["up", "down"].includes(direction)) throw invalid();
        command.direction = direction;
      }
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      const outcome = await upstream.manageTag(session, id, opId, command);
      if (outcome.applied === false)
        throw new WebError(outcome.reason === "name" ? "TAG_NAME_EXISTS" : "TAG_CONFLICT", 409);
      if (outcome.applied !== true) throw invalidUpstream();
      return { saved: true };
    },
    async createEntries(session, id, payload, categoryOnly = false) {
      const { opId, date, startSeq, entries, target, category, editedAt } = payload;
      const time = typeof editedAt === "string" ? Date.parse(editedAt) : NaN;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        !validDueDate(date) ||
        !Number.isSafeInteger(startSeq) ||
        startSeq < 1 ||
        startSeq > Number.MAX_SAFE_INTEGER - maxEntryBatch ||
        !Number.isFinite(time) ||
        new Date(time).toISOString() !== editedAt ||
        !Array.isArray(entries) ||
        (categoryOnly ? entries.length !== 0 || category === undefined : !entries.length) ||
        entries.length > maxEntryBatch ||
        entries.some((entry, index) => {
          if (
            !entry ||
            typeof entry.id !== "string" ||
            !uuid.test(entry.id) ||
            typeof entry.text !== "string" ||
            (entry.depth !== undefined && entry.depth !== 0 && (entry.depth !== 1 || index === 0))
          )
            return true;
          const text = entry.text.trim();
          return !text || [...text].length > 2000 || /[\r\n\0]/.test(text);
        }) ||
        new Set(entries.map((entry) => entry.id)).size !== entries.length ||
        (target === undefined) === (category === undefined)
      )
        throw invalid();
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);

      let categoryId;
      const changes = [];
      const create = (table, value) => ({
        key: hash([table, [value.id]]),
        table,
        baseRev: null,
        value,
      });
      if (category !== undefined) {
        const name = typeof category?.name === "string" ? normalizeCategoryName(category.name) : null;
        if (
          !name ||
          [...name].length > 40 ||
          /[\r\n\0]/.test(name) ||
          !isColor(category.color) ||
          !Number.isSafeInteger(category.order) ||
          category.order < 1 ||
          startSeq !== 1
        )
          throw invalid();
        categoryId = opId;
        const day = new Date(date + "T00:00:00Z");
        day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
        const startDate = day.toISOString().slice(0, 10);
        changes.push(
          create("category", {
            id: categoryId,
            name,
            color: category.color,
            sort_order: category.order,
            nudge_snoozed_until: null,
            created_at: editedAt,
            updated_at: editedAt,
          }),
        );
        if (category.tags !== undefined) {
          if (!Array.isArray(category.tags)) throw invalid();
          const tags = category.tags.map((tag) => ({ tag, link: null, on: true }));
          changes.push(...categoryTagChanges(session, id, categoryId, tags));
        }
        if (categoryOnly && category.newTags !== undefined) {
          if (!Array.isArray(category.newTags) || category.newTags.length > 50) throw invalid();
          const names = new Set();
          for (const item of category.newTags) {
            const name = typeof item?.name === "string" ? normalizeTagName(item.name) : "";
            if (
              !name ||
              [...name].length > TAG_NAME_MAX ||
              names.has(name.toLowerCase()) ||
              typeof item.id !== "string" ||
              !uuid.test(item.id) ||
              !Number.isSafeInteger(item.order) ||
              item.order < 1
            )
              throw invalid();
            names.add(name.toLowerCase());
            changes.push(create("tag", { id: item.id, name, sort_order: item.order, created_at: editedAt }));
            changes.push({
              table: "category_tag",
              key: hash(["category_tag", [categoryId, item.id]]),
              baseRev: null,
              value: { category_id: categoryId, tag_id: item.id },
            });
          }
        }
        changes.push(
          create("category_period", {
            id: opId,
            category_id: categoryId,
            start_date: startDate,
            end_date: null,
          }),
        );
      } else {
        const base = open(session, id, target, entryCategoryPurpose);
        categoryId = base.value.id;
        // Guard the category against concurrent changes or removal in the same atomic push.
        changes.push({ key: base.key, table: "category", baseRev: base.rev, value: base.value });
      }
      const rows = entries.map(({ id: entryId, text, depth = 0 }, index) =>
        create("entry_item", {
          id: entryId,
          date,
          category_id: categoryId,
          seq: startSeq + index,
          depth,
          text: text.trim(),
          flagged: 0,
          flag_done_at: null,
          completion_was_flagged: 1,
          recurrence_id: null,
          start_time: null,
          due_date: null,
          kanban_section_id: null,
          import_id: null,
          created_at: editedAt,
          updated_at: editedAt,
        }),
      );
      if (changes.length + rows.length > 500) throw invalid();
      const result = await upstream.pushChanges(session, id, opId, [...changes, ...rows]);
      if (result.applied === false) throw new WebError("ENTRY_TARGET_CHANGED", 409);
      if (result.applied !== true) throw invalidUpstream();
      const revisions = new Map((result.records ?? []).map(({ key, rev }) => [key, rev]));
      if (rows.some(({ key }) => !(Number.isSafeInteger(revisions.get(key)) && revisions.get(key) > 0)))
        throw invalidUpstream();
      return categoryOnly ? { categoryId } : { keys: rows.map(({ key }) => key) };
    },
    async saveEntry(session, id, payload) {
      const { opId, text, startTime, dueDate, edit, editedAt } = payload;
      const normalized = typeof text === "string" ? text.trim() : "";
      const at = typeof editedAt === "string" ? Date.parse(editedAt) : NaN;
      if (
        typeof opId !== "string" ||
        !uuid.test(opId) ||
        (text === undefined && startTime === undefined && dueDate === undefined) ||
        (text !== undefined && (!normalized || [...normalized].length > 2000)) ||
        (startTime != null && (typeof startTime !== "string" || !startTimePattern.test(startTime))) ||
        (dueDate != null && !validDueDate(dueDate)) ||
        !Number.isFinite(at) ||
        new Date(at).toISOString() !== editedAt
      )
        throw invalid();
      const base = open(session, id, edit);
      if ((await header(session, id)).schema !== 20) throw new WebError("READ_ONLY", 403);
      if (typeof base.value?.text !== "string") throw invalid();
      const updatedAt = new Date(Math.max(at, (Date.parse(base.value.updated_at) || 0) + 1)).toISOString();
      const value = { ...base.value, updated_at: updatedAt };
      if (text !== undefined) value.text = normalized;
      if (startTime !== undefined) value.start_time = startTime;
      if (dueDate !== undefined && dueDate !== (base.value.due_date ?? null)) {
        value.due_date = dueDate;
        if (dueDate && !base.value.flagged) {
          value.flagged = 1;
          value.flag_done_at = null;
        }
      }
      const result = await upstream.pushEntry(session, id, opId, base.key, base.rev, value);
      if (result.applied === false) throw new WebError("ENTRY_CONFLICT", 409);
      if (result.applied !== true) throw invalidUpstream();
      const history = entryHistory(session, id, base, value, result);
      return { saved: true, ...(history ? { history } : {}) };
    },
  };
}
