import { expect, heading, nav, test } from "./workspace.ts";

test("UX-01 creates and updates items in every module", async ({ page }) => {
  await page.goto("/task");
  await page.getByLabel("新任務名稱").fill("準備展示環境");
  await page.getByRole("button", { name: "新增任務" }).click();
  const status = page.getByLabel("「準備展示環境」的狀態");
  await expect(status).toHaveValue("todo");
  await status.selectOption("done");
  await page.getByRole("link", { name: "完成", exact: true }).click();
  await expect(status).toHaveValue("done");

  await nav(page, "聊天").click();
  await page.getByLabel("訊息內容").fill("大家好");
  await page.getByRole("button", { name: "傳送" }).click();
  await expect(page.getByText("大家好", { exact: true })).toBeVisible();

  await nav(page, "雲端硬碟").click();
  await page.getByRole("button", { name: "新增檔案" }).click();
  await page.getByLabel("檔案名稱").fill("簡報.pptx");
  await page.getByLabel("大小（KB）").fill("20");
  await page.getByRole("button", { name: "新增", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByText("簡報.pptx")).toBeVisible();
  await page.getByRole("button", { name: "刪除 簡報.pptx" }).click();
  await expect(page.getByText("簡報.pptx")).toBeHidden();

  await nav(page, "首頁").click();
  await expect(page.getByRole("listitem").filter({ hasText: "任務" }).getByText("4")).toBeVisible();
});

test("UX-02 rejects invalid input without creating an item", async ({ page }) => {
  const mutations: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") mutations.push(request.url());
  });
  await page.goto("/task");
  await page.getByRole("button", { name: "新增任務" }).click();
  await expect(page.getByRole("alert")).toContainText("1 到 200");
  await nav(page, "聊天").click();
  await page.getByLabel("訊息內容").fill("字".repeat(1001));
  await page.getByRole("button", { name: "傳送" }).click();
  await expect(page.getByRole("alert")).toContainText("1 到 1000");
  await nav(page, "雲端硬碟").click();
  await page.getByRole("button", { name: "新增檔案" }).click();
  await page.getByLabel("檔案名稱").fill("a.txt");
  await page.getByRole("button", { name: "新增", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("名稱需為");
  expect(mutations).toEqual([]);
});

test("UX-03 shows a failed domain without hiding the others", async ({ page, stack, problems }) => {
  stack.fixture.setDown("drive", true);
  await page.goto("/");
  const card = page.getByRole("listitem").filter({ hasText: "雲端硬碟" });
  await expect(card.getByText("暫時無法取得")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "任務" }).getByText("3")).toBeVisible();
  await nav(page, "雲端硬碟").click();
  await expect(page.getByRole("alert")).toContainText("無法載入檔案");
  stack.fixture.setDown("drive", false);
  await page.getByRole("button", { name: "重試" }).click();
  await expect(page.getByText("會議紀錄.md")).toBeVisible();
  problems.length = 0;
});

test("UX-04 works on a phone-sized screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/");
  await expect(nav(page, "任務")).toBeHidden();
  await page.getByRole("button", { name: "開啟選單" }).click();
  await nav(page, "任務").click();
  await expect(heading(page, "任務")).toBeVisible();
  await expect(nav(page, "任務")).toBeHidden();
  for (const path of ["/", "/chat", "/drive", "/task"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
  }
});
