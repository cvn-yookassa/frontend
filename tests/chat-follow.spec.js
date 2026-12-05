import { test, expect } from "@playwright/test";

test("Диалог следует за ответом и сохраняет место при чтении истории", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 440 });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Разобрать заказы", exact: true })
    .click();
  const area = page.locator(".scroll-area");
  const gap = () =>
    area.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
  await expect
    .poll(() => area.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(50);
  await expect.poll(gap).toBeLessThan(5);
  await area.evaluate((el) => (el.scrollTop = 0));
  const follow = page.getByRole("button", { name: "К последнему сообщению" });
  await expect(follow).toBeVisible();
  await page
    .getByRole("heading", { name: "Разбор завершён" })
    .waitFor({ state: "attached" });
  await expect.poll(() => area.evaluate((el) => el.scrollTop)).toBeLessThan(5);
  await follow.click();
  await expect.poll(gap).toBeLessThan(5);
  await expect(follow).toHaveCount(0);
});

test("Разбор обновляет отклонённый токен той же сессии один раз", async ({
  page,
}) => {
  let reads = 0,
    keys = [];
  await page.route("**/v1/session", async (route) => {
    const response = await route.fetch(),
      body = await response.json();
    if (++reads === 1) body.csrf_token = "stale-fixture";
    await route.fulfill({ response, json: body });
  });
  page.on("request", (request) => {
    if (request.url().endsWith("/v1/runs") && request.method() === "POST")
      keys.push(request.headers()["idempotency-key"]);
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Разобрать заказы", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Разбор завершён" }),
  ).toBeVisible();
  expect(reads).toBe(2);
  expect(keys.length).toBe(2);
  expect(keys[0]).toBe(keys[1]);
});
