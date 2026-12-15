import os from "node:os";
import path from "node:path";
import { inferClientForConfigPath, isAlwaysonServer, scanInstalledClients } from "./clients.mjs";
import { parseMcpConfigFile, redactSecrets } from "./config-parser.mjs";
import {
  DEFAULT_TIMEOUT_MS,
  fetchJson,
  isLoopbackHost,
  isPublicDocsEndpoint,
  isTrustedEnvTokenHost,
  probeMcpInitialize,
  validInitializeResponse
} from "./http-probe.mjs";

const DEFAULT_MCP_URL = "https://always-on.cloud/mcp";

function addCheck(checks, status, id, message, fix = null) {
  checks.push({
    status,
    id,
    message: redactSecrets(message),
    fix: fix ? redactSecrets(fix) : null
  });
}

function resolveDoctorEnvToken(rawUrl) {
  const envKey = process.env.ALWAYSON_MEMORY_KEY || null;
  if (!envKey || !rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && !isLoopbackHost(parsed.hostname)) return null;
    return isTrustedEnvTokenHost(parsed.hostname) ? envKey : null;
  } catch {
    return null;
  }
}

function deriveWellKnownUrls(mcpUrl) {
  const u = new URL(mcpUrl);
  const origin = u.origin;
  const pathname = u.pathname.replace(/\/+$/, "") || "";
  const workspaceMatch = pathname.match(/^\/t\/([^/]+)\/mcp$/i);

  if (workspaceMatch) {
    const slug = workspaceMatch[1].toLowerCase();
    return {
      protectedResourceCandidates: [
        `${origin}/.well-known/oauth-protected-resource/t/${slug}/mcp`,
        `${origin}/.well-known/oauth-protected-resource`
      ],
      authServerCandidates: [
        `${origin}/.well-known/oauth-authorization-server/t/${slug}`,
        `${origin}/.well-known/oauth-authorization-server`
      ]
    };
  }

  return {
    protectedResourceCandidates: [
      `${origin}/.well-known/oauth-protected-resource/mcp`,
      `${origin}/.well-known/oauth-protected-resource`
    ],
    authServerCandidates: [`${origin}/.well-known/oauth-authorization-server`]
  };
}

async function probeFirstValidJson(urls, timeoutMs) {
  let lastResult = null;
  for (const url of urls) {
    const res = await fetchJson(url, timeoutMs);
    lastResult = { url, ...res };
    if (res.ok && res.json && typeof res.json === "object") {
      return lastResult;
    }
  }
  return lastResult;
}

function inspectParsedConfig(parsed, checks) {
  if (parsed.error) {
    const fixCmd =
      parsed.format === "toml"
        ? `Check TOML syntax in ${parsed.path} or re-run "codex mcp add alwayson --url https://always-on.cloud/mcp"`
        : `Fix JSON syntax in ${parsed.path} (or restore ${parsed.path}.bak if present)`;
    addCheck(checks, "fail", "config_syntax", `${parsed.path}: ${parsed.error}`, fixCmd);
    return [];
  }

  addCheck(checks, "pass", "config_syntax", `${parsed.path}: valid ${parsed.format.toUpperCase()} syntax`);

  const normalizedPath = parsed.path.replace(/\\/g, "/");
  const isRepoLocal =
    normalizedPath.includes("/.vscode/mcp.json") ||
    normalizedPath.includes("/.roo/mcp.json") ||
    normalizedPath.endsWith("/.mcp.json");
  if (isRepoLocal && parsed.containsRawKey) {
    addCheck(
      checks,
      "warn",
      "repo_secret_hygiene",
      `${parsed.path}: raw awm_ key detected in a repository-local MCP file`,
      `Replace the literal key with "\${env:ALWAYSON_MEMORY_KEY}" or move it to your user-level config`
    );
  }

  const clientSpec = inferClientForConfigPath(parsed.path);
  const alwaysonServers = parsed.servers.filter(isAlwaysonServer);

  if (alwaysonServers.length === 0) {
    addCheck(
      checks,
      "warn",
      "alwayson_entry",
      `${parsed.path}: no AlwaysOn MCP server entry found`,
      `Run "npx alwayson-memory-mcp setup" or add AlwaysOn at https://always-on.cloud/setup?from=cli`
    );
    return [];
  }

  for (const srv of alwaysonServers) {
    if (clientSpec && clientSpec.rootKey && srv.rootKey !== clientSpec.rootKey) {
      addCheck(
        checks,
        "fail",
        "config_root_key",
        `${parsed.path}: ${clientSpec.name} expects root key "${clientSpec.rootKey}", found "${srv.rootKey}"`,
        `Move "${srv.name}" under "${clientSpec.rootKey}" in ${parsed.path}`
      );
    }
    if (clientSpec && clientSpec.urlField && srv.urlField && srv.urlField !== clientSpec.urlField) {
      addCheck(
        checks,
        "fail",
        "config_url_field",
        `${parsed.path}: ${clientSpec.name} expects "${clientSpec.urlField}", found "${srv.urlField}"`,
        `Rename "${srv.urlField}" to "${clientSpec.urlField}" for "${srv.name}" in ${parsed.path}`
      );
    }
    if (!srv.url && !srv.command) {
      addCheck(
        checks,
        "fail",
        "missing_url",
        `${parsed.path}: server "${srv.name}" is missing a remote URL`,
        `Set "${clientSpec?.urlField || "url"}": "https://always-on.cloud/mcp" on "${srv.name}"`
      );
    }
    if (srv.disabled) {
      addCheck(
        checks,
        "warn",
        "server_disabled",
        `${parsed.path}: server "${srv.name}" is marked disabled: true`,
        `Set "disabled": false in ${parsed.path} to enable AlwaysOn`
      );
    }
  }

  return alwaysonServers.filter((s) => Boolean(s.url));
}

