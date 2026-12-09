// 개선 v30(improve-v30-spec): 우클릭 통일 — 자체 메뉴(메모 상자·크게 보기·⋯가 있는 줄) · 그 밖은 시스템 메뉴 막기 · 편집 칸은 시스템 메뉴
import { test, expect, type Page } from "@playwright/test";

const TODAY = "2026-10-22";

/** 그 자리에서 contextmenu를 보내고 기본 동작(시스템 메뉴)이 막혔는지 */
const blocked = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      const ev = new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: r.left + 4,
        clientY: r.top + 4,
        button: 2,
      });
      el.dispatchEvent(ev);
      return ev.defaultPrevented;
    });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?today=${TODAY}&sample=showcase`);
  await expect(page.getByTestId("week-title")).toContainText("2026-W43");
});

test("메모 상자 우클릭 = 그 상자 메뉴(글·링크·그림), 편집 중 글은 시스템 메뉴", async ({ page }) => {
  const textBox = page.getByTestId("note-box").first();
  await textBox.scrollIntoViewIfNeeded();
  const tb = (await textBox.boundingBox())!;
  await page.mouse.click(tb.x + 30, tb.y + 30, { button: "right" });
  const menu = page.getByTestId("note-box-menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  // 편집 중(글 안)이면 시스템 메뉴(복사·붙여넣기) — 막지 않는다
  await textBox.dblclick();
  expect(await blocked(page, '[data-testid="note-box"] [contenteditable="true"]')).toBe(false);
  await page.keyboard.press("Escape");
});

test("보드 빈 곳·레일 등 메뉴가 필요 없는 곳은 시스템 메뉴를 막고, 입력 칸은 그대로", async ({ page }) => {
  expect(await blocked(page, '[data-testid="week-title"]')).toBe(true);
  expect(await blocked(page, '[data-testid="rail-insights"]')).toBe(true);
  expect(await blocked(page, '[data-testid="search-input"]')).toBe(false);
});

test("⋯ 단추가 있는 줄은 우클릭으로 같은 메뉴(업무 머리·요일 머리)", async ({ page }) => {
  const header = page.getByTestId("category-header").first();
  await header.click({ button: "right", position: { x: 20, y: 10 } });
  await expect(header.locator('[data-context-trigger][aria-expanded="true"]')).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page
    .getByTestId("day-menu-2026-10-22")
    .locator("xpath=ancestor::*[@data-context-menu][1]")
    .click({
      button: "right",
      position: { x: 10, y: 10 },
    });
  await expect(page.getByTestId("day-menu-2026-10-22")).toHaveAttribute("aria-expanded", "true");
});

test("크게 보기: 도구는 글자 없는 아이콘 단추 · 우클릭 = 저장·맞춤·원본 크기·닫기 메뉴(Esc는 메뉴 먼저)", async ({
  page,
}) => {
  const img = page.getByTestId("note-image").first();
  await img.scrollIntoViewIfNeeded();
  const canvas = img.locator("canvas");
  await canvas.click();
  await canvas.click(); // 선택된 그림을 한 번 더 = 크게 보기
  const preview = page.getByTestId("note-image-preview");
  await expect(preview).toBeVisible();
  for (const id of [
    "preview-zoom-out",
    "preview-zoom-in",
    "preview-zoom-fit",
    "preview-zoom-actual",
    "preview-save",
    "preview-close",
  ]) {
    const b = page.getByTestId(id);
    await expect(b).toBeVisible();
    expect((await b.textContent())?.trim()).toBe("");
    await expect(b.locator("svg")).toHaveCount(1);
  }
  const body = (await page.getByTestId("note-image-preview-body").boundingBox())!;
  await page.mouse.click(body.x + body.width / 2, body.y + body.height / 2, { button: "right" });
  const menu = page.getByTestId("note-image-preview-menu");
  await expect(menu.getByRole("menuitem")).toHaveText([
    "이미지로 저장…",
    "화면 맞춤 (0)",
    "원본 크기 (1)",
    "닫기",
  ]);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(preview).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
});
