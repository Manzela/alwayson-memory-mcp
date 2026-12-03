import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseMcpConfigFile, sanitizeServerForOutput } from "./config-parser.mjs";

/**
 * All 19 supported AI clients matching AlwaysOn Memory's `src/ui/clients.ts`.
 * Read-only local path metadata for `setup` detection and `doctor` validation.
 */
export const CLIENTS = Object.freeze([
  {
    key: "claude-code",
    name: "Claude Code",
    method: "key",
    featured: true,
    category: "cli",
    where: "~/.claude.json",
    format: "json",
    rootKey: "mcpServers",
    urlField: "url",
    relPaths: [".claude.json", ".claude/settings.json"]
  },
  {
    key: "cursor",
    name: "Cursor",
    method: "key",
    featured: true,
    category: "ide",
    where: "~/.cursor/mcp.json",
    format: "json",
    rootKey: "mcpServers",
    urlField: "url",
    relPaths: [".cursor/mcp.json"]
  },
  {
    key: "vscode",
    name: "VS Code",
    method: "key",
    featured: true,
    category: "ide",
    where: "VS Code User mcp.json",
    format: "json",
    rootKey: "servers",
    urlField: "url",
    relPaths: [
      "Library/Application Support/Code/User/mcp.json",
      ".config/Code/User/mcp.json",
      "AppData/Roaming/Code/User/mcp.json",
      ".vscode/mcp.json"
    ]
  },
  {
    key: "codex",
    name: "Codex",
    method: "key",
    featured: true,
    category: "cli",
    where: "~/.codex/config.toml",
    format: "toml",
    rootKey: "mcp_servers",
    urlField: "url",
    relPaths: [".codex/config.toml"]
  },
  {
    key: "antigravity",
    name: "Antigravity",
    method: "key",
    featured: true,
    category: "ide",
    where: "~/.gemini/antigravity/mcp_config.json",
    format: "json",
    rootKey: "mcpServers",
    urlField: "serverUrl",
    relPaths: [".gemini/antigravity/mcp_config.json"]
  },
  {
    key: "chatgpt",
    name: "ChatGPT",
    method: "browser",
    featured: true,
    category: "chat",
    where: "ChatGPT settings",
    format: "browser",
    rootKey: null,
    urlField: null,
    relPaths: []
  },
  {
    key: "claude",
    name: "Claude",
    method: "browser",
    featured: true,
    category: "chat",
    where: "Claude settings",
    format: "browser",
    rootKey: "mcpServers",
    urlField: "url",
    relPaths: [
      "Library/Application Support/Claude/claude_desktop_config.json",
      ".config/Claude/claude_desktop_config.json",
      "AppData/Roaming/Claude/claude_desktop_config.json"
    ]
  },
  {
    key: "grok",
    name: "Grok",
    method: "browser",
    featured: true,
    category: "chat",
    where: "grok.com/connectors or grok CLI",
    format: "browser",
    rootKey: "mcpServers",
    urlField: "url",
    relPaths: [".grok/mcp.json", ".config/grok/mcp.json"]
  },
  {
    key: "windsurf",
    name: "Windsurf",
    method: "key",
    featured: false,
    category: "ide",
    where: "~/.codeium/windsurf/mcp_config.json",
    format: "json",
    rootKey: "mcpServers",
    urlField: "serverUrl",
    relPaths: [".codeium/windsurf/mcp_config.json"]
  },
  {
    key: "jetbrains",
    name: "JetBrains AI",
    method: "key",
    featured: false,
    category: "ide",
    where: "Settings -> AI Assistant -> MCP",
    format: "json",
    rootKey: "mcpServers",
    urlField: "url",
    relPaths: [".idea/mcp.json"]
  },
  {
    key: "kiro",
    name: "Kiro",
    method: "key",
    featured: false,
    category: "ide",
    where: "~/.kiro/settings/mcp.json",
    format: "json",
    rootKey: "mcpServers",
    urlField: "url",
    relPaths: [".kiro/settings/mcp.json"]
  },
  {
    key: "gemini-cli",
    name: "Gemini CLI",
    method: "key",
    featured: false,
    category: "cli",
    where: "~/.gemini/settings.json",
    format: "json",
    rootKey: "mcpServers",
    urlField: "httpUrl",
    relPaths: [".gemini/settings.json"]
  },
  {
    key: "opencode",
    name: "OpenCode",
    method: "key",
    featured: false,
    category: "cli",
    where: "~/.config/opencode/opencode.json",
    format: "json",
    rootKey: "mcp",
    urlField: "url",
    relPaths: [".config/opencode/opencode.json"]
  },
  {
    key: "copilot-cli",
    name: "GitHub Copilot CLI",
    method: "key",
    featured: false,
    category: "cli",
    where: "~/.copilot/mcp-config.json",
    format: "json",
    rootKey: "mcpServers",
    urlField: "url",
    relPaths: [".copilot/mcp-config.json"]
  },
  {
    key: "zed",
    name: "Zed",
    method: "key",
    featured: false,
    category: "ide",
    where: "Zed settings.json",
    format: "json",
    rootKey: "context_servers",
    urlField: "url",
    relPaths: [
      ".config/zed/settings.json",
      "Library/Application Support/Zed/settings.json"
    ]
  },
  {
    key: "cline",
    name: "Cline / Roo Code",
    method: "key",
    featured: false,
    category: "ide",
    where: "mcp_settings.json / .roo/mcp.json",
    format: "json",
    rootKey: "mcpServers",
    urlField: "url",
    relPaths: [
      ".cline/mcp_settings.json",
      ".roo/mcp.json",
      "Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json",
      ".config/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json",
      "Library/Application Support/Code/User/globalStorage/rooveterinaryinc.roo-cline/settings/mcp_settings.json",
      ".config/Code/User/globalStorage/rooveterinaryinc.roo-cline/settings/mcp_settings.json"
    ]
  },
  {
    key: "le-chat",
    name: "Le Chat (Mistral)",
    method: "browser",
    featured: false,
    category: "chat",
    where: "Le Chat Connectors",
    format: "browser",
    rootKey: null,
    urlField: null,
    relPaths: []
  },
  {
    key: "perplexity",
    name: "Perplexity",
    method: "browser",
    featured: false,
    category: "chat",
    where: "Perplexity Connectors",
    format: "browser",
    rootKey: null,
    urlField: null,
    relPaths: []
  },
  {
    key: "raycast",
    name: "Raycast AI",
    method: "browser",
    featured: false,
    category: "chat",
    where: "Raycast MCP Settings",
    format: "browser",
    rootKey: null,
    urlField: null,
    relPaths: []
  }
]);

