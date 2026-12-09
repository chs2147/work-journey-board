// 메모·업무노트 그림 저장 크기(improve-v29-spec 1절) — 로컬·온라인 공간 같은 규칙
import { describe, it, expect } from "vitest";
import { fitImage, IMAGE_MAX_EDGE, IMAGE_MAX_PIXELS } from "../../src/domain/note";

describe("fitImage", () => {
  it("작은 그림·보통 화면 캡처는 그대로", () => {
    expect(fitImage(1280, 720)).toEqual({ width: 1280, height: 720 });
    expect(fitImage(1920, 1080)).toEqual({ width: 1920, height: 1080 });
  });
  it("보통 비율 큰 사진은 예전처럼 긴 변 1600", () => {
    expect(fitImage(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitImage(3000, 3000)).toEqual({ width: 1600, height: 1600 });
  });
  it("넓은 고해상도 캡처는 짧은 변 1200", () => {
    expect(fitImage(2880, 1800)).toEqual({ width: 1920, height: 1200 });
  });
  it("세로·가로로 긴 스크롤 캡처는 짧은 변을 지킨다(예전 로컬 480×1600)", () => {
    expect(fitImage(1200, 4000)).toEqual({ width: 1200, height: 4000 });
    expect(fitImage(4000, 1200)).toEqual({ width: 4000, height: 1200 });
    const r = fitImage(2400, 20000); // 고해상도 화면 스크롤 캡처
    expect(r.width).toBeGreaterThan(900);
    expect(r.width * r.height).toBeLessThanOrEqual(IMAGE_MAX_PIXELS + r.width + r.height);
  });
  it("화소·긴 변 한도 — 아주 긴 캡처도 짧은 변 1200을 지킨다(hotfix 1.57.1, 1.57.0은 1200×12000 → 894×8944)", () => {
    expect(fitImage(1200, 12000)).toEqual({ width: 1200, height: 12000 });
    expect(fitImage(1440, 30000)).toEqual({ width: 1200, height: 25000 });
    const a = fitImage(1200, 40000);
    expect(Math.max(a.width, a.height)).toBeLessThanOrEqual(IMAGE_MAX_EDGE);
    const b = fitImage(800, 30000);
    expect(Math.max(b.width, b.height)).toBeLessThanOrEqual(IMAGE_MAX_EDGE);
    expect(b.height / b.width).toBeCloseTo(30000 / 800, 0);
  });
});
