import os from "node:os";
import path from "node:path";
import { isAlwaysonServer, scanInstalledClients } from "./clients.mjs";
import { parseMcpConfigFile, redactSecrets } from "./config-parser.mjs";
import { DEFAULT_TIMEOUT_MS, isTrustedEnvTokenHost, probeHealthz, probeMcpInitialize, validInitializeResponse } from "./http-probe.mjs";

// Preserve optional server metadata for scripts while masking credentials in nested fields.
function publicMetadata(value) {
  return JSON.parse(JSON.stringify(value, (_, field) => typeof field === "string" ? redactSecrets(field) : field));
}

function resolveEnvTokenForUrl(rawUrl) {
  const envKey = process.env.ALWAYSON_MEMORY_KEY || null;
  if (!envKey || !rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return isTrustedEnvTokenHost(parsed.hostname) ? envKey : null;
  } catch {
    return null;
  }
}

function resolveTargetFromConfigs(options) {
  if (options.config) {
    const parsed = parseMcpConfigFile(path.resolve(options.config));
    if (parsed.error) {
      return { error: redactSecrets(`${parsed.path}: ${parsed.error}`) };
    }
    const srv = parsed.servers.find((s) => isAlwaysonServer(s) && s.url) || parsed.servers.find((s) => s.url);
    if (!srv) {
      return { error: `No remote MCP server URL found in ${parsed.path}` };
    }
    return {
      url: srv.url,
      token: options.token || srv.bearerToken || resolveEnvTokenForUrl(srv.url) || null,
      source: parsed.path
    };
  }

  const homeDir = path.resolve(options.homeDir || os.homedir());
  const scanned = scanInstalledClients({ homeDir });
  for (const client of scanned) {
    for (const cfgPath of client.configPaths) {
      const parsed = parseMcpConfigFile(cfgPath);
      if (parsed.error) continue;
      const srv = parsed.servers.find((s) => isAlwaysonServer(s) && s.url);
      if (srv) {
        return {
          url: srv.url,
          token: options.token || srv.bearerToken || resolveEnvTokenForUrl(srv.url) || null,
          source: cfgPath
        };
      }
    }
  }

  return {
    error: `No configured AlwaysOn MCP endpoint found under ${homeDir}. Pass --url <mcp-url> or run "npx alwayson-memory-mcp setup".`
  };
}

/**
 * Verifies live `/healthz` or Streamable HTTP MCP `initialize` connectivity with clean exit codes.
 */
export async function runVerify(options = {}) {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  let targetUrl = options.url || null;
  let token = options.token || (targetUrl ? resolveEnvTokenForUrl(targetUrl) : null) || null;
  let source = targetUrl ? "--url" : null;

  if (!targetUrl) {
    const resolved = resolveTargetFromConfigs(options);
    if (resolved.error) {
      const cleanErr = redactSecrets(resolved.error);
      const result = { ok: false, error: cleanErr };
      if (options.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.error(`FAIL: ${cleanErr}`);
      }
      return { exitCode: 1, result };
    }
    targetUrl = resolved.url;
    token = resolved.token;
    source = resolved.source;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    const cleanUrl = redactSecrets(String(targetUrl));
    const result = { ok: false, url: cleanUrl, error: `Invalid URL: ${cleanUrl}` };
    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.error(`FAIL: ${result.error}`);
    }
    return { exitCode: 1, result };
  }

  const isHealthEndpoint = parsedUrl.pathname.replace(/\/+$/, "") === "/healthz";
  if (isHealthEndpoint || options.healthOnly) {
    const health = await probeHealthz(targetUrl, timeoutMs);
    const rawErr = health.error || (health.ok ? null : `HTTP ${health.status} from ${health.url}`);
    const result = {
      ok: health.ok,
      mode: "healthz",
      source,
      url: redactSecrets(health.url),
      status: health.status,
      body: health.json == null ? null : publicMetadata(health.json),
      error: rawErr ? redactSecrets(rawErr) : null
    };
    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log(`OK: ${result.url} returned HTTP ${health.status} (${redactSecrets(JSON.stringify(health.json || {}))})`);
    } else {
      console.error(`FAIL: ${result.error}`);
    }
    return { exitCode: result.ok ? 0 : 1, result };
  }

  const init = await probeMcpInitialize(targetUrl, {
    token,
    timeoutMs,
    clientName: "alwayson-mcp-verify"
  });

  const validRpcResult = validInitializeResponse(init);

  const cleanTargetUrl = redactSecrets(targetUrl);
  const rawErrorMessage = init.error
    ? init.error
    : init.status === 401
      ? `HTTP 401 Unauthorized from ${cleanTargetUrl}. Pass --token / ALWAYSON_MEMORY_KEY or run "npx alwayson-memory-mcp doctor --url ${cleanTargetUrl}".`
      : !validRpcResult
        ? `Unexpected response from ${cleanTargetUrl} (HTTP ${init.status}).`
        : null;
  const errorMessage = rawErrorMessage ? redactSecrets(rawErrorMessage) : null;

  const result = {
    ok: validRpcResult,
    mode: "initialize",
    source,
    url: cleanTargetUrl,
    status: init.status,
    protocolVersion: validRpcResult ? init.json.result.protocolVersion : null,
    serverInfo: validRpcResult ? publicMetadata(init.json.result.serverInfo) : null,
    error: errorMessage
  };

  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok) {
    const serverName = result.serverInfo?.name || "mcp-server";
    const proto = result.protocolVersion || "unknown";
    console.log(`OK: ${cleanTargetUrl} responded to initialize (${serverName}, protocol ${proto}, HTTP ${init.status})`);
  } else {
    console.error(`FAIL: ${result.error}`);
  }

  return { exitCode: result.ok ? 0 : 1, result };
}
