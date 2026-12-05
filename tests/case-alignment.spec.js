import { test, expect } from "@playwright/test";

test("Статусы заказа A18 выровнены даже у чека без времени проверки", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("region", { name: "Последняя проверка" })
    .getByRole("button", { name: /A18/ })
    .click();
  const card = page.getByRole("article", { name: "Заказ A18" });
  await expect(card).toContainText(
    "Оплата получена, а магазин всё ещё ждёт оплату.",
  );
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    const positions = await card.locator(".source-line").evaluateAll((rows) =>
      rows.map((row) => {
        const cell = row.children[1];
        const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const text = walker.currentNode;
          if (
            !text.textContent.trim() ||
            text.parentElement.closest(".sr-only")
          )
            continue;
          const range = document.createRange();
          range.selectNodeContents(text);
          const rect = range.getBoundingClientRect();
          return rect.left;
        }
      }),
    );
    expect(positions.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...positions) - Math.min(...positions)).toBeLessThanOrEqual(
      1,
    );
  }
});
