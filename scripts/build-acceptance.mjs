import { createBuilder } from "vite";

// SvelteKit reloads Vite configuration in a separate process during build analysis.
process.env.MODE = "acceptance";
const builder = await createBuilder({ mode: "acceptance" }, null);
await builder.buildApp();
