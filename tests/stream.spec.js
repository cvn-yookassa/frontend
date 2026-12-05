import { test, expect } from "@playwright/test";

test("Ответ приходит частями, отменённый разбор не меняет новый диалог", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "Последняя проверка" }),
  ).toBeVisible();
  const response = page.waitForResponse(
    (r) =>
      /\/v1\/runs\/[^/?]+(?:\?.*)?$/.test(r.url()) &&
      r.request().method() === "GET",
  );
  await page
    .getByRole("button", { name: "Разобрать заказы", exact: true })
    .click();
  expect((await response).headers()["content-type"]).toContain(
    "application/x-ndjson",
  );
  await page.waitForFunction(() =>
    /^Проверено заказов: \d+\.$/.test(
      document.querySelector(".answer p")?.textContent.trim() || "",
    ),
  );
  await page.getByRole("button", { name: "Новый диалог" }).click();
  await expect(page.getByRole("heading", { name: "Диалоги" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Разбор завершён" }),
  ).toHaveCount(0);
});

test("Бэкенд с JSON отдаёт события через обычный контракт разбора", async ({
  page,
}) => {
  let reads = 0;
  await page.route(/\/v1\/runs\/[^/?]+(?:\?.*)?$/, async (route) => {
    reads++;
    const response = await route.fetch({
      headers: { ...route.request().headers(), accept: "application/json" },
    });
    await route.fulfill({ response });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Разобрать заказы", exact: true })
    .click();
  await expect(page.getByText("stock_get", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Разбор завершён" }),
  ).toBeVisible();
  expect(reads).toBeGreaterThan(1);
});
