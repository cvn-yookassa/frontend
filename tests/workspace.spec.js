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
  await expect(
    page.getByRole("heading", { name: "Разбор завершён" }),
  ).toBeVisible();
}
test("Alpha: история, инструменты, исправление и мобильная ширина", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("searchbox", { name: "Поиск по системе" }).click();
  await expect(
    page
      .getByRole("region", { name: "Результаты поиска" })
      .getByText("Сверка платёжных статусов"),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Разобрать заказы", exact: true })
    .click();
  await expect(
    page.getByText("В работе", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText("stock_get", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Разбор завершён" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /A18/ }).click();
  await page.getByRole("button", { name: "Отметить заказ оплаченным" }).click();
  await page.getByRole("button", { name: /^Подтвердить / }).click();
  await expect(
    page.locator(".op-state").last().filter({ hasText: "Выполнено" }),
  ).toBeVisible();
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
  await page.setViewportSize({ width: 360, height: 800 });
  const phoneCard = page.getByRole("article", { name: /Операция:/ });
  expect(
    await phoneCard.evaluate(
      (el) =>
        el.getBoundingClientRect().right <= innerWidth &&
        el.scrollWidth <= el.clientWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page
    .getByRole("button", { name: /Скопировать ссылку владельцу/ })
    .click();
  const handoff = await page.evaluate(() => navigator.clipboard.readText());
  expect(handoff).toBe(page.url());

  await persona(page, "beta-owner");
  await page.goto(handoff);
  await page.getByRole("button", { name: /^Подтвердить / }).click();
  await expect(
    page.locator(".op-state").last().filter({ hasText: "Выполнено" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.locator(".op-state").last().filter({ hasText: "Выполнено" }),
  ).toBeVisible();
  await expect(page.getByText(/Остаток к возврату/)).toContainText(/6\s?000/);
  await page.getByRole("button", { name: "Условия демо" }).click();
  await page
    .getByRole("button", { name: "Зарегистрировать второй запрос B31" })
    .click();
  const choice = page.getByRole("group", { name: "Запрос на возврат" });
  await expect(choice.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Подготовить возврат/ }),
  ).toHaveCount(0);
  await choice.getByRole("radio", { name: /rr_B31_2/ }).check();
  await page.getByRole("button", { name: "История заказа" }).click();
  await expect(
    page.getByRole("article", { name: "Заказ B31" }).locator(".audit-history"),
  ).toContainText("rr_B31_1");
  await page.getByRole("button", { name: /Подготовить возврат/ }).click();
  await expect(
    page.locator(".op-state").last().filter({ hasText: "Ждёт подтверждения" }),
  ).toBeVisible();
  expect(page.url()).not.toBe(handoff);
  await page.getByRole("button", { name: "Отменить операцию" }).click();
  await expect(
    page.locator(".op-state").last().filter({ hasText: "Отменено" }),
  ).toBeVisible();
});
test("Beta: склад, публикация графа и модель", async ({ page }) => {
  test.setTimeout(60000);
  await persona(page, "beta-owner");
  await page.getByRole("button", { name: "Настройки магазина" }).click();
  await page.getByRole("tab", { name: "Сценарий" }).click();
  await page.getByLabel("Рабочий процесс").selectOption("order_triage");
  const editor = page.getByLabel("Перейти к узлу"),
    verify = page.getByRole("button", { name: "Проверить черновик" }),
    publish = page.getByRole("button", { name: "Опубликовать", exact: true });
  await page.getByRole("button", { name: "Проверить сценарий" }).click();
  await verify.click();
  await expect(publish).toBeEnabled();
  async function add(kind, ref) {
    await page.getByText("Добавить узел", { exact: true }).click();
    await page
      .getByRole("button", { name: "Добавить · " + kind, exact: true })
      .click();
    const id = await page
      .locator(".workflow-inspector")
      .getAttribute("data-node-id");
    await page
      .getByRole("combobox", { name: kind, exact: true })
      .selectOption(ref);
    return id;
  }
  const read = await add("Чтение", "warehouse_available");
  await page
    .getByRole("button", { name: "Проверить и подключить склад" })
    .click();
  await expect(page.getByText("Подключён", { exact: true })).toBeVisible();
  await expect(publish).toHaveCount(0);
  const cond = await add("Условие", "warehouse_available");
  const manual = await add("Ответ", "manual_review");
  await page.getByRole("button", { name: "Закрыть свойства" }).click();
  await page.locator(".svelte-flow__controls-fitview").click();
  async function wire(source, port, target) {
    await page
      .locator(
        `.svelte-flow__handle[data-nodeid="${source}"][data-handleid="${port}"]`,
      )
      .dragTo(
        page.locator(
          `.svelte-flow__handle.target[data-nodeid="${target}"]:not([data-handleid])`,
        ),
      );
  }
  await wire(read, "next", cond);
  await wire(cond, "yes", "no");
  await wire(cond, "no", manual);
  await wire("q", "no", read);
  await editor.selectOption(cond);
  await page.getByRole("button", { name: "Проверить сценарий" }).click();
  await page.getByLabel("Тестовый заказ").selectOption("snap_b32");
  await verify.click();
  await expect(page.locator(".preview strong")).toHaveText("Ручная проверка");
  await page.getByRole("button", { name: "Проверить сценарий" }).click();
  await page.getByLabel("Тестовый заказ").selectOption("snap_b31");
  await verify.click();
  await expect(page.locator(".preview strong")).toHaveText(
    "Предпросмотр возврата",
  );
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const geometry = await page.locator(".canvas").evaluate((el) => ({
      right: el.getBoundingClientRect().right,
      width: innerWidth,
      gap:
        innerWidth >= 1024
          ? el.nextElementSibling.getBoundingClientRect().left -
            el.getBoundingClientRect().right
          : el.nextElementSibling.getBoundingClientRect().top -
            el.getBoundingClientRect().bottom,
    }));
    expect(geometry.right).toBeLessThanOrEqual(geometry.width);
    expect(
      await page
        .locator(".scroll-area")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    if (width >= 1024) expect(geometry.gap).toBeGreaterThanOrEqual(15);
    else {
      const inspector = await page.locator(".workflow-inspector").boundingBox();
      expect(inspector.x).toBeGreaterThanOrEqual(0);
      expect(inspector.y + inspector.height).toBeLessThanOrEqual(801);
    }
  }
  await publish.click();
  await expect(
    page.getByRole("status").filter({ hasText: "Опубликована версия" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "ИИ-провайдеры" }).click();
  await page.getByLabel("Ключ", { exact: true }).fill("fixture");
  await page
    .getByRole("button", { name: "Проверить и подключить модель" })
    .click();
  await expect(
    page.getByText("Модель активирована", { exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Сценарий" }).click();
  await editor.selectOption(cond);
  const graph = await (
    await page.request.get("/v1/response-flows/order_triage")
  ).json();
  expect(graph.draft.definition.edges).toContainEqual({
    from: cond,
    port: "no",
    to: manual,
  });
  await page.getByRole("button", { name: "Новый диалог", exact: true }).click();
  await scan(page);
  await page.getByRole("button", { name: /B32/ }).click();
  await expect(page.locator(".logs").last()).toContainText("Ручная проверка");
});
