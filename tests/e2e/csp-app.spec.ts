// 프로덕션 빌드를 실앱 CSP(+ Tauri처럼 nonce) 아래에서 띄워, 화면 전체·메모 편집기·메모 이미지·기존 일지 가져오기·엑셀 내보내기가 CSP를 어기지 않는지.
// (vite.config.ts preview 헤더 = src-tauri/tauri.conf.json의 CSP + 가짜 nonce → 'unsafe-inline'이 무시되는 실앱과 같은 조건)
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { checkPdfRendering } from "./pdf-render-helper";
import { openSettings } from "./settings-helper";
import { requestCode } from "./online-helper";

test("Cabi.NET 블록 노트와 한글 PDF 내보내기 — 실제 CSP 아래에서 외부 요청·정책 위반 없음", async ({
  page,
  context,
}) => {
  await context.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener("securitypolicyviolation", (e) =>
      (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`),
    );
  });
  const external: string[] = [];
  context.on("request", (request) => {
    if (
      !request.url().startsWith("http://localhost:4173/") &&
      !request.url().startsWith("data:") &&
      !request.url().startsWith("blob:")
    )
      external.push(request.url());
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/?today=2026-10-22&sample=showcase");
  await page.getByTestId("week-title").waitFor();
  await page.keyboard.press("Alt+4");
  await page.getByLabel("업무를 선택해 주세요", { exact: true }).selectOption({ index: 1 });
  const popup = page.waitForEvent("popup");
  await page.getByTestId("cabi-new-note").click();
  const note = await popup;
  await note.getByTestId("cabi-note-editor").waitFor();
  await note.getByLabel("노트 제목", { exact: true }).fill("가상 한글 PDF");
  await note.getByTestId("cabi-import-input").setInputFiles({
    name: "가상 문서.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(
      "# 가상 문서\n\n본문 렌더링 검증: 한글 업무 기록과 영문 ABC, 숫자 123을 모두 포함합니다.\n\n| 이름 | 값 |\n| --- | --- |\n| 가상 | 1 |\n\n[예시](https://example.com)",
    ),
  });
  await note.getByRole("dialog").getByRole("button", { name: "현재 위치에 삽입", exact: true }).click();
  await expect(note.locator('[contenteditable="true"] table')).toBeVisible();
  note.on("dialog", (dialog) => void dialog.accept(dialog.defaultValue()));
  const file = note.waitForEvent("download");
  await note.getByRole("button", { name: "내보내기", exact: true }).click();
  await note.getByRole("button", { name: "PDF로 내보내기", exact: true }).click();
  const download = await file;
  expect(download.suggestedFilename()).toContain(".pdf");
  const path = await download.path();
  expect(path).not.toBeNull();
  const { readFile } = await import("node:fs/promises");
  const bytes = await readFile(path!);
  expect(bytes.subarray(0, 4).toString()).toBe("%PDF");
  const { PDFDocument } = await import("pdf-lib");
  expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(0);
  checkPdfRendering(path!);
  const boardPromise = page.waitForEvent("popup");
  await page.getByTestId("cabi-open-board").click();
  const board = await boardPromise;
  await board.getByTestId("note-scroll").waitFor();
  for (const name of ["업무 경과일", "업무 타임라인"]) {
    await board.getByRole("button", { name, exact: true }).click();
  }
  await expect(board.getByTestId("live-widget")).toHaveCount(2);
  await expect(board.locator('[data-widget="timeline"]')).not.toContainText("불러오는 중");
  board.on("dialog", (dialog) => void dialog.accept(dialog.defaultValue()));
  const pngFile = board.waitForEvent("download");
  await board.getByRole("button", { name: "내보내기", exact: true }).click();
  await board.getByRole("menuitem", { name: "이미지(.png)", exact: true }).click();
  const pngDownload = await pngFile;
  const png = await readFile((await pngDownload.path())!);
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(await board.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
  expect(external).toEqual([]);
  expect(await note.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener("securitypolicyviolation", (e) =>
      (window as unknown as { __csp: string[] }).__csp.push(
        `${e.violatedDirective} ${e.blockedURI} ${e.sample}`,
      ),
    );
  });
});

/**
 * 키를 누르고, 편집기(ProseMirror)가 바뀐 선택(있음/없음)을 읽을 때까지 기다린다.
 * 편집기는 selectionchange 이벤트로 선택을 읽는데, 부하가 걸린 헤드리스 브라우저에서는 이 이벤트가 다음 키보다 늦게 올 수 있다
 * (예: → 로 선택을 접은 직후 Enter가 먼저 처리되면 선택된 글이 지워진다). TipTap은 편집기 DOM에 `editor`를 달아 둔다.
 */
async function pressAndSync(page: Page, key: string, selected: boolean) {
  await page.keyboard.press(key);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const ed = (
          document.activeElement as { editor?: { state: { selection: { empty: boolean } } } } | null
        )?.editor;
        return ed ? !ed.state.selection.empty : null;
      }),
    )
    .toBe(selected);
}

const violations = (page: import("@playwright/test").Page) =>
  page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);

test("보드·주간 메모 편집기(서식 전부)·엑셀 내보내기 — CSP 위반 0, 메모 글에 style 속성 없음", async ({
  page,
}) => {
  const external: string[] = [];
  page.on("request", (r) => {
    if (
      !r.url().startsWith("http://localhost:4173/") &&
      !r.url().startsWith("data:") &&
      !r.url().startsWith("blob:")
    )
      external.push(r.url());
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?today=2026-10-22");
  await expect(page.getByTestId("week-title")).toContainText("2026-W43");

  // 요일 머리 ⋯ 메뉴(자리는 CSSOM으로) → 연차 표시, 빈 칸의 직전 기록 가져오기(improve-1026-spec 1·3절)
  await page.getByTestId("day-2026-10-21").hover();
  await page.getByTestId("day-menu-2026-10-21").click();
  await page.getByRole("menuitemradio", { name: "연차(종일)" }).click();
  await expect(page.getByTestId("day-2026-10-21").getByTestId("day-mark")).toHaveText("연차");
  await page.getByTestId("cell-사내 데이터 대시보드-2026-10-22").getByTestId("pull-previous").click();
  await expect(page.getByTestId("cell-사내 데이터 대시보드-2026-10-22").locator("textarea")).toHaveCount(1);

  // 업무 태그 팝오버(자리는 CSSOM) → 새 태그 · 태그 필터 → 안내 띠 → 해제(improve-1026-spec 4~6절)
  await page.getByRole("button", { name: "차세대 정산 시스템 구축 메뉴" }).click();
  await page.getByRole("menuitem", { name: "태그…" }).click();
  await page.keyboard.type("가상태그");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page.getByTestId("tag-filter").click();
  await page.getByRole("menuitemcheckbox", { name: /#가상태그/ }).click();
  await expect(page.getByTestId("tag-filter-banner")).toBeVisible();
  await page.getByRole("menuitem", { name: "필터 해제" }).click();

  // 메모 줌(판을 CSS scale로 — CSSOM) · 오늘 뷰 전환 후 다시 주간 뷰(improve-1026-spec 8·11절)
  await page.getByTestId("note-zoom").selectOption("0.5");
  await page.keyboard.press("Alt+KeyV");
  await expect(page.getByTestId("today-view")).toBeVisible();
  await page.getByTestId("view-week").click();
  await page.getByTestId("note-zoom").selectOption("1");

  // 기록 속 링크 보기·메모 링크 카드(improve-1026-spec 9·10절) — 링크를 눌러도 앱 창이 다른 곳으로 가지 않는다
  await page.getByTestId("cell-협력사 보안 점검-2026-10-22").locator("textarea").first().click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" https://wiki.example.local/csp");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("cell-협력사 보안 점검-2026-10-22").getByTestId("item-view")).toBeVisible();
  await page.getByTestId("note-dock").getByRole("button", { name: "링크 넣기" }).click();
  await page
    .getByTestId("link-dialog")
    .getByRole("textbox", { name: "주소", exact: true })
    .fill("https://wiki.example.local/a");
  await page.getByTestId("link-dialog").getByRole("button", { name: "넣기", exact: true }).click();
  await expect(page.getByTestId("note-link")).toHaveCount(1);

  // 메모: 새 상자 → 제목·크기·색·형광펜·굵게·체크 목록
  const canvas = page.getByTestId("note-canvas");
  const c = (await canvas.boundingBox())!;
  await page.mouse.click(c.x + 600, c.y + 80);
  // 새 상자의 편집기는 다음 프레임에 커서를 받는다 — 받은 뒤에 친다(note.spec newBoxInW44와 같음)
  await expect(page.locator(":focus")).toHaveClass(/note-prose/);
  await page.keyboard.type("가상 회의 정리");
  await page.keyboard.press("Control+Alt+Digit1");
  await page.keyboard.press("Enter");
  await page.keyboard.type("크게 쓴 글");
  await pressAndSync(page, "Shift+Home", true);
  const prose = page.locator(".note-prose").last();
  const toolbar = page.getByTestId("note-toolbar");
  // 서식마다 적용을 기다린다(선택 영역 반영 전에 다음 서식을 누르면 앞 서식이 덮일 수 있다)
  await toolbar.getByLabel("글자 크기").selectOption("xl");
  await expect(prose.locator(".note-fs-xl")).toHaveCount(1);
  await toolbar.getByRole("button", { name: "글자색", exact: true }).click();
  await toolbar.getByRole("radio", { name: "파랑", exact: true }).click();
  await expect(prose.locator(".note-c-blue")).toHaveCount(1);
  await toolbar.getByRole("button", { name: "형광펜" }).click();
  await expect(prose.locator("mark.note-hl")).toHaveCount(1);
  await toolbar.getByRole("button", { name: "굵게 (Ctrl+B)" }).click();
  await expect(prose.locator("strong")).toHaveCount(1);
  await pressAndSync(page, "ArrowRight", false); // 선택 접기(글 끝으로)
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+Shift+Digit9");
  await page.keyboard.type("할 일");

  await expect(prose.locator("h1")).toHaveText("가상 회의 정리");
  await expect(
    prose.locator(".note-fs-xl.note-c-blue, .note-c-blue .note-fs-xl, .note-fs-xl .note-c-blue"),
  ).toHaveCount(1);
  await expect(prose.locator("mark.note-hl")).toHaveCount(1);
  await expect(prose.locator('ul[data-type="taskList"] li')).toHaveCount(1);
  // 우리 서식(크기·색·형광펜)은 클래스로만 — style 속성을 쓰지 않는다(실앱 CSP에서 막히는 방식).
  // (편집기가 CSSOM으로 넣는 스타일은 CSP 대상이 아니어서 아래 위반 0으로 확인한다)
  expect(
    await page
      .locator(
        ".note-prose span[data-size][style], .note-prose span[data-color][style], .note-prose mark[style]",
      )
      .count(),
  ).toBe(0);
  await expect(prose.locator('ul[data-type="taskList"] input[type="checkbox"]')).toHaveAccessibleName(
    "할 일 체크: 할 일",
  );

  // 메모 이미지(N2): 파일에서 넣기 → canvas로 줄여 WebP → data: 주소로 표시(blob: 주소는 실앱 CSP에서 막힘)
  await page.keyboard.press("Escape");
  const b64 = await page.evaluate(() => {
    const cv = document.createElement("canvas");
    [cv.width, cv.height] = [4000, 3000]; // 보통 비율 큰 그림 → 긴 변 1600(improve-v29)
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#2a78d6";
    ctx.fillRect(100, 100, 800, 600);
    return cv.toDataURL("image/png").split(",")[1]!;
  });
  await page
    .getByTestId("note-image-input")
    .setInputFiles({ name: "virtual.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
  // 메모 판은 <canvas>에 그린다(optimize-1031-plan O2) — CSP 아래에서도 그림이 그려지는지
  const img = page.getByTestId("note-image").locator("canvas");
  await expect(img).toHaveAttribute("data-mime", /^image\/(webp|png)$/);
  await expect(img).toHaveAttribute("data-width", "1600");
  await expect(img).toHaveAttribute("data-ready", "true");

  // 기존 일지 가져오기(M3-S0): 양식 엑셀 만들기(ExcelJS) + 표 붙여넣기 → 미리보기 → 가져오기
  await page.keyboard.press("Escape");
  await openSettings(page, "import");
  await page.getByRole("button", { name: "기존 일지 가져오기…" }).click();
  const wizard = page.getByTestId("import-wizard");
  page.once("dialog", (d) => void d.accept(d.defaultValue()));
  const templateDl = page.waitForEvent("download");
  await wizard.getByRole("button", { name: "양식 엑셀 받기" }).click();
  await templateDl;
  await wizard.getByRole("button", { name: "다음" }).click();
  await wizard
    .getByRole("textbox", { name: "표 붙여넣기" })
    .fill("주 시작일\t날짜\t요일\t업무\t세부\t내용\n2026-09-07\t\t화\t가상 업무\t\t가상 기록");
  await wizard.getByRole("button", { name: "붙여 넣은 표 읽기" }).click();
  await wizard.getByRole("button", { name: "가져오기" }).click();
  await expect(page.getByTestId("import-result")).toContainText("기록 1개(1주)");
  await wizard.getByRole("button", { name: "닫기", exact: true }).click();

  // 엑셀 내보내기(ExcelJS 지연 로딩 포함)
  await page.keyboard.press("Escape");
  await page.keyboard.press("Alt+KeyE");
  page.once("dialog", (d) => void d.accept(d.defaultValue()));
  const download = page.waitForEvent("download");
  await page.getByTestId("export-dialog").getByRole("button", { name: "저장 위치 선택…" }).click();
  await download;

  expect(await violations(page)).toEqual([]);
  expect(external).toEqual([]);
});

test("인사이트(경과 지도·타임라인·검색·연결 메모·월 단위) — CSP 위반 0", async ({ page }) => {
  await page.goto("/?today=2026-10-22&sample=insights");
  await expect(page.locator(":focus")).toHaveValue("테스트 데이터 이관 스크립트 작성 착수");
  await page.keyboard.press("Alt+Digit3");
  await expect(page.getByTestId("journey-map")).toBeVisible();
  await expect(page.getByTestId("timeline-week").first()).toBeVisible();
  await page.getByTestId("insight-period").selectOption("all");
  await page.getByTestId("month-folded").first().click();
  await page.getByTestId("insight-search").fill("배포");
  await page.getByTestId("memo-chip").first().click();
  await expect(page.getByTestId("memo-box")).toBeVisible();
  await page.getByTestId("journey-map").getByRole("button", { name: "월", exact: true }).click();
  await page.getByTestId("journey-map").getByRole("button", { name: "표로 보기" }).click();
  await expect(page.getByTestId("journey-map").locator("table")).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test("인사이트 활동 개요(히트맵·툴팁·연간·표·업무 고르기) — CSP 위반 0", async ({ page }) => {
  await page.goto("/?today=2026-10-22&sample=insights");
  await expect(page.locator(":focus")).toHaveValue("테스트 데이터 이관 스크립트 작성 착수");
  await page.keyboard.press("Alt+Digit3");
  await page.getByTestId("insight-tab-overview").click();
  await expect(page.getByTestId("heat-row")).toHaveCount(3);
  await page.locator('[data-heat-cat="cat-a"] [data-heat-key="2026-10-12"]').hover();
  await expect(page.getByTestId("heat-tip")).toBeVisible();
  await page.getByTestId("heat-unit-week").click();
  await page.getByTestId("heat-table-toggle").click();
  await expect(page.getByTestId("heat-table")).toBeVisible();
  await page.getByTestId("insight-pick").click();
  await page.getByTestId("pick-option").first().click();
  await expect(page.getByTestId("heat-row")).toHaveCount(2);
  expect(await violations(page)).toEqual([]);
});

test("메모 관계선(잇기·선 도구·이름표·미니맵) — CSP 위반 0", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?today=2026-10-22");
  await expect(page.getByTestId("week-title")).toContainText("2026-W43");
  await page.keyboard.press("Alt+ArrowRight");
  await expect(page.getByTestId("note-empty")).toBeVisible();
  const c = (await page.getByTestId("note-canvas").boundingBox())!;
  for (const [x, y, text] of [
    [40, 30, "가상 원인"],
    [460, 160, "가상 결과"],
  ] as const) {
    await page.mouse.click(c.x + x, c.y + y);
    await expect(page.locator(":focus")).toHaveClass(/note-prose/);
    await page.keyboard.type(text);
    await page.keyboard.press("Escape");
  }
  const a = page.getByTestId("note-box").filter({ hasText: "가상 원인" });
  await a.click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("l");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("note-edge")).toHaveCount(1);
  await page.getByTestId("edge-toolbar").getByRole("button", { name: "점선" }).click();
  await page.keyboard.press("Enter");
  await page.getByTestId("edge-label-input").fill("원인");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("note-edge-label")).toHaveText("원인");
  expect(await violations(page)).toEqual([]);
});

test("메모 여러 항목 연결(여러 줄 띠·고르기 목록·접기) — CSP 위반 0", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?today=2026-10-22");
  await expect(page.getByTestId("note-box").first()).toBeVisible();
  const c = (await page.getByTestId("note-canvas").boundingBox())!;
  await page.mouse.click(c.x + 640, c.y + 40);
  await expect(page.locator(":focus")).toHaveClass(/note-prose/);
  await page.keyboard.type("가상 연결 메모");
  await page.keyboard.press("Escape");
  const box = page.locator("[data-box-id]", {
    has: page.locator(".note-prose", { hasText: "가상 연결 메모" }),
  });
  await box.hover();
  await box.getByRole("button", { name: "상자 메뉴" }).click();
  await page.getByTestId("link-pick-open").click();
  const items = page.getByTestId("link-pick-item");
  for (let i = 0; i < 5; i++) await items.nth(i).click();
  await page.keyboard.press("Escape");
  await expect(box.getByTestId("link-line")).toHaveCount(4);
  await box.getByTestId("link-more").click();
  await expect(box.getByTestId("link-line")).toHaveCount(5);
  expect(await violations(page)).toEqual([]);
});

test("메모 보드 스냅샷(PNG 저장·엑셀 메모 보드 시트) — CSP 위반 0", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?today=2026-10-22");
  await expect(page.getByTestId("note-box").first()).toBeVisible();
  await page.getByTestId("snapshot-button").click();
  page.once("dialog", (d) => void d.accept(d.defaultValue()));
  const png = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "PNG 그림으로 저장…" }).click();
  await png;
  await expect(page.getByText(/메모 보드 그림을 저장했습니다/)).toBeVisible();
  await page.keyboard.press("Alt+KeyE");
  await page.getByTestId("export-snapshots").check();
  page.once("dialog", (d) => void d.accept(d.defaultValue()));
  const xlsx = page.waitForEvent("download");
  await page.getByTestId("export-dialog").getByRole("button", { name: "저장 위치 선택…" }).click();
  await xlsx;
  expect(await violations(page)).toEqual([]);
});

// C-5 실기에서 발견: Preview 화면 CSP(connect-src = 앱 내부 통신만)에서는 sql.js가 wasm 파일을 fetch할 수 없다.
// 프로덕션 빌드에 Tauri Preview CSP를 그대로 씌워 온라인 사본(원본 읽기 → 미리 보기 → 게시)이 도는지
test("Preview CSP 그대로: 온라인 사본 — wasm을 받아 오지 않고 미리 보기·게시·온라인 공간 열기, CSP 차단 0", async ({
  page,
}) => {
  const csp = (
    JSON.parse(readFileSync("src-tauri/tauri.preview.conf.json", "utf8")) as {
      app: { security: { csp: string } };
    }
  ).app.security.csp.replace(
    "style-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' 'nonce-wjbTest'",
  );
  const blocked: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused/.test(m.text())) blocked.push(m.text());
  });
  await page.route("**/*", async (route) => {
    // 시험이 끝나 페이지가 닫히는 순간의 요청은 응답할 곳이 없다 — 그 오류만 무시
    try {
      const r = await route.fetch();
      await route.fulfill({ response: r, headers: { ...r.headers(), "content-security-policy": csp } });
    } catch (e) {
      if (!/disposed|closed/i.test(String(e))) throw e;
    }
  });
  await page.goto("/?profile=connected-preview");
  await page.getByTestId("preview-email-input").fill("virtual@example.invalid");
  await requestCode(page);
  await page.getByTestId("preview-code-input").fill("12345678");
  await page.getByRole("button", { name: "로그인" }).click();
  await page.getByTestId("online-create-open").click();
  await page.getByTestId("create-next").click();
  await page.getByTestId("copy-pick").click();
  await expect(page.getByTestId("copy-summary")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("copy-start").click();
  await expect(page.getByTestId("copy-done")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("create-online-close").click();
  // D-4: 내 온라인 공간 → 열기 → 앱 화면(같은 CSP 아래)
  await page.getByTestId("online-space-open").click();
  await expect(page.getByTestId("online-workspace")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("rail-settings")).toBeVisible({ timeout: 30_000 });
  expect(blocked).toEqual([]);
});
