import { fingerprint, universeNote } from "./.vercel/generated/universe-source.mjs";
import { webUrl } from "./materials.mjs";
import { hash } from "../poc/v2-sync/hash-core.mjs";

const fields = {
  category: ["id", "name", "color", "sort_order"],
  tag: ["id", "name"],
  category_tag: ["category_id", "tag_id"],
  entry_item: ["id", "date", "category_id", "seq", "depth", "text"],
  note_entry_link: ["note_week_id", "box_id", "entry_id", "created_at"],
  cabinet_item: ["id", "title", "kind"],
  cabinet_link: ["item_id", "category_id", "entry_id"],
  universe_relation: [
    "from_kind",
    "from_id",
    "from_week",
    "to_kind",
    "to_id",
    "to_week",
    "relation_type",
    "note",
  ],
  knowledge_card: ["id", "card_type", "status", "title", "summary", "updated_at"],
  knowledge_card_category: ["card_id", "category_id"],
  knowledge_card_source: ["card_id", "source_kind", "source_id", "source_week", "sort_order"],
  week_note: [],
};

function withoutRestrictedAddresses(text) {
  return typeof text === "string"
    ? text.replace(/https?:\/\/[^\s]+/gi, (address) => (webUrl(address) ? address : "[웹에서 숨긴 주소]"))
    : "";
}

export function projectUniverseRecord({ table, key, value }, card, comparing, mask) {
  if (!Object.hasOwn(fields, table)) return null;
  if (comparing && (!card || ["category_tag", "cabinet_link", "universe_relation"].includes(table)))
    return null;
  const cardRow = table === "knowledge_card";
  const cardLink = table === "knowledge_card_source" || table === "knowledge_card_category";
  if (
    comparing &&
    ((cardRow && key !== card) || (cardLink && value && hash(["knowledge_card", [value.card_id]]) !== card))
  )
    return null;
  if (!value || value.deleted_at != null) return { table, key, value: null };

  const seen = Object.fromEntries(fields[table].map((name) => [name, value[name]]));
  if (table === "week_note") {
    seen.week_id = value.week_id;
    Object.assign(seen, universeNote(value.doc, comparing, webUrl));
  }
  if (comparing && cardRow) Object.assign(seen, { conditions: value.conditions, body: value.body });
  if (comparing && table === "knowledge_card_source") {
    seen.excerpt = value.source_kind === "note" ? withoutRestrictedAddresses(value.excerpt) : value.excerpt;
    seen.captured_at = value.captured_at;
    seen.location_fp = value.location_fp;
    seen.content_fp = value.source_kind === "cabinet" ? mask(value.content_fp) : value.content_fp;
  }
  if (comparing && table === "cabinet_item" && value.kind === "link" && webUrl(value.target))
    seen.content_fp = mask(fingerprint(`${value.title}|${value.target}`));
  return { table, key, value: seen };
}
