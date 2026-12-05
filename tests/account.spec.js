import { test, expect } from "@playwright/test";

test("Геометрия навигации и карточки аккаунта", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const account = page.getByRole("button", { name: "Аккаунт", exact: true });
    await expect(account).toBeEnabled();
    if (width < 768) {
      await expect(page.locator(".rail")).toBeHidden();
      expect((await page.locator(".desk").boundingBox()).width).toBe(width);
      const menu = page.getByRole("button", { name: "Открыть меню" });
      await menu.click();
      const sheet = page.getByRole("dialog", { name: "Меню" });
      await expect(
        sheet.getByRole("region", { name: "Недавние диалоги" }),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(menu).toBeFocused();
      await account.click();
      await expect(page.getByRole("dialog", { name: "Аккаунт" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(account).toBeFocused();
      continue;
    }
    for (const expanded of [false, true]) {
      if (expanded)
        await page.getByRole("button", { name: "Раскрыть панель" }).click();
      const buttons = await page.locator(".rail button").evaluateAll((items) =>
        items.map((item) => {
          const icon = item.querySelector("svg").getBoundingClientRect();
          const rect = item.getBoundingClientRect();
          return {
            center: icon.x + icon.width / 2,
            height: rect.height,
            width: rect.width,
          };
        }),
      );
      expect(
        Math.max(...buttons.map((b) => b.center)) -
          Math.min(...buttons.map((b) => b.center)),
      ).toBeLessThanOrEqual(1);
      expect(buttons.every((b) => b.height >= 40 && b.width >= 40)).toBe(true);
      await account.click();
      const panel = page.getByRole("dialog", { name: "Аккаунт" });
      await expect(panel.getByText("Менеджер", { exact: true })).toBeVisible();
      const appearance = panel.getByLabel("Тема оформления");
      await appearance.selectOption("dark");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await appearance.selectOption("system");
      const box = await panel.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await page.keyboard.press("Escape");
      await expect(account).toBeFocused();
    }
  }
});

test("Смена аккаунта через форму и права наблюдателя", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Аккаунт", exact: true }).click();
  await page.getByRole("button", { name: "Выйти из аккаунта" }).click();
  await page
    .getByRole("button", { name: "Войти: Beta Gadgets, Наблюдатель" })
    .click();
  const account = page.getByRole("button", { name: "Аккаунт", exact: true });
  await account.click();
  await expect(
    page.getByRole("dialog").getByText("Наблюдатель", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Настройки магазина" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Закрыть" }).click();
  await page
    .getByRole("button", { name: "Разобрать заказы", exact: true })
    .click();
  await page.getByRole("button", { name: /B31/ }).click();
  await expect(
    page.getByRole("button", { name: "Подготовить возврат" }),
  ).toHaveCount(0);
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const spacing = await page
      .getByRole("article", { name: "Заказ B31" })
      .evaluate((card) => {
        const children = [...card.children].filter(
          (el) => el.getBoundingClientRect().height > 0,
        );
        return {
          gaps: children
            .slice(1)
            .map(
              (el, i) =>
                el.getBoundingClientRect().top -
                children[i].getBoundingClientRect().bottom,
            ),
          fits: card.scrollWidth <= card.clientWidth,
        };
      });
    expect(spacing.gaps.every((x) => x >= 15)).toBe(true);
    expect(spacing.fits).toBe(true);
  }
  await expect(
    page.getByRole("status").filter({ hasText: "Чек" }),
  ).toBeVisible();
});

test("Владелец сохраняет лимит в рублях и видит его после открытия профиля", async ({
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
  async function profile() {
    await page.getByRole("button", { name: "Настройки магазина" }).click();
  }
  await profile();
  const limit = page.getByLabel("Лимит возврата менеджера, ₽");
  await limit.fill("4500.50");
  await page
    .getByRole("button", { name: "Сохранить правила магазина" })
    .click();
  await expect(page.getByText("Правила магазина сохранены")).toBeVisible();
  await page.getByRole("button", { name: "Новый диалог" }).click();
  await profile();
  await expect(limit).toHaveValue("4500.5");
  const history = page.getByLabel("Событий истории в разборе");
  await expect(history).toBeHidden();
  await page.getByText("Дополнительно", { exact: true }).click();
  await history.fill("18");
  await history.press("Tab");
  await expect
    .poll(
      async () =>
        (await (await page.request.get("/v1/evidence/policy")).json()).depth,
    )
    .toBe(18);
});

test("Интервалы полей и действий владельца на трёх ширинах", async ({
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
  await page.getByRole("tab", { name: "ИИ-провайдеры" }).click();
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const dimensions = await page
      .getByRole("tabpanel", { name: "ИИ-провайдеры" })
      .locator("article")
      .first()
      .evaluate((group) => {
        const rects = [...group.children].map((el) =>
          el.getBoundingClientRect(),
        );
        const controls = [...group.querySelectorAll("input,button")].map((el) =>
          el.getBoundingClientRect(),
        );
        const gaps = controls
          .slice(1)
          .map((r, i) =>
            Math.abs(r.top - controls[i].top) < 1
              ? r.left - controls[i].right
              : r.top - controls[i].bottom,
          );
        return {
          fields: rects.slice(1).map((r, i) => r.top - rects[i].bottom),
          controls: gaps,
          overflow: group.scrollWidth > group.clientWidth,
        };
      });
    expect(dimensions.fields.every((gap) => gap >= 15.5)).toBe(true);
    expect(dimensions.controls.length).toBeGreaterThan(1);
    expect(dimensions.controls.every((gap) => gap >= 7.5)).toBe(true);
    expect(dimensions.overflow).toBe(false);
  }
});

test("Системная тёмная тема и уменьшенное движение на телефоне", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  const send = page.getByRole("button", { name: "Отправить" });
  await expect(send).toBeVisible();
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await expect(page.locator(".rail")).toHaveCSS("transition-duration", "0s");
  const message = page.getByRole("textbox", { name: "Сообщение" });
  const oneLine = await message.boundingBox();
  await message.fill("Первая строка\nВторая строка");
  expect((await message.boundingBox()).height).toBeGreaterThanOrEqual(
    oneLine.height + 20,
  );
  expect(
    await message.evaluate((el) => el.scrollHeight <= el.clientHeight),
  ).toBe(true);
  await message.fill("");
  const composer = await page.locator(".composer").boundingBox();
  expect(composer.y + composer.height).toBeLessThanOrEqual(740);
  expect(composer.y + composer.height).toBeGreaterThan(710);
  await page
    .getByRole("button", { name: "Разобрать заказы", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Разбор завершён" }),
  ).toBeVisible();
  await expect(page.getByText("stock_get", { exact: true })).toBeVisible();
  expect((await page.locator(".composer").boundingBox()).y).toBe(composer.y);
});
