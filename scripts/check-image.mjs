import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

const image = process.argv[2];
if (!image || image.startsWith("-")) throw new Error("Usage: node scripts/check-image.mjs <image>");
const container = "orderrescue-frontend-smoke-" + randomUUID();
const docker = (...args) => execFileSync("docker", args, { encoding: "utf8", timeout: 15_000 }).trim();

docker("run", "-d", "--name", container, "-p", "127.0.0.1::8080", image);
try {
  const binding = docker("port", container, "8080/tcp");
  assert.match(binding, /^127\.0\.0\.1:\d+$/);
  const origin = "http://" + binding;
  const get = (path) => fetch(new URL(path, origin), {
    redirect: "manual",
    signal: AbortSignal.timeout(3000),
  });
  let page;
  for (let attempt = 0; attempt < 30 && !page; attempt++) {
    const response = await get("/").catch(() => undefined);
    if (response?.ok) page = response;
    else {
      await response?.body?.cancel();
      await sleep(250);
    }
  }
  assert.ok(page, "Frontend did not start on port 8080");
  assert.match(page.headers.get("content-type") ?? "", /text\/html/);
  assert.equal(page.headers.get("cache-control"), "no-cache");
  const shell = await page.text();
  assert.match(shell, /OrderRescue/);
  const js = shell.match(/(?:\.\/|\/)(_app\/immutable\/[^"'\s]+\.js)/);
  assert.ok(js, "Prerendered page has a SvelteKit browser entry");
  const asset = await get("/" + js[1]);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get("cache-control") ?? "", /immutable/);
  await asset.body?.cancel();

  const deepLink = await get("/?intent=smoke");
  assert.equal(deepLink.status, 200);
  assert.equal(await deepLink.text(), shell);
  for (const path of ["/v1/session", "/v1/mock/history", "/auth/demo-accounts", "/idp/realms/orderrescue"]) {
    const response = await get(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get("set-cookie"), null, path);
    await response.body?.cancel();
  }
  console.log("Frontend image serves port 8080, deep links and assets. API routes stay with the edge proxy.");

  if (process.argv.includes("--browser")) {
    const { chromium } = await import("@playwright/test");
    const browser = await chromium.launch({ channel: "chromium" });
    try {
      const tab = await browser.newPage();
      const requests = [];
      tab.on("request", (request) => {
        const url = new URL(request.url());
        if (url.pathname.startsWith("/v1/") || url.pathname.startsWith("/auth/")) {
          requests.push(url);
        }
      });
      await tab.route(origin + "/v1/session", (route) =>
        route.fulfill({ status: 401, json: { code: "SESSION_EXPIRED" } }),
      );
      await tab.route(origin + "/auth/demo-accounts", (route) =>
        route.fulfill({
          headers: { "X-CSRF-Token": "smoke-test-csrf" },
          json: [{ persona_key: "test-viewer", label: "Проверка", role: "viewer" }],
        }),
      );
      await tab.goto(origin);
      await tab.getByRole("link", { name: "Войти через Keycloak" }).waitFor();
      await tab.getByRole("button", { name: "Войти: Проверка, Наблюдатель" }).waitFor();
      assert.equal(await tab.getByRole("link", { name: "Войти через Keycloak" }).getAttribute("href"), "/auth/login");
      assert.ok(requests.every((url) => url.origin === origin));
      assert.deepEqual(requests.map((url) => url.pathname), ["/v1/session", "/auth/demo-accounts"]);
      console.log("Browser starts the login flow against the BFF on the frontend origin.");
    } finally {
      await browser.close();
    }
  }
} finally {
  docker("rm", "-f", container);
}