async function inspectEndpoint(target, options, checks) {
  let parsedUrl;
  try {
    parsedUrl = new URL(target.url);
  } catch {
    addCheck(
      checks,
      "fail",
      "invalid_url",
      `Invalid MCP URL: "${target.url}"`,
      `Replace "${target.url}" with https://always-on.cloud/mcp`
    );
    return;
  }

  const loopback = isLoopbackHost(parsedUrl.hostname);
  if (parsedUrl.protocol !== "https:" && !loopback) {
    addCheck(
      checks,
      "fail",
      "https_required",
      `Insecure transport "${parsedUrl.protocol}" for ${target.url}`,
      `Change ${target.url} to https://${parsedUrl.host}${parsedUrl.pathname}`
    );
  } else {
    addCheck(
      checks,
      "pass",
      "transport_scheme",
      loopback && parsedUrl.protocol === "http:"
        ? `Local loopback endpoint accepted for testing (${target.url})`
        : `Endpoint uses HTTPS (${target.url})`
    );
  }

  if (parsedUrl.pathname === "/" || parsedUrl.pathname === "") {
    addCheck(
      checks,
      "warn",
      "endpoint_path",
      `URL ${target.url} points to site root instead of an MCP endpoint`,
      `Use ${parsedUrl.origin}/mcp (OAuth) or ${parsedUrl.origin}/t/<workspace>/mcp`
    );
  }

  if (options.offline) {
    addCheck(checks, "pass", "offline_skip", `Offline mode: skipped remote OAuth and HTTP probes for ${target.url}`);
    return;
  }

  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  if (isPublicDocsEndpoint(parsedUrl)) {
    const response = await probeMcpInitialize(target.url, {timeoutMs, clientName: "alwayson-mcp-doctor"});
    if (validInitializeResponse(response)) {
      addCheck(checks, "pass", "mcp_reachability", "Connected to AlwaysOn Docs without a key.");
    } else {
      addCheck(checks, "fail", "mcp_reachability", "AlwaysOn Docs did not return a valid MCP response.",
        "Check your connection and try the public Docs URL again.");
    }
    return;
  }
  const { protectedResourceCandidates, authServerCandidates } = deriveWellKnownUrls(target.url);

  const prm = await probeFirstValidJson(protectedResourceCandidates, timeoutMs);
  const prmValid =
    prm &&
    prm.ok &&
    prm.json &&
    typeof prm.json.resource === "string" &&
    Array.isArray(prm.json.authorization_servers) &&
    prm.json.authorization_servers.length > 0;

  if (!prmValid) {
    const statusText = prm?.error || `HTTP ${prm?.status ?? 0}`;
    addCheck(
      checks,
      "fail",
      "oauth_protected_resource",
      `RFC 9728 Protected Resource Metadata check failed at ${prm?.url || protectedResourceCandidates[0]} (${statusText})`,
      `Verify ${parsedUrl.origin}/.well-known/oauth-protected-resource/mcp returns HTTP 200 JSON with "resource" and "authorization_servers"`
    );
  } else {
    addCheck(checks, "pass", "oauth_protected_resource", `RFC 9728 metadata OK (${prm.url})`);
  }

  const extraAuthCandidates = [];
  if (prmValid) {
    for (const authBase of prm.json.authorization_servers) {
      if (typeof authBase === "string" && authBase.startsWith("http")) {
        const cleanAuth = authBase.replace(/\/+$/, "");
        extraAuthCandidates.push(`${cleanAuth}/.well-known/oauth-authorization-server`);
      }
    }
  }
  const asCandidates = [...new Set([...authServerCandidates, ...extraAuthCandidates])];
  const asMeta = await probeFirstValidJson(asCandidates, timeoutMs);
  const asValid =
    asMeta &&
    asMeta.ok &&
    asMeta.json &&
    typeof asMeta.json.authorization_endpoint === "string" &&
    typeof asMeta.json.token_endpoint === "string";

  if (!asValid) {
    const statusText = asMeta?.error || `HTTP ${asMeta?.status ?? 0}`;
    addCheck(
      checks,
      "fail",
      "oauth_authorization_server",
      `RFC 8414 OAuth Authorization Server Metadata check failed at ${asMeta?.url || asCandidates[0]} (${statusText})`,
      `Verify ${parsedUrl.origin}/.well-known/oauth-authorization-server returns HTTP 200 JSON with authorization_endpoint and token_endpoint`
    );
  } else {
    addCheck(checks, "pass", "oauth_authorization_server", `Found the OAuth sign-in and token endpoints (${asMeta.url})`);
  }

  const transportSafe = parsedUrl.protocol === "https:" || loopback;
  const effectiveToken = transportSafe ? target.bearerToken || null : null;
  const probe = await probeMcpInitialize(target.url, {
    token: effectiveToken,
    timeoutMs,
    clientName: "alwayson-mcp-doctor"
  });

  if (probe.error) {
    addCheck(
      checks,
      "fail",
      "mcp_reachability",
      `Streamable HTTP unreachable at ${target.url}: ${probe.error}`,
      `Check network/DNS/TLS and run "npx alwayson-memory-mcp verify --url ${target.url}"`
    );
    return;
  }

  if (validInitializeResponse(probe)) {
    addCheck(checks, "pass", "mcp_reachability", `Streamable HTTP initialize OK (HTTP 200 at ${target.url})`);
    return;
  }

  if (probe.status === 401) {
    const hasResourceMetadataHeader = Boolean(
      probe.wwwAuthenticate &&
        /bearer/i.test(probe.wwwAuthenticate) &&
        /resource_metadata=/i.test(probe.wwwAuthenticate)
    );
    if (effectiveToken) {
      addCheck(
        checks,
        "fail",
        "mcp_auth_401",
        `HTTP 401 Unauthorized from ${target.url} with configured Bearer key`,
        `Mint a new connection key at https://always-on.cloud/setup?from=cli or update ${target.sourcePath || "your MCP config"}`
      );
    } else if (hasResourceMetadataHeader && prmValid && asValid) {
      addCheck(
        checks,
        "pass",
        "mcp_oauth_challenge",
        `HTTP 401 OAuth challenge healthy with RFC 9728 resource_metadata (${target.url})`
      );
    } else {
      addCheck(
        checks,
        "fail",
        "mcp_auth_401",
        `HTTP 401 from ${target.url} missing RFC 9728 WWW-Authenticate resource_metadata or OAuth discovery`,
        `Run "npx alwayson-memory-mcp setup" to obtain a connection key or verify ${parsedUrl.origin}/.well-known/oauth-protected-resource`
      );
    }
    return;
  }

  addCheck(
    checks,
    "fail",
    "mcp_reachability",
    `Invalid MCP initialize response from ${target.url} (HTTP ${probe.status})`,
    `Verify the endpoint URL in ${target.sourcePath || "your request"} (expected /mcp, /t/<slug>/mcp, or /docs/mcp)`
  );
}

