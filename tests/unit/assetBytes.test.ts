// @vitest-environment node
// 1.55.3: 그림 크기(bytes) — base64 채움 글자를 뺀 실제 크기, 예전 판이 잘못 적은 값은 일지를 열 때 바로잡는다.
import { describe, expect, it } from "vitest";
import { base64ByteLength } from "../../src/domain/assetBytes";
import { openSqlJs } from "../../src/data/drivers/sqlJs";
import { migrate } from "../../src/data/migrate";
import { JournalRepository } from "../../src/data/repository";
import { openJournalAt } from "../../src/data/session";
import { createFakeFs } from "../../src/platform/fakeFs";

const now = () => new Date(2026, 10, 30, 9, 0);
const b64 = (n: number) => Buffer.alloc(n, 7).toString("base64");

describe("그림 크기", () => {
  it("채움 글자(=·==)를 뺀 실제 바이트 수", () => {
    for (const n of [1, 2, 3, 4, 5, 6, 1000, 1001, 1002]) expect(base64ByteLength(b64(n))).toBe(n);
  });

  it("업무노트·업무 메모보드·주간 메모 그림 모두 실제 크기로 적는다", async () => {
    const d = await openSqlJs();
    await migrate(d);
    const repo = new JournalRepository(d, now);
    const cat = await repo.createCategory("가상 업무", "2026-W48");
    const note = await repo.cabi.createNote(cat.id);
    for (const n of [1, 2, 3]) {
      const image = { mime: "image/png", data: b64(n), width: 1, height: 1 } as never;
      const a = await repo.cabi.addAsset("note", note.id, image);
      expect((await repo.cabi.asset(a))?.bytes).toBe(n);
      const w = await repo.addNoteAsset("2026-W48", image);
      expect((await repo.getNoteAsset(w))?.bytes).toBe(n);
    }
  });

  it("일지를 열 때 예전 판이 잘못 적은 크기만 바로잡는다(그림 본문은 그대로)", async () => {
    const fs = createFakeFs((bytes, label) => openSqlJs(undefined, bytes, label));
    await fs.ensureDir("/d/WJ");
    let db = await openJournalAt(fs, "/d/WJ", now);
    const repo = new JournalRepository(db, now);
    const cat = await repo.createCategory("가상 업무", "2026-W48");
    const note = await repo.cabi.createNote(cat.id);
    const bad = await repo.cabi.addAsset("note", note.id, {
      mime: "image/png",
      data: b64(2),
      width: 1,
      height: 1,
    } as never);
    const ok = await repo.cabi.addAsset("note", note.id, {
      mime: "image/png",
      data: b64(3),
      width: 1,
      height: 1,
    } as never);
    const wk = await repo.addNoteAsset("2026-W48", {
      mime: "image/png",
      data: b64(1),
      width: 1,
      height: 1,
    } as never);
    // 1.20.0~1.55.2가 남긴 값(채움 글자를 빼지 않음) — 업무 메모보드 → 주간 메모 복제로 note_asset에도 옮겨 감
    await db.execute("UPDATE cabi_asset SET bytes = 3 WHERE id = ?", [bad]);
    await db.execute("UPDATE note_asset SET bytes = 3 WHERE id = ?", [wk]);
    await db.close();
    db = await openJournalAt(fs, "/d/WJ", now);
    const rows = await db.select<{ id: string; bytes: number; data: string }>(
      "SELECT id, bytes, data FROM cabi_asset UNION ALL SELECT id, bytes, data FROM note_asset",
    );
    const by = new Map(rows.map((r) => [r.id, r]));
    expect(by.get(bad)).toMatchObject({ bytes: 2, data: b64(2) });
    expect(by.get(ok)).toMatchObject({ bytes: 3, data: b64(3) });
    expect(by.get(wk)).toMatchObject({ bytes: 1, data: b64(1) });
    await db.close();
  });
});
