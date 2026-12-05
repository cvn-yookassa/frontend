import config from "./kit.config.js";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig, loadEnv } from "vite";
import { mockPlugin } from "./mock/server.js";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  return {
    plugins: [
      sveltekit(config),
      ...(env.VITE_API_MODE === "live" ? [] : [mockPlugin()]),
    ],
    server: {
      proxy: env.VITE_BFF_ORIGIN
        ? Object.fromEntries(
            ["/auth", "/v1", "/idp"].map((k) => [k, env.VITE_BFF_ORIGIN]),
          )
        : {},
    },
  };
});
