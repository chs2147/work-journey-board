// 개선 v28(improve-v28-spec): Cabi.NET 업무노트 끌어서 순서 바꾸기 · 인사이트 업무 경과 마크다운 저장
import { test, expect, type Page } from "@playwright/test";

const TODAY = "2026-10-22"; // 2026-W43

async function hub(page: Page) {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/?today=${TODAY}&sample=showcase`);
  await expect(page.getByTestId("week-title")).toContainText("2026-W43");
  const ids = await page
    .getByTestId("category-header")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-category-id")!).slice(0, 2));
  await page.evaluate(async (cats) => {
    const { cabiClient } = await import("../../src/ui/cabinet/cabiService" + ".ts");
    for (const [i, t] of ["가상 노트 가", "가상 노트 나", "가상 노트 다", "가상 노트 라"].entries())
      await cabiClient().createNote(cats[i % 2]!, t);
  }, ids);
  await page.keyboard.press("Alt+4");
  await expect(page.getByTestId("cabi-hub")).toBeVisible();
}

const titles = (page: Page) => page.getByTestId("cabi-note-row").locator("strong").allTextContents();

test("Cabi.NET: 업무노트 손잡이를 다른 줄 위·아래에 놓으면 표시 순서가 바뀌고 다른 묶음을 다녀와도 유지된다", async ({
  page,
}) => {
  await hub(page);
  const rows = page.getByTestId("cabi-note-row");
  await expect.poll(async () => rows.count()).toBeGreaterThanOrEqual(3);
  const before = await titles(page);
  const lastRow = rows.nth(before.length - 1);
  const grip = lastRow.getByRole("button", { name: "보드로 끌어 원본 연결" });
  // 맨 아래 노트 → 첫 줄 위쪽 반에 놓기 = 맨 위로
  await grip.dragTo(rows.nth(0), { targetPosition: { x: 40, y: 4 } });
  const moved = before[before.length - 1]!;
  await expect.poll(async () => (await titles(page))[0]).toBe(moved);
  expect(await titles(page)).toEqual([moved, ...before.slice(0, -1)]);

  // 첫 노트 → 둘째 줄 아래쪽 반 = 둘째 뒤로
  const now = await titles(page);
  await rows
    .nth(0)
    .getByRole("button", { name: "보드로 끌어 원본 연결" })
    .dragTo(rows.nth(1), { targetPosition: { x: 40, y: 30 } });
  await expect.poll(async () => (await titles(page)).slice(0, 2)).toEqual([now[1], now[0]]);
  const saved = await titles(page);

  // 다른 묶음을 다녀와도(다시 읽어도) 같은 순서
  const groups = page.locator(
    '[data-testid^="cabinet-group-"]:not([data-testid$="__all__"]):not([data-testid$="__none__"])',
  );
  await groups.nth(0).click();
  await page.getByTestId("cabinet-group-__all__").click();
  await expect.poll(async () => titles(page)).toEqual(saved);
});

test("인사이트: [마크다운 저장] = 경과 복사와 같은 범위를 .md 파일로(주 ##·날짜 ###·연결 메모 인용)", async ({
  page,
}) => {
  await page.goto(`/?today=${TODAY}&sample=insights`);
  await expect(page.getByTestId("week-title")).toContainText("2026-W43");
  await page.getByTestId("rail-insights").click();
  const save = page.getByTestId("insight-save-md");
  await expect(save).toBeVisible();
  // 경과 복사 바로 옆
  const [copyBox, saveBox] = await Promise.all([
    page.getByTestId("insight-copy").boundingBox(),
    save.boundingBox(),
  ]);
  expect(Math.abs(copyBox!.y - saveBox!.y)).toBeLessThan(4);
  let asked = "";
  page.once("dialog", (d) => {
    asked = d.defaultValue();
    void d.accept(d.defaultValue());
  });
  const download = page.waitForEvent("download");
  await save.click();
  const file = await download;
  expect(asked).toMatch(/업무경과_가상 정산 시스템 구축_2026-W32~W43\.md$/);
  const text = await (await import("node:fs/promises")).readFile((await file.path())!, "utf8");
  expect(text.split("\n")[0]).toBe("# 업무 경과 — 가상 정산 시스템 구축");
  expect(text).toContain("- 기간: 2026-W32 ~ 2026-W43");
  expect(text).toContain("## 2026-W42 (10/12~10/18)");
  expect(text).toContain("### (화) 10/13");
  expect(text).toMatch(/\n {2}> \[메모\] 배포 순서 확인 필요/);
  expect(text).toContain("*(2026-W37~W38 기록 없음)*");
  await expect(
    page.getByText("업무경과_가상 정산 시스템 구축_2026-W32~W43.md", { exact: false }),
  ).toBeVisible();
});
