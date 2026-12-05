import { test, expect } from "@playwright/test";

test("Чтение можно проверить, изменить и использовать в опубликованном ответе", async ({
  page,
}) => {
  const auth = await page.request.get("/auth/demo-accounts");
  await page.request.post("/auth/demo/start", {
    form: {
      csrf_token: auth.headers()["x-csrf-token"],
      persona_key: "beta-owner",
    },
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Настройки магазина" }).click();
  await page.getByRole("tab", { name: "Сценарий" }).click();
  await page
    .getByLabel("Перейти к узлу")
    .selectOption("orders_find_exceptions");
  const query = page.getByRole("textbox", { name: "Выражение чтения" }),
    check = page.getByRole("button", { name: "Проверить чтение" });
  await expect(query).toHaveValue(/exceptions/);
  await check.click();
  await expect(page.getByLabel("Результат чтения")).toContainText("order_ref");
  await page.getByText("Данные источника", { exact: true }).click();
  await query.fill("{");
  await check.click();
  await expect(
    page.getByRole("status").filter({ hasText: "Ошибка выражения" }),
  ).toBeVisible();
  const expression =
    "{items: exceptions[].order_ref, summary: join(', ', exceptions[].order_ref)}";
  await query.fill(expression);
  await check.click();
  await expect(page.getByLabel("Результат чтения")).toContainText("B31");
  await expect(
    page.getByText("Черновик сохранён", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Рабочий процесс").selectOption("refunds");
  await page.getByLabel("Рабочий процесс").selectOption("operations");
  await page
    .getByLabel("Перейти к узлу")
    .selectOption("orders_find_exceptions");
  await expect(query).toHaveValue(expression);
  await query.fill("{items: exceptions, summary: 'Моя выборка'}");
  await page.getByRole("button", { name: "Проверить сценарий" }).click();
  await page.getByRole("button", { name: "Проверить черновик" }).click();
  await expect(page.locator(".preview")).toContainText("Моя выборка");
  await page.getByRole("button", { name: "Опубликовать", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Опубликована версия" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Новый диалог", exact: true }).click();
  await page
    .getByRole("button", { name: "Разобрать заказы", exact: true })
    .click();
  await expect(page.locator(".answer")).toContainText("Моя выборка");
});
