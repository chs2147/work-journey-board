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

test("인사이트: [내보내기] = 경과 복사와 같은 범위를 .md 파일로(주 ##·날짜 ###·연결 메모 인용)", async ({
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

const TEMPLATE = `[업무] 가상 협력사 점검 지원
시작일: 2026-10-21
마감일: 2026-10-30
태그: #가상점검

[할 일]
- 점검 체크리스트 받기 (마감 10/23)
  - 담당자 연락처 확인
- 현장 점검 일정 잡기
담당: 가상 담당자

[원문]
안녕하세요, 가상 점검 안내입니다.

[링크]
- 점검 안내 https://intra.example.local/security/2026`;

test("업무 가져오기: [업무 추가] ▾ › 가져오기… → 미리보기 → 업무·할 일·노트·링크 → [되돌리기]", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto(`/?today=${TODAY}&sample=showcase`);
  await expect(page.getByTestId("week-title")).toContainText("2026-W43");
  await page.getByTestId("category-add-more").click();
  await page.getByTestId("task-import-open").click();
  const dlg = page.getByTestId("task-import");
  await expect(dlg.getByRole("heading", { name: "업무 가져오기" })).toBeVisible();
  await expect(dlg.getByTestId("task-import-add")).toBeDisabled();
  await dlg.getByTestId("task-import-text").fill(TEMPLATE);
  await expect(dlg.getByTestId("task-import-name")).toHaveText("가상 협력사 점검 지원");
  await expect(dlg.getByTestId("task-import-items").locator("li")).toHaveCount(3);
  await expect(dlg.getByTestId("task-import-warn")).toContainText("담당: 가상 담당자");
  await dlg.getByTestId("task-import-text").press("Control+Enter");
  await expect(dlg).toHaveCount(0);
  await expect(
    page.getByText("‘가상 협력사 점검 지원’ 업무를 만들었습니다 — 할 일 3 · 노트 1 · 링크 1"),
  ).toBeVisible();
  const header = page.getByTestId("category-header").filter({ hasText: "가상 협력사 점검 지원" });
  await expect(header).toBeVisible();
  await expect(page.getByTestId("important-panel")).toContainText("점검 체크리스트 받기");
  // Cabi.NET에 노트·링크
  await page.keyboard.press("Alt+4");
  await expect(
    page.getByTestId("cabi-note-row").filter({ hasText: "가상 협력사 점검 지원 10/21" }),
  ).toBeVisible();
  await page.keyboard.press("Alt+1");
  await page.getByRole("button", { name: "되돌리기" }).last().click();
  await expect(page.getByText("‘가상 협력사 점검 지원’ 가져오기를 되돌렸습니다")).toBeVisible();
  await expect(header).toHaveCount(0);
});

test("업무 가져오기: 원문 → 초안 · 같은 이름 업무에 더하기 · Ctrl+Shift+I · 내 템플릿 저장", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto(`/?today=${TODAY}&sample=showcase`);
  await expect(page.getByTestId("week-title")).toContainText("2026-W43");
  const name = "차세대 정산 시스템 구축";
  await page.keyboard.press("Control+Shift+KeyI");
  const dlg = page.getByTestId("task-import");
  await expect(dlg).toBeVisible();
  await dlg
    .getByTestId("task-import-text")
    .fill(`제목: ${name}\n\n1. 가상 후속 확인 (10/27까지)\n2. 가상 회의록 공유`);
  await expect(dlg.getByTestId("task-import-add")).toBeDisabled();
  await dlg.getByTestId("task-import-draft").click();
  await expect(dlg.getByTestId("task-import-text")).toHaveValue(new RegExp(`^# 업무: ${name}`));
  await expect(dlg.getByTestId("task-import-mode-existing")).toHaveAttribute("aria-checked", "true");
  // 내 템플릿 저장
  await dlg.getByTestId("task-import-tab-mine").click();
  await dlg.getByTestId("task-import-mine-name").fill("가상 후속 틀");
  await dlg.getByTestId("task-import-mine-save").click();
  await expect(dlg.getByTestId("task-import-tab-mine")).toHaveText("내 템플릿 (1)");
  await dlg.getByTestId("task-import-tab-paste").click();
  await dlg.getByTestId("task-import-add").click();
  await expect(page.getByText(`‘${name}’ 업무에 더했습니다 — 할 일 2 · 노트 1 · 링크 0`)).toBeVisible();
  await expect(page.getByTestId("category-header").filter({ hasText: name })).toHaveCount(1);
  await expect(page.getByText("가상 후속 확인").first()).toBeVisible();
});

test("업무 가져오기: AI가 준 마크다운 .md 파일 열기 · 줄바꿈이 빠진 한 줄 글도 미리보기", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto(`/?today=${TODAY}&sample=showcase`);
  await expect(page.getByTestId("week-title")).toContainText("2026-W43");
  await page.keyboard.press("Control+Shift+KeyI");
  const dlg = page.getByTestId("task-import");
  const md = [
    "```markdown",
    "# 업무: 가상 마크다운 업무",
    "",
    "- 시작일: 2026-10-20",
    "- 마감일: 2026-10-29",
    "",
    "## 할 일",
    "",
    "- [ ] 가상 자료 정리 (마감 10/23)",
    "  - [ ] 가상 세부 확인",
    "- [ ] 가상 공유",
    "",
    "## 원문",
    "",
    "가상 메일 본문입니다.",
    "",
    "## 링크",
    "",
    "- [가상 안내](https://intra.example.local/md)",
    "```",
  ].join("\n");
  await dlg.getByTestId("task-import-file").setInputFiles({
    name: "가상-업무.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(md, "utf8"),
  });
  await expect(dlg.getByTestId("task-import-name")).toHaveText("가상 마크다운 업무");
  await expect(dlg.getByTestId("task-import-items").locator("li")).toHaveCount(3);
  await expect(dlg.getByTestId("task-import-original")).toHaveText("가상 메일 본문입니다.");
  await expect(dlg.getByTestId("task-import-warn")).toHaveCount(0);

  // 사내 AI 화면에서 복사하며 줄바꿈이 모두 빠진 경우
  await dlg
    .getByTestId("task-import-text")
    .fill(
      "# 업무: 가상 한 줄 업무 - 시작일: 2026-10-21 ## 할 일 - [ ] 가상 하나 (마감 10/24) - [ ] 가상 둘 ## 원문 가상 원문 ## 링크 - [가상 링크](https://intra.example.local/flat)",
    );
  await expect(dlg.getByTestId("task-import-name")).toHaveText("가상 한 줄 업무");
  await expect(dlg.getByTestId("task-import-items").locator("li")).toHaveCount(2);
  await dlg.getByTestId("task-import-add").click();
  await expect(
    page.getByText("‘가상 한 줄 업무’ 업무를 만들었습니다 — 할 일 2 · 노트 1 · 링크 1"),
  ).toBeVisible();
});
