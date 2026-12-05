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
  const searchBounds = await page
    .getByRole("searchbox")
    .locator("..")
    .boundingBox();
  const deskBounds = await page.locator(".desk").boundingBox();
  expect(
    Math.abs(
      searchBounds.x +
        searchBounds.width / 2 -
        deskBounds.x -
        deskBounds.width / 2,
    ),
  ).toBeLessThan(2);
  const prevented = await page.evaluate(
    () =>
      !window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "л",
          code: "KeyK",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
  );
  expect(prevented).toBe(true);
  await expect(page.getByRole("searchbox")).toBeFocused();
  await page.keyboard.press("Escape");
  const recent = page.getByRole("region", { name: "Недавние диалоги" });
  await expect(page.locator("main").getByText("Недавние")).toHaveCount(0);
  await page.getByRole("button", { name: "Раскрыть панель" }).click();
  const switcher = page.getByRole("button", { name: /^Сменить магазин/ });
  const alignment = await switcher.evaluate((button) => {
    const rect = button.getBoundingClientRect(),
      label = button.querySelector("span").getBoundingClientRect();
    return {
      height: label.height,
      offset: Math.abs(label.y + label.height / 2 - rect.y - rect.height / 2),
    };
  });
  expect(alignment.height).toBe(16);
  expect(alignment.offset).toBeLessThan(1);
  await expect(page.locator(".rail-brand")).toHaveCount(0);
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
  await page.getByLabel("Перейти к узлу").selectOption("analysis");
  const controls = await page
    .locator(".workflow-command-row")
    .evaluate((row) =>
      [...row.children]
        .filter((el) => el.matches("label, details, button"))
        .map(
          (el) =>
            el.getBoundingClientRect().y +
            el.getBoundingClientRect().height / 2,
        ),
    );
  expect(Math.max(...controls) - Math.min(...controls)).toBeLessThan(2);
  const inspector = await page.locator(".workflow-inspector").boundingBox();
  expect(inspector.y + inspector.height).toBeLessThanOrEqual(541);
  const actions = page.getByRole("button", {
    name: "Проверить сценарий",
    exact: true,
  });
  await actions.click();
  await expect(page.getByLabel("Тестовый заказ")).toBeVisible();
  const tabs = page.getByRole("tablist");
  expect(
    await tabs.evaluate((e) => e.scrollWidth - e.clientWidth),
  ).toBeLessThanOrEqual(1);
  expect(
    await page
      .locator(".workflow-toolbar")
      .evaluate((e) => e.scrollWidth - e.clientWidth),
  ).toBeLessThanOrEqual(1);
  await actions.click();
  await expect(page.getByLabel("Тестовый заказ")).toBeHidden();
});
