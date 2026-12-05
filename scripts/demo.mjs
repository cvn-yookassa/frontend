import { preview } from "vite";

process.env.ORDERRESCUE_DEMO_PREVIEW = "1";
await import("./build-acceptance.mjs");
const server = await preview({
  mode: "acceptance",
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
server.printUrls();
