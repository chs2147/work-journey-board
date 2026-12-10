import { boxName, boxText, parseNoteDoc } from "../src/domain/note.ts";
export { CARD_LIMITS, CARD_STATUSES, fingerprint } from "../src/domain/knowledgeCard.ts";
export { RELATION_KINDS, RELATION_NOTE_MAX, RELATION_TYPES } from "../src/domain/universe.ts";

export function universeNote(doc, comparing, address) {
  const parsed = parseNoteDoc(doc);
  const boxes = parsed.boxes
    .filter(({ id }) => id && id.length <= 64)
    .map((box) => {
      const { id, kind } = box;
      const title = kind === "link" ? box.title : boxName(box);
      const safe = kind !== "link" || Boolean(address(box.url));
      const body =
        kind === "link"
          ? [safe ? boxText(box) : "", box.note].filter(Boolean).join("\n")
          : boxText(box).trim();
      return {
        id,
        title,
        body,
        ...(comparing && safe
          ? {
              comparison: `${kind}|${boxText(box).trim() || boxName(box)}|${kind === "link" ? `${box.url}|${box.note}` : ""}|`,
            }
          : {}),
      };
    });
  return {
    boxes,
    edges: (parsed.edges ?? []).map(({ from, to, dir, label }) => ({ from, to, dir, label })),
  };
}
