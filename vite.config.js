import config from "./kit.config.js";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig, loadEnv } from "vite";
import { mockPlugin } from "./mock/server.js";
export default defineConfig(({ mode, command, isPreview }) => {
  const env = loadEnv(mode, process.cwd());
  const outDir = mode === "acceptance" ? ".svelte-kit-test" : command === "serve" && !isPreview ? ".svelte-kit-dev" : ".svelte-kit";
  return {
    plugins: [
      sveltekit({ ...config, outDir }),
      ...(env.VITE_API_MODE === "live" ? [] : [mockPlugin()]),
    ],
    server: {
      watch: { ignored: ["**/.sync/**", "**/.svelte-kit-test/**", "**/.svelte-kit/**"] },
      proxy: env.VITE_BFF_ORIGIN
        ? Object.fromEntries(
            ["/auth", "/v1", "/idp"].map((k) => [k, env.VITE_BFF_ORIGIN]),
          )
        : {},
    },
  };
});
