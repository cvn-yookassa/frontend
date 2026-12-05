import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const origin = new URL(process.env.STAND_ORIGIN || "https://localhost:18443");
assert.equal(origin.protocol, "https:");
assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname));
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "chromium",
});
try {
  const page = await browser.newPage({ ignoreHTTPSErrors: true });
  await page.goto(origin.href);
  await page.locator('form:has(input[value="alpha-owner"]) button').click();
  const start = page
    .getByRole("button", { name: "Разобрать заказы", exact: true })
    .first();
  await start.waitFor();
  const accepted = page.waitForResponse(
    (r) =>
      r.url() === origin.origin + "/v1/runs" && r.request().method() === "POST",
  );
  await start.click();
  const res = await accepted;
  assert.equal(res.status(), 202);
  const { run_id } = await res.json();
  await page.waitForFunction(
    async (id) => {
      const result = await fetch("/v1/runs/" + encodeURIComponent(id));
      return (
        result.ok &&
        ["COMPLETE", "PARTIAL"].includes((await result.json()).run_state)
      );
    },
    run_id,
    { timeout: 90000 },
  );
  await page.reload();
  await page
    .locator("body")
    .getByText("Разобрать заказы", { exact: true })
    .first()
    .waitFor();
  const history = await page.request.get(origin.origin + "/v1/runs");
  assert.equal(history.status(), 200);
  assert.equal((await history.json())[0].id, run_id);
  await page.getByRole("button", { name: "Настройки магазина" }).click();
  await page.getByRole("tab", { name: "ИИ-провайдеры" }).click();
  assert.equal(
    await page.getByLabel("Адрес сервиса").inputValue(),
    "https://opencode.ai/inference/go/openai/v1",
  );
  assert.equal(await page.getByLabel("Ключ", { exact: true }).count(), 0);
  console.log(
    "Live frontend, demo OIDC, scan worker and persisted history passed.",
  );
} finally {
  await browser.close();
}
