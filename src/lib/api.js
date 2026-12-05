let session,
  generation = 0;
export function invalidate() {
  generation++;
}
export const demo = import.meta.env.VITE_API_MODE !== "live";
export async function request(path, body, options = {}) {
  const method = options.method || (body === undefined ? "GET" : "POST"),
    write = method !== "GET";
  if (path === "/v1/session/switch") invalidate();
  const start = generation;
  const headers = { "Content-Type": "application/json", ...options.headers };
  if (write)
    Object.assign(headers, {
      "Idempotency-Key": options.key || crypto.randomUUID(),
      "X-CSRF-Token": session?.csrf_token || "",
      "X-Session-Epoch": String(session?.session_epoch || 0),
    });
  const init = {
    method,
    headers,
    credentials: "same-origin",
    body: body === undefined ? undefined : JSON.stringify(body),
  };
  // A transport retry retains its original idempotency key and session epoch.
  let response;
  try {
    response = await fetch(path, init);
  } catch (e) {
    if (!write || start !== generation) throw e;
    response = await fetch(path, init);
  }
  const data = response.status === 204 ? null : await response.json();
  if (start !== generation)
    throw new DOMException("Контекст сменился", "AbortError");
  if (!response.ok)
    throw Object.assign(new Error(data?.code || response.statusText), {
      status: response.status,
      data,
      retryAfter: response.headers.get("Retry-After"),
    });
  if (data?.session_epoch) session = data;
  return data;
}
