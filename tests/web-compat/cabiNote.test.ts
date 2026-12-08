// @vitest-environment node
// 웹 ↔ 데스크탑 업무노트 호환(채널 정책 4절 서버 계약 S — 웹이 cabi_note를 만들고·고치고·잠그고·지움, 1.56.4~).
// 웹 서버 함수(web/cabi-note.mjs)가 만든 cabi_note 값을 데스크탑 일지에 동기화 적용과 같은 방식(트리거 끄고 열 단위 upsert,
// src/preview/spaceSync.ts applyBatch)으로 넣고 데스크탑 저장소·편집기 스키마로 열기·저장·잠금·삭제가 되는지,
// 반대로 데스크탑 서식 노트를 웹이 손상 없이 다루는지 본다.
// 웹 빌드 산출물(web/.vercel/generated)이 필요해 CI web-service 작업에서 웹 빌드 뒤에만 돈다:
//   npm run build --prefix web && npx vitest run --config tests/web-compat/vitest.config.ts
import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { openSqlJs } from "../../src/data/drivers/sqlJs";
import { migrate } from "../../src/data/migrate";
import { JournalRepository } from "../../src/data/repository";
import { cabiDocumentExtensions } from "../../src/ui/cabinet/cabiDocumentExtensions";
import { cabiText } from "../../src/domain/cabi";
// @ts-expect-error 웹 서버 모듈(.mjs, 형식 선언 없음 — 빌드 산출물 의존)
import { newNote, applyNoteDocument, applyRichNoteDocument, noteDocument } from "../../web/cabi-note.mjs";
import type { SqlDriver } from "../../src/data/driver";

const now = () => new Date(2026, 11, 8, 9, 0);
const desktopSchema = getSchema(cabiDocumentExtensions({ openLink: () => {} }));

async function applyLikeSync(d: SqlDriver, value: Record<string, unknown> | null, id: string) {
  const triggers = await d.select<{ name: string; sql: string }>(
    "SELECT name, sql FROM sqlite_master WHERE type = 'trigger'",
  );
  const cols = (await d.select<{ name: string }>("PRAGMA table_info(cabi_note)")).map((c) => c.name);
  const write = value
    ? {
        sql:
          `INSERT INTO cabi_note(${cols.join(",")}) VALUES(${cols.map(() => "?").join(",")}) ` +
          `ON CONFLICT(id) DO UPDATE SET ${cols
            .filter((c) => c !== "id")
            .map((c) => `${c}=excluded.${c}`)
            .join(",")}`,
        params: cols.map((c) => {
          if (!(c in value)) throw new Error("웹 값에 없는 열: " + c);
          return value[c] as never;
        }),
      }
    : { sql: "DELETE FROM cabi_note WHERE id=?", params: [id] };
  await d.batch([
    { sql: "PRAGMA defer_foreign_keys = ON" },
    ...triggers.map((t) => ({ sql: `DROP TRIGGER "${t.name}"` })),
    write,
    ...triggers.map((t) => ({ sql: t.sql })),
  ]);
}

