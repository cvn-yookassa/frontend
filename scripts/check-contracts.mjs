import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const inputs = [
  ["openapi.json", "af33758e7a353a7a8a8b4925d6a72dc1e840a8039998e0451373e080af44a440"],
  ["fixtures.json", "9b83d412537e8f5e1976a728d7f736c042e64dc5eb5d07c283fa687f35f9b96a"],
];
for (const [file, hash] of inputs) {
  const bytes = await readFile(new URL("../src/lib/" + file, import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), hash, file);
}
console.log("OrderRescue 1.4.1: OpenAPI and fixtures match the shared specification.");
