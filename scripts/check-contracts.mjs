import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const inputs = [
  ["openapi.json", "177fa3f583d0b0ff1dcc2e83f9bf66f17c65666253d0c5c9c96ff7c97966460a"],
  ["fixtures.json", "9b83d412537e8f5e1976a728d7f736c042e64dc5eb5d07c283fa687f35f9b96a"],
];
for (const [file, hash] of inputs) {
  const bytes = await readFile(new URL("../src/lib/" + file, import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), hash, file);
}
console.log("OrderRescue 1.4.1: OpenAPI and fixtures match the shared specification.");