/**
 * Diagnoses local MCP config files, HTTPS hygiene, RFC 9728 / OAuth metadata, and Streamable HTTP reachability.
 */
export async function runDoctor(options = {}) {
  const checks = [];
  const inspectedConfigs = [];
  const targets = [];
  const seenUrls = new Set();

  const configPaths = Array.isArray(options.configs) ? options.configs : [];
  if (configPaths.length > 0) {
    for (const cfgPath of configPaths) {
      const resolved = path.resolve(cfgPath);
      const parsed = parseMcpConfigFile(resolved);
      inspectedConfigs.push(resolved);
      if (!parsed.exists) {
        addCheck(
          checks,
          "fail",
          "config_missing",
          `Config file not found: ${resolved}`,
          `Check the --config path or run "npx alwayson-memory-mcp setup" to locate your client config`
        );
        continue;
      }
      const servers = inspectParsedConfig(parsed, checks);
      for (const srv of servers) {
        const key = `${srv.url}|${Boolean(srv.bearerToken)}`;
        if (!seenUrls.has(key)) {
          seenUrls.add(key);
          targets.push({ url: srv.url, bearerToken: srv.bearerToken, sourcePath: resolved });
        }
      }
    }
  } else if (!options.url) {
    const homeDir = path.resolve(options.homeDir || os.homedir());
    const scanned = scanInstalledClients({ homeDir });
    const detectedWithFiles = scanned.filter((c) => c.detected && c.configPaths.length > 0);

    if (detectedWithFiles.length === 0) {
      addCheck(
        checks,
        "warn",
        "no_local_configs",
        `No local MCP config files found under ${homeDir}`,
        `Run "npx alwayson-memory-mcp setup" or pass "--config <path>" / "--url <mcp-url>"`
      );
    } else {
      for (const client of detectedWithFiles) {
        for (const cfgPath of client.configPaths) {
          inspectedConfigs.push(cfgPath);
          const parsed = parseMcpConfigFile(cfgPath);
          const servers = inspectParsedConfig(parsed, checks);
          for (const srv of servers) {
            const key = `${srv.url}|${Boolean(srv.bearerToken)}`;
            if (!seenUrls.has(key)) {
              seenUrls.add(key);
              targets.push({ url: srv.url, bearerToken: srv.bearerToken, sourcePath: cfgPath });
            }
          }
        }
      }
    }
  }

  if (options.url) {
    const urlTransportSafe = (() => {
      try {
        const u = new URL(options.url);
        return u.protocol === "https:" || isLoopbackHost(u.hostname);
      } catch {
        return false;
      }
    })();
    targets.push({
      url: options.url,
      bearerToken:
        (urlTransportSafe ? options.token : null) || resolveDoctorEnvToken(options.url) || null,
      sourcePath: "--url"
    });
  } else if (targets.length === 0 && !options.offline && configPaths.length === 0) {
    targets.push({
      url: DEFAULT_MCP_URL,
      bearerToken: options.token || resolveDoctorEnvToken(DEFAULT_MCP_URL) || null,
      sourcePath: "default"
    });
  }

  for (const target of targets) {
    await inspectEndpoint(target, options, checks);
  }

  const failures = checks.filter((c) => c.status === "fail");
  const warnings = checks.filter((c) => c.status === "warn");
  const ok = failures.length === 0;
  const result = {
    ok,
    offline: Boolean(options.offline),
    inspectedConfigs,
    probedEndpoints: targets.map((t) => t.url),
    summary: {
      pass: checks.filter((c) => c.status === "pass").length,
      warn: warnings.length,
      fail: failures.length
    },
    checks
  };

  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
    return { exitCode: ok ? 0 : 1, result };
  }

  console.log("AlwaysOn Memory Doctor — MCP Config & Auth Diagnostics\n");
  for (const check of checks) {
    const tag = check.status === "pass" ? "[PASS]" : check.status === "warn" ? "[WARN]" : "[FAIL]";
    console.log(`${tag} ${check.message}`);
    if (check.fix) {
      console.log(`       Fix: ${check.fix}`);
    }
  }
  console.log(
    `\nSummary: ${result.summary.pass} passed, ${result.summary.warn} warning(s), ${result.summary.fail} failed.`
  );

  return { exitCode: ok ? 0 : 1, result };
}