describe("웹에서 만든 업무노트 ↔ 데스크탑", () => {
  it("웹 새 노트·간단 편집·서식 편집·잠금을 데스크탑이 열고 고치고 지운다", async () => {
    const d = await openSqlJs();
    await migrate(d);
    const repo = new JournalRepository(d, now);
    const cat = await repo.createCategory("가상 업무", "2026-W50");
    const id = "0192f0c0-0000-7000-8000-000000000001";
    const t0 = "2026-12-08T00:00:00.000Z";

    // 1) 웹 새 노트
    let value = newNote(id, cat.id, "웹에서 만든 노트", t0);
    await applyLikeSync(d, value, id);
    let n = await repo.cabi.note(id);
    expect(n.title).toBe("웹에서 만든 노트");
    desktopSchema.nodeFromJSON(n.content).check();
    expect((await repo.cabi.listNotes(cat.id)).map((x) => x.id)).toContain(id);

    // 2) 웹 간단 편집(문단·제목·글머리·할 일 추가)
    value = applyNoteDocument(
      value,
      "웹 편집 1",
      [
        { index: 0, type: "paragraph", text: "첫 문단" },
        { index: null, type: "heading", text: "소제목" },
        { index: null, type: "bulletList", text: "글머리 항목" },
        { index: null, type: "taskList", text: "할 일", checked: true },
      ],
      "2026-12-08T00:01:00.000Z",
    );
    await applyLikeSync(d, value, id);
    n = await repo.cabi.note(id);
    desktopSchema.nodeFromJSON(n.content).check();
    expect(n.content).toEqual(JSON.parse(value.content));
    expect(n.revision).toBe(2);
    expect(cabiText(n.content)).toBe(value.plain_text);

    // 3) 웹 서식 편집(데스크탑 편집기와 같은 스키마의 문서: 표·색·링크·코드)
    const rich = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "서식 노트" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "굵게", marks: [{ type: "bold" }] },
            {
              type: "text",
              text: " 링크",
              marks: [{ type: "link", attrs: { href: "https://example.invalid" } }],
            },
          ],
        },
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "항목" }] }],
                },
                {
                  type: "tableHeader",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "상태" }] }],
                },
              ],
            },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "가상" }] }],
                },
                { type: "tableCell", content: [{ type: "paragraph" }] },
              ],
            },
          ],
        },
        { type: "codeBlock", content: [{ type: "text", text: "const a = 1;" }] },
      ],
    };
    value = applyRichNoteDocument(value, "웹 서식", rich, "2026-12-08T00:02:00.000Z");
    await applyLikeSync(d, value, id);
    n = await repo.cabi.note(id);
    desktopSchema.nodeFromJSON(n.content).check();
    expect(n.content).toEqual(JSON.parse(value.content));
    expect(n.revision).toBe(3);

    // 4) 데스크탑이 이어서 저장(revision 3 → 4)
    n = await repo.cabi.saveNote(id, n.revision, "데스크탑에서 고침", n.content);
    expect(n.revision).toBe(4);

    // 5) 웹 삭제 잠금 → 데스크탑 삭제 거절, 잠금 해제 후 삭제
    const locked = { ...value, ...{ title: n.title, revision: 4 }, delete_locked: 1 };
    await applyLikeSync(d, locked, id);
    await expect(repo.cabi.removeNote(id, 4)).rejects.toThrow();
    await repo.cabi.setNoteDeleteLock(id, false);
    await repo.cabi.removeNote(id, 4);
    expect(await repo.cabi.listNotes(cat.id)).toHaveLength(0);
  });

  it("데스크탑 서식 노트를 웹이 읽고 제목만·본문 그대로 저장해도 데스크탑 문서가 바뀌지 않는다", async () => {
    const d = await openSqlJs();
    await migrate(d);
    const repo = new JournalRepository(d, now);
    const cat = await repo.createCategory("가상 업무", "2026-W50");
    const content = {
      type: "doc",
      content: [
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [{ type: "paragraph", content: [{ type: "text", text: "가상 할 일" }] }],
            },
          ],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "색 글자", marks: [{ type: "textColor", attrs: { color: "red" } }] },
          ],
        },
      ],
    };
    const made = await repo.cabi.createNote(cat.id, "데스크탑 노트", content as never);
    const [row] = await d.select<Record<string, unknown>>("SELECT * FROM cabi_note WHERE id=?", [made.id]);
    if (!row) throw new Error("노트 행이 없습니다");
    const view = noteDocument(row);
    const saved = applyRichNoteDocument(row, "제목만 바꿈", view.content, "2026-12-08T01:00:00.000Z");
    expect(saved.content).toBe(row.content);
    await applyLikeSync(d, saved, made.id);
    const back = await repo.cabi.note(made.id);
    expect(back.title).toBe("제목만 바꿈");
    expect(back.content).toEqual(made.content);
  });
});
