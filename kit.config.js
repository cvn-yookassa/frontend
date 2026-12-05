import adapter from "@sveltejs/adapter-static";

export default function kitConfig(mode) {
  if (mode === "acceptance") return {};
  return { adapter: adapter(), prerender: { crawl: false } };
}
