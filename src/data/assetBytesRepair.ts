// 그림 크기 숫자 바로잡기(1.55.3): 1.20.0~1.55.2의 업무노트·업무 메모보드 그림은 `bytes`를 채움 글자를 빼지 않고 적어
// 실제보다 1~2 크게 남았다(업무 메모보드 → 주간 메모 복제로 note_asset에도 옮겨 감). 온라인 동기화·이관이 이 값을 검사해
// 보내기가 멈췄다(`ASSET_ENCODING`). 일지를 열 때 다른 행만 실제 크기로 고친다 — 그림 본문·구조(v20)는 그대로.
// 온라인 공간 사본에서는 표의 바꾸기 트리거가 보낼 목록에 넣어 서버로 간다.
import type { SqlDriver, SqlStatement } from "./driver";

/** SQLite 정수 나눗셈 = 내림 — `base64ByteLength`(domain/assetBytes.ts)와 같은 계산 */
const EXACT =
  "((length(data) * 3) / 4 - CASE WHEN data LIKE '%==' THEN 2 WHEN data LIKE '%=' THEN 1 ELSE 0 END)";

export const ASSET_BYTES_REPAIR: SqlStatement[] = ["note_asset", "cabi_asset"].map((t) => ({
  sql: `UPDATE ${t} SET bytes = ${EXACT} WHERE typeof(data) = 'text' AND bytes <> ${EXACT}`,
  params: [],
}));

/** 고친 행이 있을 때만 쓰기(대부분 일지는 0건 — 읽기만) */
export async function repairAssetBytes(d: SqlDriver): Promise<number> {
  let bad = 0;
  for (const t of ["note_asset", "cabi_asset"]) {
    const rows = await d
      .select<{ n: number }>(
        `SELECT count(*) AS n FROM ${t} WHERE typeof(data) = 'text' AND bytes <> ${EXACT}`,
      )
      .catch(() => [{ n: 0 }]);
    bad += Number(rows[0]?.n ?? 0);
  }
  if (bad) await d.batch(ASSET_BYTES_REPAIR);
  return bad;
}
