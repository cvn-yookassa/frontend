import { test, expect } from "@playwright/test";
async function persona(page, key) {
  const r = await page.request.get("/auth/demo-accounts");
  await page.request.post("/auth/demo/start", {
    form: { csrf_token: r.headers()["x-csrf-token"], persona_key: key },
  });
  await page.goto("/");
}
async function scan(page) {
  await page
    .getByRole("button", { name: "Разобрать заказы", exact: true })
    .click();
  await expect(page.getByText("Разбор завершён")).toBeVisible();
}
test("Alpha: история, инструменты, исправление и мобильная ширина", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole('button',{name:'Все',exact:true}).click();await expect(page.getByRole('dialog').getByText('Сверка платёжных статусов')).toBeVisible();await page.getByRole('button',{name:'Закрыть',exact:true}).click();
  await page.getByRole("button", { name: "Разобрать заказы", exact: true }).click();
  await expect(page.getByText("В работе", {exact:true}).first()).toBeVisible();
  await expect(page.getByText("stock_get", {exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Разбор завершён"})).toBeVisible();
  await page.getByRole("button", { name: /A18/ }).click();
  await page.getByRole("button", { name: "Исправить статус" }).click();
  await page.getByRole("button", { name: /^Подтвердить / }).click();
  await expect(page.getByRole("heading", { name: "Выполнено" })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 740 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
test("B31: менеджер передаёт владельцу", async ({ page }) => {
  await persona(page, "beta-manager");
  await scan(page);
  await page.getByRole("button", { name: /B31/ }).click();
  await page.getByRole("button", { name: "Подготовить возврат" }).click();
  await expect(page.getByText("Требуется владелец магазина")).toBeVisible();
  const handoff = page.url();
  await persona(page, "beta-owner");
  await page.goto(handoff);
  await page.getByRole("button", { name: /^Подтвердить / }).click();
  await expect(page.getByRole("heading", { name: "Выполнено" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Выполнено" })).toBeVisible();
});
test("Beta: склад, публикация графа и модель", async ({ page }) => {
  await persona(page, "beta-owner");
  await page.getByRole("button", { name: "Аккаунт", exact: true }).click();
  await page.getByRole("button", { name: "Настройки магазина" }).click();
  await page.getByRole("button", {name:"Настроить интеграции"}).click();
  await page.getByRole("button", { name: "Склад", exact: true }).click();
  await page.getByRole("button", { name: "Проверить привязку" }).click();
  await page.getByRole("button", { name: "Включить", exact: true }).click();
  await expect(page.getByText("Подключён", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Граф", exact: true }).click();
  await page.getByRole("button", { name: "Проверить черновик" }).click();
  await page.getByRole("button", { name: "Опубликовать" }).click();
  await expect(page.getByText(/Опубликована версия/)).toBeVisible();
  await page.getByRole("button", { name: "Модель", exact: true }).click();
  await page.getByLabel("Ключ", { exact: true }).fill("fixture");
  await page.getByRole("button", { name: "Сохранить черновик" }).click();
  await page.getByRole("button", { name: "Проверить", exact: true }).click();
  await page.getByRole("button", { name: "Активировать" }).click();
  await expect(page.getByText("Модель активирована", { exact: true })).toBeVisible();
});
