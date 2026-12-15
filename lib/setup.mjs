import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { CLIENTS, getClient, scanInstalledClients } from "./clients.mjs";

const DEFAULT_BASE_URL = "https://always-on.cloud";

function buildSetupUrl(baseUrl, toolKey) {
  const cleanBase = (baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const params = new URLSearchParams({ from: "cli" });
  if (toolKey) {
    params.set("tool", toolKey);
  }
  return `${cleanBase}/setup?${params.toString()}`;
}

export function resolveBrowserLaunchCommand(url, platform = process.platform) {
  let parsed;
  try {
    parsed = new URL(String(url ?? ""));
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }
  const safeUrl = parsed.toString();
  if (platform === "darwin") {
    return { cmd: "open", args: [safeUrl] };
  }
  if (platform === "win32") {
    return { cmd: "rundll32.exe", args: ["url.dll,FileProtocolHandler", safeUrl] };
  }
  return { cmd: "xdg-open", args: [safeUrl] };
}

function tryOpenBrowser(url) {
  try {
    const launch = resolveBrowserLaunchCommand(url);
    if (!launch) return false;
    const child = spawn(launch.cmd, launch.args, { detached: true, stdio: "ignore" });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

/**
 * Read-only local scanner across all 19 supported AI tools.
 * Never transmits local data or background telemetry.
 */
export async function runSetup(options = {}) {
  const homeDir = path.resolve(options.homeDir || os.homedir());
  const baseUrl = options.baseUrl || DEFAULT_BASE_URL;

  if (options.tool && !getClient(options.tool)) {
    const known = CLIENTS.map((c) => c.key).join(", ");
    const result = {
      ok: false,
      error: `Unknown tool "${options.tool}". Supported tools: ${known}`
    };
    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.error(`Error: ${result.error}`);
    }
    return { exitCode: 1, result };
  }

  const scanned = scanInstalledClients({ homeDir });
  const detected = scanned.filter((c) => c.detected);
  const configured = scanned.filter((c) => c.configured);
  const primaryTool = options.tool || (detected[0] ? detected[0].key : null);
  const setupUrl = buildSetupUrl(baseUrl, primaryTool);

  const perClientUrls = {};
  for (const client of detected) {
    perClientUrls[client.key] = buildSetupUrl(baseUrl, client.key);
  }

  let browserLaunched = false;
  if (options.open && !options.json) {
    browserLaunched = tryOpenBrowser(setupUrl);
  }

  const result = {
    ok: true,
    readOnly: true,
    telemetry: "none",
    homeDir,
    totalSupportedClients: CLIENTS.length,
    detectedCount: detected.length,
    configuredCount: configured.length,
    primaryTool,
    setupUrl,
    perClientUrls,
    browserLaunched,
    detected: detected.map((c) => ({
      key: c.key,
      name: c.name,
      category: c.category,
      method: c.method,
      configured: c.configured,
      configPaths: c.configPaths,
      parseError: c.parseError
    })),
    clients: scanned
  };

  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
    return { exitCode: 0, result };
  }

  console.log("AlwaysOn Memory CLI — 19-Client Read-Only Setup Scanner");
  console.log(`Scanned home: ${homeDir} (0 network calls, 0 background telemetry)\n`);

  if (detected.length === 0) {
    console.log("No local IDE or CLI MCP config files detected yet.");
  } else {
    console.log(`Detected ${detected.length} installed tool(s):`);
    for (const item of detected) {
      const status = item.parseError
        ? "malformed config (run `alwayson-mcp doctor`)"
        : item.configured
          ? "AlwaysOn configured"
          : "ready to connect";
      console.log(`  - ${item.name} (${item.key}) [${status}]`);
      for (const p of item.configPaths) {
        console.log(`      ${p}`);
      }
    }
  }

  const browserClients = CLIENTS.filter((c) => c.method === "browser")
    .map((c) => c.name)
    .join(", ");
  console.log(`\nWeb & desktop connectors also supported (${CLIENTS.length} total): ${browserClients}`);
  console.log(`\nOpen setup in your browser:\n  ${setupUrl}`);
  if (detected.length > 1) {
    console.log("\nPer-tool quick links:");
    for (const item of detected) {
      console.log(`  ${item.key}: ${perClientUrls[item.key]}`);
    }
  }
  if (options.open) {
    console.log(
      browserLaunched
        ? "\nLaunched your default browser to AlwaysOn Setup."
        : "\nCould not launch browser automatically — open the URL above manually."
    );
  }
  console.log("\nNext: run `npx alwayson-memory-mcp doctor` to validate configs and remote auth.");

  return { exitCode: 0, result };
}
