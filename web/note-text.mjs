/* global URL */
import { noteToText, parseNoteDoc } from "../src/domain/note";
import { weeksInIsoYear } from "../src/domain/week";
export { EDGE_MAX } from "../src/domain/note";

export function weekMemoText(doc) {
  const note = parseNoteDoc(doc);
  for (const box of note.boxes) {
    if (box.kind !== "link") continue;
    const url = new URL(box.url);
    if (!url.username && !url.password) continue;
    url.username = "";
    url.password = "";
    box.url = url.href;
  }
  return noteToText(note);
}

export function isSummaryWeek(value) {
  if (typeof value !== "string" || !/^\d{4}-W\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const week = Number(value.slice(6));
  return year >= 100 && week >= 1 && week <= weeksInIsoYear(year);
}
