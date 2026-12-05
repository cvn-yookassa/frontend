import { readFileSync, writeFileSync } from "node:fs";
const doc = JSON.parse(
  readFileSync(new URL("../src/lib/openapi.json", import.meta.url), "utf8"),
);
function type(s) {
  if (!s) return "unknown";
  if (s.$ref) return s.$ref.split("/").at(-1);
  if ("const" in s) return JSON.stringify(s.const);
  if (s.enum) return s.enum.map((x) => JSON.stringify(x)).join(" | ");
  if (s.oneOf || s.anyOf) return (s.oneOf || s.anyOf).map(type).join(" | ");
  if (s.type === "array") return "Array<" + type(s.items) + ">";
  if (s.type === "object")
    return (
      "{ " +
      Object.entries(s.properties || {})
        .map(
          ([k, v]) =>
            JSON.stringify(k) +
            (s.required?.includes(k) ? "" : "?") +
            ": " +
            type(v),
        )
        .join("; ") +
      " }"
    );
  return (
    {
      integer: "number",
      number: "number",
      boolean: "boolean",
      string: "string",
      null: "null",
    }[s.type] || "unknown"
  );
}
const lines = [
  "// Generated from the frontend OpenAPI. Run npm run types to refresh.",
];
for (const [name, s] of Object.entries(doc.components.schemas))
  lines.push("export type " + name + " = " + type(s) + ";");
lines.push("export interface Operations {");
for (const [p, methods] of Object.entries(doc.paths))
  for (const [m, o] of Object.entries(methods)) {
    const input = o.requestBody?.content?.["application/json"]?.schema;
    const out = Object.entries(o.responses)
      .filter(([k]) => k.startsWith("2"))
      .map(([, v]) => type(v.content?.["application/json"]?.schema));
    lines.push(
      JSON.stringify(m.toUpperCase() + " " + p) +
        ": {input: " +
        (input ? type(input) : "undefined") +
        "; output: " +
        ([...new Set(out)].join(" | ") || "void") +
        "};",
    );
  }
lines.push("}");
writeFileSync(
  new URL("../src/lib/contracts.d.ts", import.meta.url),
  lines.join("\n") + "\n",
);
