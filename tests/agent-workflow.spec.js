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
  await page
    .locator(".svelte-flow__node")
    .filter({ hasText: "Подготовить вывод" })
    .click();
  await page.getByLabel("Редактируемый узел").selectOption("analysis");
  await page.getByLabel("Модель узла").selectOption("demo-json");
  await page
    .getByLabel("Вход evidence", { exact: true })
    .selectOption("request.text");
  const prompt = page.getByLabel("Промпт", { exact: true });
  await prompt.fill("Проверка обращения: {{missing}}");
  await expect(
    page.getByRole("button", { name: "Проверить промпт" }),
  ).toBeDisabled();
  await prompt.fill("Проверка обращения: ");
  await prompt.press("End");
  await page.getByRole("button", { name: "Вставить вход evidence" }).click();
  await expect(prompt).toHaveValue("Проверка обращения: {{evidence}}");
  await page.getByRole("button", { name: "Сохранить в черновик" }).click();
  await expect(
    page.getByText("Черновик сохранён", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Рабочий процесс").selectOption("overview");
  await page.getByLabel("Рабочий процесс").selectOption("refunds");
  await page
    .locator(".svelte-flow__node")
    .filter({ hasText: "Подготовить вывод" })
    .click();
  await expect(prompt).toHaveValue("Проверка обращения: {{evidence}}");
  await page.getByLabel("Заказ для проверки узла").selectOption("snap_a19");
  await page.getByLabel("Сообщение для проверки").fill("Тестовый возврат");
  await page.getByRole("button", { name: "Проверить промпт" }).click();
  await expect(page.getByLabel("Результат проверки узла")).toContainText(
    "Проверка обращения: Тестовый возврат",
  );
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
