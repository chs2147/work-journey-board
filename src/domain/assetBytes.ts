// 그림 base64 → 실제 바이트 수(1.55.3). 끝 채움 글자(`=`·`==`)를 뺀다 — 주간 메모·업무노트·업무 메모보드 그림이 같은 계산을 쓴다.
// 온라인 동기화·이관은 행의 `bytes`가 실제 크기와 같은지 엄격히 본다(workspace-map-core `ASSET_ENCODING`).
export function base64ByteLength(b64: string): number {
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}
