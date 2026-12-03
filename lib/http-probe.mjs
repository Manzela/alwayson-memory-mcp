export const DEFAULT_TIMEOUT_MS = 5000;

export function isLoopbackHost(hostname) {
  const h = (hostname || "").toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
}

export function isTrustedEnvTokenHost(hostname) {
  const h = (hostname || "").toLowerCase().replace(/\.+$/, "");
  return h === "always-on.cloud" || h.endsWith(".always-on.cloud") || isLoopbackHost(h);
}

/**
 * Fetches JSON with an abort timeout and returns status, headers, and parsed body.
 */
export async function fetchJson(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return {
      ok: res.ok,
      status: res.status,
      headers: res.headers,
      json,
      text: text.slice(0, 500),
      error: null
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      headers: null,
      json: null,
      text: "",
      error: err.name === "AbortError" ? `Timed out after ${timeoutMs}ms` : err.message
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseJsonRpcResponseBody(contentType, rawText) {
  if (!rawText) return null;
  const ct = (contentType || "").toLowerCase();
  if (ct.includes("text/event-stream")) {
    for (const line of rawText.split(/\r?\n/)) {
      if (line.startsWith("data:")) {
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          return JSON.parse(payload);
        } catch {
          // Continue scanning SSE data lines.
        }
      }
    }
    return null;
  }
  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

/**
 * Sends a Streamable HTTP MCP `initialize` request and parses JSON or SSE responses.
 */
export async function probeMcpInitialize(mcpUrl, options = {}) {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const clientName = options.clientName || "alwayson-mcp-cli";
  let parsedUrl;
  try {
    parsedUrl = new URL(mcpUrl);
  } catch {
    return {
      ok: false,
      status: 0,
      wwwAuthenticate: null,
      allowOrigin: null,
      contentType: "",
      json: null,
      text: "",
      error: "Invalid MCP URL"
    };
  }
  if (options.token && parsedUrl.protocol !== "https:" && !isLoopbackHost(parsedUrl.hostname)) {
    return {
      ok: false,
      status: 0,
      wwwAuthenticate: null,
      allowOrigin: null,
      contentType: "",
      json: null,
      text: "",
      error: "Refusing to transmit bearer token over insecure non-HTTPS URL"
    };
  }
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream"
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(mcpUrl, {
      method: "POST",
      headers,
      ...(options.token ? { redirect: "manual" } : {}),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "alwayson-cli-probe",
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: clientName, version: "3.2.0" }
        }
      }),
      signal: controller.signal
    });
    if (options.token && res.status >= 300 && res.status < 400) {
      return {
        ok: false,
        status: res.status,
        wwwAuthenticate: res.headers.get("www-authenticate") || null,
        allowOrigin: res.headers.get("access-control-allow-origin") || null,
        contentType: res.headers.get("content-type") || "",
        json: null,
        text: "",
        error: `Refusing to follow HTTP ${res.status} redirect with bearer token`
      };
    }
    const text = await res.text();
    const contentType = res.headers.get("content-type") || "";
    const json = parseJsonRpcResponseBody(contentType, text);
    return {
      ok: res.ok,
      status: res.status,
      wwwAuthenticate: res.headers.get("www-authenticate") || null,
      allowOrigin: res.headers.get("access-control-allow-origin") || null,
      contentType,
      json,
      text: text.slice(0, 500),
      error: null
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      wwwAuthenticate: null,
      allowOrigin: null,
      contentType: "",
      json: null,
      text: "",
      error: err.name === "AbortError" ? `Timed out after ${timeoutMs}ms` : err.message
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks `<origin>/healthz` for AlwaysOn service readiness.
 */
export async function probeHealthz(targetUrl, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const u = new URL(targetUrl);
  const healthUrl = `${u.origin}/healthz`;
  const res = await fetchJson(healthUrl, timeoutMs);
  const healthy =
    res.ok &&
    (!res.json || res.json.status === "ok" || res.json.ok === true);
  return {
    url: healthUrl,
    ok: healthy,
    status: res.status,
    json: res.json,
    error: res.error
  };
}
