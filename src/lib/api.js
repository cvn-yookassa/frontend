let session,
  generation = 0;
export const contextVersion = () => generation;
export function invalidate() {
  generation++;
}
export const demo = import.meta.env.VITE_API_MODE !== "live";
export async function request(path, body, options = {}) {
  const method = options.method || (body === undefined ? "GET" : "POST"),
    write = method !== "GET";
  if (path === "/v1/session/switch") invalidate();
  const start = generation;
  const original = session;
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
  let data = response.status === 204 ? null : await response.json();
  if (start !== generation)
    throw new DOMException("Контекст сменился", "AbortError");
  if (write && response.status === 403 && data?.code === "CSRF_INVALID") {
    const fresh = await request("/v1/session");
    const sameContext =
      original &&
      fresh.active_tenant === original.active_tenant &&
      fresh.role === original.role &&
      fresh.session_epoch === original.session_epoch &&
      fresh.session_ref === original.session_ref;
    if (start !== generation)
      throw new DOMException("Контекст сменился", "AbortError");
    if (!sameContext || path !== "/v1/runs")
      throw Object.assign(new Error("SESSION_CONTEXT_CHANGED"), {
        status: 409,
      });
    init.headers["X-CSRF-Token"] = fresh.csrf_token;
    response = await fetch(path, init);
    data = response.status === 204 ? null : await response.json();
    if (start !== generation)
      throw new DOMException("Контекст сменился", "AbortError");
  }
  if (!response.ok)
    throw Object.assign(new Error(data?.code || response.statusText), {
      status: response.status,
      data,
      retryAfter: response.headers.get("Retry-After"),
    });
  if (path === "/v1/session" || path === "/v1/session/switch") session = data;
  return data;
}