export function getClient(key) {
  return CLIENTS.find((c) => c.key === key) || null;
}

export function isAlwaysonServer(server) {
  const name = (server.name || "").toLowerCase();
  const url = (server.url || "").toLowerCase();
  return name.includes("alwayson") || url.includes("always-on.cloud");
}

/**
 * Matches a config file path back to the most specific client spec, if any.
 */
export function inferClientForConfigPath(filePath) {
  const normalized = path.resolve(filePath).replace(/\\/g, "/");
  for (const client of CLIENTS) {
    for (const rel of client.relPaths) {
      if (normalized.endsWith(`/${rel}`)) {
        return client;
      }
    }
  }
  return null;
}

/**
 * Read-only local scanner across all 19 supported clients.
 * Checks candidate config files under `homeDir` without mutating files or sending telemetry.
 */
export function scanInstalledClients(options = {}) {
  const homeDir = path.resolve(options.homeDir || os.homedir());
  const results = [];

  for (const client of CLIENTS) {
    const existingFiles = [];
    for (const rel of client.relPaths) {
      const fullPath = path.join(homeDir, rel);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isFile()) {
          existingFiles.push({ rel, fullPath });
        }
      } catch {
        // File does not exist; continue scanning.
      }
    }

    let configured = false;
    let parseError = null;
    const servers = [];
    const matchedPaths = existingFiles.map((f) => f.fullPath);

    for (const file of existingFiles) {
      const parsed = parseMcpConfigFile(file.fullPath);
      if (parsed.error && !parseError) {
        parseError = parsed.error;
      }
      for (const server of parsed.servers) {
        servers.push(sanitizeServerForOutput(server));
        if (isAlwaysonServer(server)) {
          configured = true;
        }
      }
    }

    results.push({
      key: client.key,
      name: client.name,
      category: client.category,
      method: client.method,
      featured: client.featured,
      where: client.where,
      detected: existingFiles.length > 0,
      configured,
      configPaths: matchedPaths,
      parseError,
      servers
    });
  }

  return results;
}
