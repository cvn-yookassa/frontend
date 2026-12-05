import { test, expect } from "@playwright/test";

test("Владелец меняет вход и промпт узла, чат выбирает опубликованный сценарий", async ({
  page,
}) => {
  const auth = await page.request.get("/auth/demo-accounts");
  await page.request.post("/auth/demo/start", {
    form: {
      csrf_token: auth.headers()["x-csrf-token"],
      persona_key: "alpha-owner",
    },
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Настройки магазина" }).click();
  await page.getByRole("tab", { name: "Сценарий" }).click();
  await page.getByLabel("Рабочий процесс").selectOption("refunds");
  const canvas = page.locator(".canvas");
  await expect(canvas).toBeVisible();
  expect((await canvas.boundingBox()).width).toBeGreaterThan(1250);
  await page.getByRole("button", { name: "Показать свойства" }).click();
  await page.getByLabel("Редактируемый узел").selectOption("analysis");
  await page.getByLabel("Модель узла").selectOption("demo-json");
  await page
    .getByLabel("Вход evidence", { exact: true })
    .selectOption("request.text");
  await page
    .getByLabel("Промпт", { exact: true })
    .fill("Проверка обращения: {{evidence}}");
  const verify = page.getByRole("button", { name: "Проверить черновик" });
  await page.getByLabel("Тестовый заказ").selectOption("snap_a19");
  await page.getByLabel("Тестовый запрос").fill("Тестовый возврат");
  await verify.click();
  await expect(page.locator(".preview")).toContainText(
    "Проверка обращения: Тестовый возврат",
  );
  await page.getByRole("button", { name: "Опубликовать", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Опубликована версия" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Новый диалог", exact: true }).click();
  const message = page.getByRole("textbox", { name: "Сообщение" });
  await message.fill("Проверь возврат A19");
  await message.press("Enter");
  await expect(page.getByText(/Сценарий · Разбор возвратов/)).toBeVisible();
  await expect(page.locator(".answer")).toContainText(
    "Проверка обращения: Проверь возврат A19",
  );
});
