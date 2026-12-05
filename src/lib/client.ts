import { request } from "./api.js";
import type { Operations } from "./contracts";
export function operation<K extends keyof Operations>(
  key: K,
  params: Record<string, string | number>,
  body: Operations[K]["input"],
  options: {
    headers?: Record<string, string>;
    key?: string;
    query?: URLSearchParams;
  } = {},
): Promise<Operations[K]["output"]> {
  const [method, template] = key.split(" ");
  const url = template.replace(/\{(\w+)\}/g, (_, name) => {
    if (!(name in params)) throw new Error("Missing route parameter " + name);
    return encodeURIComponent(params[name]);
  });
  return request(url + (options.query ? "?" + options.query : ""), body, {
    ...options,
    method,
  });
}
