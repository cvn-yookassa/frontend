import { test, expect } from "@playwright/test";

test("Карточка показывает связи, смена типа сохраняет узел и открывает модель с промптом", async ({
  page,
}) => {
  const auth = await page.request.get("/auth/demo-accounts");
  await page.request.post("/auth/demo/start", {
    form: {
      csrf_token: auth.headers()["x-csrf-token"],
      persona_key: "alpha-owner",
    },
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Настройки магазина" }).click();
  await page.getByRole("tab", { name: "Сценарий" }).click();
  const card = page.locator('.svelte-flow__node[data-id="analysis"]');
  await expect(card).toContainText("evidence ← Проблемные заказы · summary");
  await expect(card).toContainText("Ответ пользователю");
  await page.getByLabel("Перейти к узлу").selectOption("analysis");
  const type = page.getByRole("combobox", { name: "Тип узла", exact: true });
  await type.selectOption("read");
  await page.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(page.getByLabel("Промпт", { exact: true })).toBeVisible();
  await type.selectOption("read");
  await page.getByRole("button", { name: "Применить тип" }).click();
  await expect(page.getByLabel("Промпт", { exact: true })).toHaveCount(0);
  await type.selectOption("ai");
  await page.getByRole("button", { name: "Применить тип" }).click();
  await page.getByLabel("Модель узла").selectOption("demo-text");
  await page.getByLabel("Промпт", { exact: true }).fill("Ответ по заказу");
  await expect(card).toContainText("Ответ по заказу");
  await page.getByRole("button", { name: "Сохранить в черновик" }).click();
  await expect(
    page.getByText("Черновик сохранён", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Рабочий процесс").selectOption("overview");
  await page.getByLabel("Рабочий процесс").selectOption("operations");
  await page.getByLabel("Перейти к узлу").selectOption("analysis");
  await card.click();
  await expect(page.getByLabel("Промпт", { exact: true })).toHaveValue(
    "Ответ по заказу",
  );
});
