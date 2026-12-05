import { test, expect } from "@playwright/test";

test("A19 — менеджер проверяет границы суммы и остаток после возврата", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Разобрать заказы", exact: true })
    .click();
  await page.getByRole("button", { name: /A19/ }).click();
  const amount = page.getByLabel("Сумма возврата, ₽"),
    prepare = page.getByRole("button", { name: /Подготовить возврат/ });
  await page.getByText("Другая сумма", { exact: true }).click();
  for (const invalid of ["", "0", "1.005", "5000"]) {
    await amount.fill(invalid);
    await expect(prepare).toBeDisabled();
  }
  await page.getByText("Весь остаток", { exact: true }).click();
  await expect(amount).toHaveCount(0);
  await expect(prepare).toContainText(/4\s?290/);
  await page.getByText("Другая сумма", { exact: true }).click();
  await amount.fill("1500");
  await expect(prepare).toContainText(/1\s?500/);
  await prepare.click();
  await page.getByRole("button", { name: "Подтвердить возврат" }).click();
  await expect(page.getByText(/Остаток к возврату/)).toContainText(/2\s?790/);
  await expect(
    page
      .getByRole("article", { name: /Операция:/ })
      .getByText(/Чек · зарегистрирован/),
  ).toBeVisible();
});

test("Пустой период, неоднозначный запрос и просмотр результата после перезагрузки", async ({
  page,
}) => {
  await page.goto("/");
  const input = page.getByRole("textbox", { name: "Сообщение" });
  await input.fill("Привет");
  await input.press("Enter");
  await expect(
    page.getByRole("status").filter({ hasText: "Уточните" }),
  ).toBeVisible();
  await input.fill("Разобрать заказы за вчера");
  await input.press("Enter");
  await expect(
    page.getByText("За выбранный период заказов нет."),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("За выбранный период заказов нет."),
  ).toBeVisible();
});

test("Граф — конфликт черновиков двух вкладок сохраняет локальные правки", async ({
  page,
  context,
}) => {
  const base = await page.request.get("/auth/demo-accounts");
  await page.request.post("/auth/demo/start", {
    form: {
      csrf_token: base.headers()["x-csrf-token"],
      persona_key: "beta-owner",
    },
  });
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.goto("/");
    await tab.getByRole("button", { name: "Настройки магазина" }).click();
    await tab.getByRole("tab", { name: "Сценарий" }).click();
    await tab.getByLabel("Рабочий процесс").selectOption("order_triage");
    await tab.locator(".workflow-inspector").waitFor();
  }
  const start = await page
    .locator('.svelte-flow__node[data-id="start"]')
    .boundingBox();
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    start.x + start.width / 2 + 30,
    start.y + start.height / 2 + 15,
    { steps: 5 },
  );
  await page.mouse.up();
  await expect(
    page.getByRole("status").filter({ hasText: "Черновик сохранён" }),
  ).toBeVisible();
  await other.getByText("Добавить узел", { exact: true }).click();
  await other.getByRole("button", { name: "Добавить · Ответ" }).click();
  const local = await other
    .locator(".workflow-inspector")
    .getAttribute("data-node-id");
  await expect(
    other.getByRole("status").filter({ hasText: "Версия изменилась" }),
  ).toBeVisible();
  await expect(other.locator(".workflow-inspector")).toHaveAttribute(
    "data-node-id",
    local,
  );
  await other
    .getByRole("button", { name: "Загрузить сохранённую версию" })
    .click();
  await expect(other.locator(".workflow-inspector")).toHaveAttribute(
    "data-node-id",
    "start",
  );
});
