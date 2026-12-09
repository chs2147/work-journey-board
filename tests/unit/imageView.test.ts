// 그림 크게 보기 확대·축소·이동 계산(improve-v29-spec 2절)
import { describe, it, expect } from "vitest";
import { canPan, clampView, fitScale, fitView, maxScale, panBy, zoomAt } from "../../src/domain/imageView";

const W = 1200,
  H = 6000,
  VW = 1440,
  VH = 860;

describe("imageView", () => {
  it("맞춤 = 화면에 다 들어오는 배율(원본보다 크게는 안 함), 가운데", () => {
    const s = fitScale(W, H, VW, VH);
    expect(s).toBeCloseTo((VH - 32) / H);
    const v = fitView(W, H, VW, VH);
    expect(v.x).toBeCloseTo((VW - W * s) / 2);
    expect(v.y).toBeCloseTo((VH - H * s) / 2);
    expect(fitScale(200, 100, VW, VH)).toBe(1);
    expect(canPan(v, W, H, VW, VH)).toBe(false);
  });
  it("누른 점을 그대로 둔 채 확대, 맞춤보다 작게·8배보다 크게는 안 됨", () => {
    const v = fitView(W, H, VW, VH);
    const px = VW / 2,
      py = 300;
    const ix = (px - v.x) / v.scale,
      iy = (py - v.y) / v.scale;
    const z = zoomAt(v, 1, px, py, W, H, VW, VH);
    expect(z.scale).toBe(1);
    expect((px - z.x) / z.scale).toBeCloseTo(ix, 0);
    expect((py - z.y) / z.scale).toBeCloseTo(iy, 0);
    expect(zoomAt(v, 0.001, px, py, W, H, VW, VH).scale).toBeCloseTo(v.scale);
    expect(zoomAt(v, 100, px, py, W, H, VW, VH).scale).toBe(maxScale(W, H, VW, VH));
    expect(canPan(z, W, H, VW, VH)).toBe(true);
  });
  it("이동은 그림 끝을 넘지 않는다", () => {
    const z = zoomAt(fitView(W, H, VW, VH), 1, VW / 2, 0, W, H, VW, VH);
    const top = panBy(z, 0, 99999, W, H, VW, VH);
    expect(top.y).toBe(0);
    const bottom = panBy(z, 0, -99999, W, H, VW, VH);
    expect(bottom.y).toBe(VH - H);
    // 폭이 화면보다 작으면 가로는 늘 가운데
    expect(top.x).toBe((VW - W) / 2);
    expect(clampView({ scale: 1, x: -500, y: 0 }, W, H, VW, VH).x).toBe((VW - W) / 2);
  });
});
