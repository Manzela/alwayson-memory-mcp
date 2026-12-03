#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runDemo } from "../lib/demo.mjs";
import { runDoctor } from "../lib/doctor.mjs";
import { runSetup } from "../lib/setup.mjs";
import { runVerify } from "../lib/verify.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../package.json"), "utf8"));

function printHelp() {
  console.log(`alwayson-mcp v${pkg.version} — AlwaysOn Memory Companion CLI

Usage:
  alwayson-mcp <command> [options]

Commands:
  setup     Read-only local scan across 19 AI clients & print setup URL
  doctor    Diagnose local MCP configs, HTTPS, RFC 9728 / OAuth metadata, and reachability
  verify    Test live /healthz or Streamable HTTP initialize against a URL or config
  demo      Run offline Claude Code -> Cursor cross-tool recall demo

Options:
  --home <dir>       Override home directory for config scanning (setup, doctor, verify)
  --tool <key>       Target client key for setup (e.g. cursor, claude-code, codex)
  --open             Launch browser for setup (disabled by default)
  --config <path>    Inspect a specific MCP JSON/TOML config file (doctor, verify)
  --url <url>        Target MCP or /healthz URL (doctor, verify, setup base)
  --token <token>    Bearer token for verify/doctor (or set ALWAYSON_MEMORY_KEY)
  --offline          Skip remote network probes in doctor
  --health-only      Probe /healthz only in verify
  --timeout <ms>     HTTP timeout in milliseconds (default: 5000)
  --json             Print structured JSON output
  -v, --version      Print CLI version
  -h, --help         Show this help message
`);
}

function parseArgs(argv) {
  const positionals = [];
  const flags = { configs: [] };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      flags.help = true;
    } else if (arg === "-v" || arg === "--version") {
      flags.version = true;
    } else if (arg === "--json") {
      flags.json = true;
    } else if (arg === "--open") {
      flags.open = true;
    } else if (arg === "--offline") {
      flags.offline = true;
    } else if (arg === "--health-only") {
      flags.healthOnly = true;
    } else if (arg === "--home" && i + 1 < argv.length) {
      flags.homeDir = argv[++i];
    } else if (arg === "--tool" && i + 1 < argv.length) {
      flags.tool = argv[++i];
    } else if (arg === "--config" && i + 1 < argv.length) {
      flags.configs.push(argv[++i]);
    } else if (arg === "--url" && i + 1 < argv.length) {
      flags.url = argv[++i];
    } else if (arg === "--token" && i + 1 < argv.length) {
      flags.token = argv[++i];
    } else if (arg === "--timeout" && i + 1 < argv.length) {
      const parsed = Number(argv[++i]);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        return { error: "Invalid --timeout value; expected positive milliseconds" };
      }
      flags.timeoutMs = parsed;
    } else if (arg.startsWith("-")) {
      return { error: `Unknown flag: ${arg}` };
    } else {
      positionals.push(arg);
    }
  }

  return { command: positionals[0] || null, flags, error: null };
}

async function main() {
  const major = Number(process.versions.node.split(".")[0]);
  if (major < 22) {
    console.error(`Error: Node.js >= 22 is required (detected ${process.versions.node}).`);
    process.exit(1);
  }

  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.error) {
    console.error(`Error: ${parsed.error}`);
    printHelp();
    process.exit(1);
  }

  if (parsed.flags.version) {
    console.log(pkg.version);
    process.exit(0);
  }

  if (parsed.flags.help || parsed.command === "help") {
    printHelp();
    process.exit(0);
  }

  const { command, flags } = parsed;
  if (!command) {
    printHelp();
    process.exit(1);
  }

  let outcome;
  switch (command) {
    case "setup":
      outcome = await runSetup({
        homeDir: flags.homeDir,
        tool: flags.tool,
        baseUrl: flags.url,
        open: flags.open,
        json: flags.json
      });
      break;
    case "doctor":
      outcome = await runDoctor({
        homeDir: flags.homeDir,
        configs: flags.configs,
        url: flags.url,
        token: flags.token,
        offline: flags.offline,
        timeoutMs: flags.timeoutMs,
        json: flags.json
      });
      break;
    case "verify":
      outcome = await runVerify({
        homeDir: flags.homeDir,
        config: flags.configs[0],
        url: flags.url,
        token: flags.token,
        healthOnly: flags.healthOnly,
        timeoutMs: flags.timeoutMs,
        json: flags.json
      });
      break;
    case "demo":
      outcome = await runDemo({ json: flags.json });
      break;
    default:
      console.error(`Error: Unknown command "${command}".`);
      printHelp();
      process.exit(1);
  }

  process.exit(outcome.exitCode);
}

main().catch((err) => {
  console.error(`Unexpected error: ${err?.message || err}`);
  process.exit(1);
});
