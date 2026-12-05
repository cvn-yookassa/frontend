import { test, expect } from "@playwright/test";
test("неполный источник, смена контекста и поздний запрос", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Аккаунт", exact: true }).click();
  await page.getByText("Условия демо").click();
  await page.getByLabel("Склад недоступен").check();
  await page.getByRole("button", { name: "Закрыть", exact: true }).click();
  await page
    .getByRole("button", { name: "Разобрать заказы", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Частичный результат" }),
  ).toBeVisible();
  const old = await (await page.request.get("/v1/session")).json();
  const other = await context.newPage();
  await other.goto("/");
  await other.getByRole("button", { name: /Сменить магазин/ }).click();
  await other.getByRole("button", { name: /Beta Gadgets/ }).click();
  await expect(
    page.getByRole("navigation").getByRole("button", { name: /Beta/ }),
  ).toBeVisible();
  const late = await page.request.post("/v1/commands", {
    headers: {
      "X-Session-Epoch": String(old.session_epoch),
      "X-CSRF-Token": old.csrf_token,
      "Idempotency-Key": "old-tab",
    },
    data: {},
  });
  expect(late.status()).toBe(409);
});
test("потеря ответа, сверка, отдельное согласие на доставку и чек", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Аккаунт", exact: true }).click();
  await page.getByText("Условия демо").click();
  await page.getByLabel("Потерян ответ исполнителя").check();
  await page.getByRole("button", { name: "Закрыть", exact: true }).click();
  await page
    .getByRole("button", { name: "Разобрать заказы", exact: true })
    .click();
  await page.getByRole("button", { name: /A17/ }).click();
  await page
    .getByRole("button", { name: "Создать ссылку", exact: true })
    .click();
  await page.getByRole("button", { name: /^Подтвердить / }).click();
  await expect(
    page.getByRole("heading", { name: "Исход уточняется" }),
  ).toBeVisible();
  const reference = page.url();
  async function ambiguous(enabled) {
    await page.getByRole("button", { name: "Аккаунт", exact: true }).click();
    await page.getByText("Условия демо").click();
    await page
      .getByLabel("Несколько совпадений при сверке")
      .setChecked(enabled);
    await page.getByRole("button", { name: "Закрыть" }).click();
  }
  await ambiguous(true);
  await page.getByRole("button", { name: "Сверить исход" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Несколько совпадений" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^Подтвердить / })).toHaveCount(
    0,
  );
  expect(page.url()).toBe(reference);
  await ambiguous(false);
  await page.getByRole("button", { name: "Сверить исход" }).click();
  await expect(
    page.getByText("Ссылка готова. Оплата ожидается."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Проверить чек" }).click();
  await expect(page.getByText(/Чек · пока отсутствует/)).toBeVisible();
  await page
    .getByRole("button", { name: "Подготовить отправку ссылки" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Предпросмотр" }),
  ).toBeVisible();
  await expect(page.getByText("Электронная почта")).toBeVisible();
  await page
    .getByRole("button", { name: "Подтвердить отправку сообщения" })
    .click();
  await page.getByRole("button", { name: "Сверить исход" }).click();
  await expect(page.getByText(/Доставка · доставлено/)).toBeVisible();
});
test("сводка, измерение, сохранённая команда и история", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Сводка магазина", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Сводка магазина", exact: true }).last(),
  ).toBeVisible();
  await page.getByText("Добавить замер").click();
  await page.getByRole("button", { name: "Сохранить пару" }).click();
  await expect(page.getByText(/Замер · 400/)).toBeVisible();
  await page
    .getByRole("button", { name: "Сохранить команду", exact: true })
    .click();
  await expect(page.getByText("Команда сохранена")).toBeVisible();
  await page.getByRole("button", { name: "OrderRescue", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Ежедневный разбор" }).first(),
  ).toBeVisible();
});
