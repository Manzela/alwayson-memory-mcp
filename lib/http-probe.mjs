const PROBE_ID = "alwayson-cli-probe";
const SUPPORTED_PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

// An HTTP success can still carry a JSON-RPC error, a notification or an unrelated response.
export function validInitializeResponse(probe) {
  const rpc = probe.json;
  const info = rpc?.result?.serverInfo;
  return Boolean(
    probe.ok && probe.status === 200 && rpc?.jsonrpc === "2.0" && rpc.id === PROBE_ID &&
    !("error" in rpc) && SUPPORTED_PROTOCOLS.includes(rpc.result?.protocolVersion) &&
    typeof info?.name === "string" && info.name.trim() &&
    typeof info.version === "string" && info.version.trim()
  );
}

export const DEFAULT_TIMEOUT_MS = 5000;

export function isLoopbackHost(hostname) {
  const h = (hostname || "").toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
}

export function isPublicDocsEndpoint(url) {
  return url.origin === "https://always-on.cloud" && url.pathname.replace(/\/+$/, "") === "/docs/mcp";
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
    // Ignore progress notifications and keepalives before the matching JSON-RPC response.
    for (const event of rawText.split(/\r?\n\r?\n/)) {
      const data = event.split(/\r?\n/).filter(line => line.startsWith("data:"));
      const payload = data.map(line => line.slice(5).trimStart()).join("\n");
      if (!payload || payload === "[DONE]") continue;
      try {
        const message = JSON.parse(payload);
        if (message?.id === PROBE_ID) return message;
      } catch {
        // Continue scanning complete SSE events.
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

// A server may keep the stream open for later notifications. Finish at the matching reply.
async function readInitializeBody(response, contentType) {
  if (!response.body || !contentType.toLowerCase().includes("text/event-stream")) return response.text();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let size = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return pending + decoder.decode();
      size += value.byteLength;
      if (size > 1024 * 1024) throw new Error("MCP initialization stream exceeded 1 MiB");
      const chunk = decoder.decode(value, {stream:true});
      if (!chunk.includes("\n")) {
        pending += chunk;
        continue;
      }
      const events = (pending + chunk).split(/\r?\n\r?\n/);
      pending = events.pop();
      for (const event of events) {
        if (parseJsonRpcResponseBody(contentType, event)) return event;
      }
    }
  } finally {
    void reader.cancel().catch(() => {});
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
  const token = isPublicDocsEndpoint(parsedUrl) ? null : options.token;
  if (token && parsedUrl.protocol !== "https:" && !isLoopbackHost(parsedUrl.hostname)) {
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
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(mcpUrl, {
      method: "POST",
      headers,
      ...(token ? { redirect: "manual" } : {}),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: PROBE_ID,
        method: "initialize",
        params: {
          protocolVersion: SUPPORTED_PROTOCOLS[0],
          capabilities: {},
          clientInfo: { name: clientName, version: "3.2.1" }
        }
      }),
      signal: controller.signal
    });
    if (token && res.status >= 300 && res.status < 400) {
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
    const contentType = res.headers.get("content-type") || "";
    const text = await readInitializeBody(res, contentType);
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
    (res.json?.status === "ok" || res.json?.ok === true);
  return {
    url: healthUrl,
    ok: healthy,
    status: res.status,
    json: res.json,
    error: res.error
  };
}
