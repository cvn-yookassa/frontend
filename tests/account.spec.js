import { test, expect } from "@playwright/test";

test("Геометрия навигации и карточки аккаунта", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const account = page.getByRole("button", { name: "Аккаунт", exact: true });
    await expect(account).toBeEnabled();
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
  await page.getByRole("button", { name: "Сменить аккаунт" }).click();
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
    const spacing = await page.locator("main article").evaluate((card) => {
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
  await page.getByRole("button", { name: "Проверить чек" }).click();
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
    await page.getByRole("button", { name: "Аккаунт", exact: true }).click();
    await page.getByRole("button", { name: "Настройки магазина" }).click();
    await page.getByRole("button", { name: "Профиль", exact: true }).click();
  }
  await profile();
  const limit = page.getByLabel("Лимит возврата менеджера, ₽");
  await limit.fill("4500.50");
  await page
    .getByRole("button", { name: "Сохранить правила магазина" })
    .click();
  await expect(page.getByText("Правила магазина сохранены")).toBeVisible();
  await page.getByRole("button", { name: "Закрыть" }).click();
  await profile();
  await expect(limit).toHaveValue("4500.5");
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
  await page.getByRole("button", { name: "Аккаунт", exact: true }).click();
  await page.getByRole("button", { name: "Настройки магазина" }).click();
  await page.getByRole("button", { name: "Настроить интеграции" }).click();
  await page.getByRole("button", { name: "Модель", exact: true }).click();
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const dimensions = await page
      .locator(".admin-layout .ui-stack")
      .evaluate((group) => {
        const rects = [...group.children].map((el) =>
          el.getBoundingClientRect(),
        );
        const buttons = [...group.querySelector(".action-group").children].map(
          (el) => el.getBoundingClientRect(),
        );
        return {
          fields: rects.slice(1).map((r, i) => r.top - rects[i].bottom),
          buttons: buttons
            .slice(1)
            .map((r, i) =>
              Math.abs(r.top - buttons[i].top) < 1
                ? r.left - buttons[i].right
                : r.top - buttons[i].bottom,
            ),
          overflow: group.scrollWidth > group.clientWidth,
        };
      });
    expect(dimensions.fields.every((gap) => gap >= 15.5)).toBe(true);
    expect(dimensions.buttons.every((gap) => gap >= 7.5)).toBe(true);
    expect(dimensions.overflow).toBe(false);
  }
});
