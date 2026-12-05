import kitConfig from "./kit.config.js";
import { sveltekit } from "@sveltejs/kit/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";
import { mockPlugin } from "./mock/server.js";
export default defineConfig(({ mode, command, isPreview }) => {
  const env = loadEnv(mode, process.cwd());
  const acceptance = mode === "acceptance";
  const development = command === "serve" && !isPreview;
  const backend = development ? env.VITE_BFF_ORIGIN : undefined;
  const demo =
    acceptance || (development && !backend && env.VITE_API_MODE !== "live");
  const acceptanceDir =
    process.env.ORDERRESCUE_DEMO_PREVIEW === "1"
      ? ".sync/demo-preview"
      : ".svelte-kit-test";
  const outDir = acceptance
    ? acceptanceDir
    : development
      ? ".svelte-kit-dev"
      : ".svelte-kit";
  return {
    plugins: [
      tailwindcss(),
      sveltekit({ ...kitConfig(mode), outDir }),
      ...(demo ? [mockPlugin()] : []),
    ],
    define: {
      "import.meta.env.VITE_API_MODE": JSON.stringify(demo ? "demo" : "live"),
    },
    server: {
      watch: {
        ignored: ["**/.sync/**", "**/.svelte-kit-test/**", "**/.svelte-kit/**"],
      },
      proxy: backend
        ? Object.fromEntries(
            ["/auth", "/v1", "/idp"].map((path) => [path, backend]),
          )
        : {},
    },
  };
});
