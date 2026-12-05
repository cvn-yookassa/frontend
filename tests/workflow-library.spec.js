import { test, expect } from "@playwright/test";
test("Владелец создаёт воронку, меняет название и запускает её из диалога", async ({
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
  const picker = page.getByRole("combobox", { name: "Рабочий процесс" });
  await expect(
    picker.getByRole("option", { name: /Создать|Изменить/ }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Создать воронку", exact: true })
    .click();
  await page.getByLabel("Название воронки").fill("Доставка");
  await page.getByLabel("Фразы запуска").fill("где курьер");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Создать воронку", exact: true })
    .click();
  await expect(picker.locator("option:checked")).toHaveText("Доставка");
  await page
    .getByRole("button", { name: "Изменить воронку", exact: true })
    .click();
  await page.getByLabel("Название воронки").fill("Проверка доставки");
  await page.getByRole("button", { name: "Сохранить изменения" }).click();
  await expect(picker.locator("option:checked")).toHaveText(
    "Проверка доставки",
  );
  await page.getByLabel("Перейти к узлу").selectOption("analysis");
  await page
    .getByLabel("Промпт", { exact: true })
    .fill("Ищу курьера: {{message}}");
  await page.getByRole("button", { name: "Проверить промпт" }).click();
  await page.getByRole("button", { name: "Опубликовать", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Опубликована версия" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Новый диалог", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Сообщение" });
  await box.fill("Где курьер сегодня?");
  await box.press("Enter");
  await expect(page.locator(".answer")).toContainText(
    "Ищу курьера: Где курьер сегодня?",
  );
});
