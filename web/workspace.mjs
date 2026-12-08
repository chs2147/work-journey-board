/* global Buffer */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { applyNoteDocument, applyRichNoteDocument, newNote, noteAssets, noteDocument } from "./cabi-note.mjs";
import { projectUniverseRecord } from "./universe-records.mjs";
import { WebError } from "./upstream.mjs";
import { cabiNoteImage, isLibraryView, libraryHas, noteImage, projectLibraryRecord } from "./materials.mjs";
import { isSummaryWeek, weekMemoText } from "./.vercel/generated/note-text.mjs";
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
  ["settings", "kanban", "board", "search", "knowledge", "universe"].includes(view);
const sectionIconIds = new Set(SECTION_ICONS.map(({ id }) => id));
const historyFields = ["item_id", "from_name", "to_name", "changed_at", "source"];
const summaryPurpose = "/weekly-summary";
const cabiNotePurpose = "/cabi-note";
const cabiCategoryPurpose = "/cabi-category";
const cabiAssetPurpose = "/cabi-asset";
const cabiRemovePurpose = "/cabi-note-remove";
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

  function projectAppearance(record, session, id, rev) {
    if (record.table !== "app_meta" || record.key !== settingsKey) return null;
    const settings =
      record.value === null ? {} : record.value?.key === "settings" ? settingsOf(record.value) : null;
    const result = {
      key: settingsKey,
      table: "app_meta",
      rev,
      value: { look: settings?.workspace?.name ? workspaceLook(settings.workspace) : null },
    };
    if (settings && Number.isSafeInteger(rev) && rev >= 0)
      result.edit = seal(session, id, { rev, value: record.value }, appearancePurpose);
    return result;
  }

  function project(record, session, id, rev, view, card = null) {
    if (!record || !recordKey.test(record.key)) throw invalidUpstream();
    if (view === "universe" || (view === "knowledge" && record.table !== "app_meta")) {
      const mask = (digest) =>
        typeof digest === "string"
          ? createHmac("sha256", preferencesKey)
              .update(context(session, id, "/card-cabinet-source"))
              .update(digest)
              .digest("hex")
          : null;
      return projectUniverseRecord(record, card, view === "knowledge", mask);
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
      result.value = { id: imageId, weekId, token: seal(session, id, content, "/note-image") };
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

  async function cabiNote(session, id, token) {
    const base = open(session, id, token, cabiNotePurpose);
    const info = await header(session, id);
    let row;
    if (base.rev === 0) {
      const keyNum = BigInt("0x" + base.key);
      const after =
        keyNum === 0n
          ? ["cabi_entry_link", "f".repeat(64)]
          : ["cabi_note", (keyNum - 1n).toString(16).padStart(64, "0")];
      row = (await upstream.records(session, id, info.manifest, after, 1)).records?.[0];
    } else {
      row = (await upstream.pull(session, id, String(BigInt(base.seq) - 1n), 1)).changes?.[0];
    }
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
      if (upstream.categoryOrderEnabled && view === "settings" && info.schema === 20)
        result.canReorderCategories = true;
      if (upstream.categoryLifecycleEnabled && view === "settings" && info.schema === 20)
        result.canChangeCategoryLifecycle = true;
      if (view === "cabinet" && upstream.cabinetManagementEnabled && info.schema === 20)
        result.canManageCabinet = true;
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
      return { saved: true };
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
      } else if (action === "lock") {
        if (typeof payload.locked !== "boolean") throw invalid();
        const source = await cabiNote(session, id, payload.note).catch((error) => {
          if (error.message === "NOTE_CONFLICT") throw new WebError("ENTRY_CONFLICT", 409);
          throw error;
        });
        if (!source.writable) throw new WebError("READ_ONLY", 403);
        key = source.base.key;
        changes = [
          {
            table: "cabi_note",
            key,
            baseRev: source.base.rev,
            value: { ...source.value, delete_locked: Number(payload.locked) },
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
      }
      if (result.applied === false) throw new WebError("ENTRY_CONFLICT", 409);
      if (result.applied !== true) throw invalidUpstream();
      return { saved: true };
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
      return { saved: true };
    },
  };
}
