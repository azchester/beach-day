(() => {
  "use strict";
  const backend = new URL(document.querySelector('meta[name="snapdly-backend"]').content);
  const webFetch = window.fetch.bind(window);
  let restoreSession;

  window.SnapdlyNative = true;
  window.fetch = async (input, options = {}) => {
    const url = new URL(input, location.href);
    if (url.protocol !== location.protocol || url.host !== location.host || !url.pathname.startsWith("/api/")) {
      return webFetch(input, options);
    }
    if (options.signal?.aborted) throw options.signal.reason;
    const client = window.Capacitor?.Plugins?.CapacitorHttp;
    if (!client) throw new Error("Native network bridge is unavailable");
    const session = window.Capacitor.getPlatform() === "ios" ? window.Capacitor.Plugins.SnapdlyQueueCipher : null;
    if (session) await (restoreSession ||= session.restoreSession().catch(error => {
      restoreSession = null;
      throw error;
    }));
    const headers = Object.fromEntries(new Headers(options.headers));
    headers.Origin = backend.origin;
    if (["/api/auth/start", "/api/auth/pair", "/api/auth/synthetic"].includes(url.pathname)) {
      // The native HTTP client's default agent can omit the tablet platform.
      headers["User-Agent"] = navigator.userAgent;
    }
    const method = options.method || "GET";
    const binary = method === "GET" && (/^\/api\/(player\/avatar|avatars\/[^/]+\/(saved|preview))\//.test(url.pathname)
      || /^\/api\/parent\/reports\/[a-f\d-]{36}\/pdf$/.test(url.pathname));
    if (options.body instanceof Blob) throw new Error("Use the caregiver website to upload photos.");
    const request = client.request({
      url: new URL(url.pathname + url.search, backend).href,
      method, headers, data: options.body, disableRedirects: true,
      connectTimeout: 5000, readTimeout: url.pathname === "/api/player/attempt" ? 120_000 : 5000,
      responseType: binary ? "arraybuffer" : "json"
    });
    const result = await request;
    if (session) {
      const rejected = [401, 403].includes(result.status);
      const signedOut = url.pathname === "/api/session" && result.status === 200 &&
        (typeof result.data === "string" ? JSON.parse(result.data) : result.data)?.signedIn === false;
      if (signedOut || (url.pathname === "/api/auth/start" && result.status === 200) || result.headers?.["set-cookie"] || (url.pathname === "/api/player/state" && rejected)) {
        await session.persistSession({ clear: signedOut || url.pathname === "/api/logout" || rejected });
      }
    }
    const content = binary && result.status === 200
      ? Uint8Array.from(atob(result.data), value => value.charCodeAt(0))
      : typeof result.data === "string" ? result.data : JSON.stringify(result.data);
    const type = result.headers?.["content-type"] || "application/json";
    return new Response([204, 205, 304].includes(result.status) ? null : content, {
      status: result.status, headers: { "Content-Type": type }
    });
  };
})();
