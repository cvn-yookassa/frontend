import { test, expect } from "@playwright/test";

test("Поиск, недавние диалоги и границы редактора", async ({ page }) => {
  const auth = await page.request.get("/auth/demo-accounts");
  await page.request.post("/auth/demo/start", {
    form: {
      csrf_token: auth.headers()["x-csrf-token"],
      persona_key: "alpha-owner",
    },
  });
  await page.goto("/");
  const recent = page.getByRole("region", { name: "Недавние диалоги" });
  await expect(page.locator("main").getByText("Недавние")).toHaveCount(0);
  await page.getByRole("button", { name: "Раскрыть панель" }).click();
  await recent.getByRole("button").first().click();
  await expect(
    page.getByRole("heading", { name: "Разбор завершён" }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("A19");
  await page
    .getByRole("region", { name: "Результаты поиска" })
    .getByRole("button", { name: /Заказ A19/ })
    .click();
  await expect(page.locator(".thread")).toContainText("A19");
  await search.fill("Конструктор");
  await search.press("Enter");
  const canvas = page.locator(".canvas");
  await expect(canvas).toBeVisible();
  for (const [width, height] of [
    [1440, 900],
    [1280, 650],
    [390, 700],
    [360, 540],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(async () => (await canvas.boundingBox()).height)
      .toBeGreaterThan(height * 0.4);
    const box = await canvas.boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(height + 1);
    expect(
      await page
        .locator(".scroll-area")
        .evaluate((e) => e.scrollHeight - e.clientHeight),
    ).toBeLessThanOrEqual(1);
  }
  await page.getByRole("button", { name: "Показать свойства" }).click();
  const inspector = await page.locator(".workflow-inspector").boundingBox();
  expect(inspector.y + inspector.height).toBeLessThanOrEqual(541);
});
