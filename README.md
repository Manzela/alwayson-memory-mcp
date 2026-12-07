<p align="center">
  <img src="assets/icon-512.png" alt="AlwaysOn Memory" width="88" height="88" />
</p>

<h1 align="center">AlwaysOn Memory — Remote MCP Server, Companion CLI &amp; Client Packaging</h1>

<p align="center">
  <strong>New AI session. Same project context.</strong><br />
  Persistent project memory, structured session handoffs, and zero-dependency terminal setup &amp; diagnostics over Streamable HTTP MCP (<code>https://always-on.cloud/mcp</code>).
</p>

<p align="center">
  <a href="https://always-on.cloud">Website</a> ·
  <a href="https://always-on.cloud/docs">Documentation</a> ·
  <a href="https://always-on.cloud/setup">Setup</a> ·
  <a href="https://registry.modelcontextprotocol.io/v0.1/servers/cloud.always-on%2Fmemory/versions/latest">Official MCP Registry</a> ·
  <a href="https://always-on.cloud/skill.md">Agent Skill</a> ·
  <a href="https://always-on.cloud/pricing">Pricing</a>
</p>

<p align="center">
  <a href="https://glama.ai/mcp/connectors/cloud.always-on/memory"><img src="https://glama.ai/mcp/servers/@Manzela/alwayson-memory-mcp/badges/card.svg" alt="Glama MCP Connector" /></a>
</p>

---

![AlwaysOn Memory Hero](assets/screenshots/home-light.png)

## Companion CLI (`v3.2.0`, MIT, Zero Dependencies, Node.js >= 22)

Solve two daily MCP setup headaches directly from your terminal:

1. **Auto-detect local AI tools (`setup`)** across 19 editors, CLIs, and chat connectors with zero background telemetry.
2. **Diagnose opaque `401`, CORS, TLS, and malformed config errors (`doctor` &amp; `verify`)** and print exact 1-line fixes.

```bash
# 1. Watch an offline Claude Code -> Cursor recall demo (0 signup, 0 network calls)
npx alwayson-memory-mcp demo

# 2. Scan local configs (read-only) and get your setup URL
npx alwayson-memory-mcp setup

# 3. Diagnose local MCP JSON/TOML configs and remote browser-approval discovery
npx alwayson-memory-mcp doctor

# 4. Verify live Streamable HTTP connectivity or /healthz
npx alwayson-memory-mcp verify --url https://always-on.cloud/docs/mcp
```

Or install globally:

```bash
npm install -g alwayson-memory-mcp
alwayson-mcp doctor
```

| Command | What it does | Key flags |
| --- | --- | --- |
| `alwayson-mcp demo` | Runs an offline `Claude Code -> Cursor` memory recall walkthrough in ~5 seconds. | `--json` |
| `alwayson-mcp setup` | Read-only scan of local config files across 19 AI tools; prints `https://always-on.cloud/setup?from=cli&tool=<client>`. Zero telemetry. | `--home <dir>`, `--tool <key>`, `--open`, `--json` |
| `alwayson-mcp doctor` | Validates JSON/TOML syntax, checks client schema keys (`serverUrl`, `httpUrl`, `context_servers`), checks HTTPS, probes RFC 9728 protected-resource metadata, and checks Streamable HTTP reachability. | `--config <path>`, `--home <dir>`, `--url <url>`, `--offline`, `--json` |
| `alwayson-mcp verify` | Tests live `/healthz` or Streamable HTTP `initialize` with clean `0`/`1` exit codes for scripts and CI. | `--url <url>`, `--token <token>`, `--config <path>`, `--health-only`, `--json` |

## Why AlwaysOn Memory?

- **Hosted Streamable HTTP MCP across 19+ AI tools:** Connect Claude Code, Cursor, VS Code, GitHub Copilot CLI, Windsurf, Cline, Roo Code, Kiro, Zed, JetBrains, Gemini CLI, OpenAI Codex CLI, OpenCode, Grok CLI, Antigravity, Raycast, Claude, ChatGPT, Grok, Mistral Le Chat, Perplexity, and Docker MCP Toolkit directly to `https://always-on.cloud/mcp` using browser approval (PKCE S256, rotating refresh tokens, strict redirect allowlist) or per-workspace connection keys.
- **Physically isolated &amp; encrypted per-workspace storage:** Each workspace runs in its own isolated storage unit with fast deterministic keyword search, AES-256-GCM envelope encryption for session handoffs and inbox messages, automatic pre-storage secret redaction, and prompt-injection boundary protections.
- **Portable backup &amp; non-destructive restore:** Export workspace data anytime with SHA-256 verified JSON and UTF-8 Markdown export (`?format=markdown`), plus a non-destructive append Restore UI and browser-only `/migrate` importer.
- **Explicit memory control:** Memories are saved only when you or your AI tool explicitly calls a memory tool, and every note is readable, editable, and deletable in the web UI.
- **Free tier (no credit card required):** 150 memories, 10 MB isolated storage, 300 daily requests, 25 handoffs, 1 browser-approved app, and 20 daily exports. Paid plans (`Pro Solo`, `Team`, `Team Scale`) include a 14-day free trial for eligible accounts and 2 months free on annual billing.

## Quick Install

### Claude Code (Direct MCP or Plugin Marketplace)
```bash
# Option A: Direct Streamable HTTP MCP (browser approval)
claude mcp add --transport http alwayson https://always-on.cloud/mcp

# Option B: Claude Code Plugin Marketplace (installs MCP + Agent Skill)
# Inside Claude Code:
#   /plugin marketplace add Manzela/alwayson-memory-mcp
#   /plugin install alwayson-memory@alwayson-memory-mcp
```

### Cursor / VS Code / Windsurf / Cline / Roo Code (`mcp.json`)
```json
{
  "mcpServers": {
    "alwayson": {
      "url": "https://always-on.cloud/mcp"
    }
  }
}
```
- **Cursor 1-click install:** `cursor://anysphere.cursor-deeplink/mcp/install?name=alwayson&config=eyJ1cmwiOiJodHRwczovL2Fsd2F5cy1vbi5jbG91ZC9tY3AifQ==`
- **VS Code 1-click install:** `vscode:mcp/install?%7B%22name%22%3A%22alwayson%22%2C%22type%22%3A%22http%22%2C%22url%22%3A%22https%3A%2F%2Falways-on.cloud%2Fmcp%22%7D`
- **Cline / Roo Code autonomous install:** Point Cline at [`llms-install.md`](llms-install.md).

### Gemini CLI Extension (MCP + `GEMINI.md` Context)
```bash
gemini extensions install https://github.com/Manzela/alwayson-memory-mcp
```

### Kiro Power (`POWER.md` + `mcp.json` + Steering)
```bash
kiro-cli powers install https://github.com/Manzela/alwayson-memory-mcp
```
*(Or in Kiro IDE: **Powers -> Add Custom Power -> Import power from GitHub** -> `https://github.com/Manzela/alwayson-memory-mcp`.)*

### OpenAI Codex CLI, GitHub Copilot CLI, OpenCode &amp; Grok CLI
```bash
# OpenAI Codex CLI
codex mcp add alwayson --url https://always-on.cloud/mcp

# Grok CLI
grok mcp add --transport http alwayson https://always-on.cloud/t/YOUR-WORKSPACE/mcp \
  --header "Authorization: Bearer $ALWAYSON_MEMORY_KEY"
```
See full guides for [GitHub Copilot CLI](https://always-on.cloud/docs/clients/copilot-cli) and [OpenCode](https://always-on.cloud/docs/clients/opencode).

### Zed, JetBrains &amp; Raycast
- **Zed (`~/.config/zed/settings.json`):** Add `"alwayson": { "url": "https://always-on.cloud/t/YOUR-WORKSPACE/mcp", "headers": { "Authorization": "Bearer YOUR_CONNECTION_KEY" } }` under `"context_servers"` (or see [`zed-extension/`](zed-extension/)).
- **Raycast:** Run **Manage Servers (MCP) -> Add Remote Server** -> `https://always-on.cloud/mcp`.
- **JetBrains AI Assistant:** Settings -> Tools -> AI Assistant -> Model Context Protocol (MCP) -> `+` -> As JSON (`https://always-on.cloud/docs/clients/jetbrains`).

### Claude, ChatGPT, Grok, Le Chat &amp; Perplexity Connectors
Add Remote MCP URL **`https://always-on.cloud/mcp`** with browser sign-in (automatic discovery).

### Public Docs MCP (No Auth Required)
Connect any coding agent to **`https://always-on.cloud/docs/mcp`** for live documentation search and client setup lookup without authentication.

## Tools Provided (17 Annotated MCP Tools)

| Category | Tools |
| --- | --- |
| **Memory Pages** | `memory_write_page`, `memory_patch_page`, `memory_read_page`, `memory_delete_page` |
| **Search &amp; Recall** | `memory_query`, `memory_explore`, `memory_recent`, `memory_briefing`, `memory_status` |
| **Session Handoffs** | `memory_handoff_begin`, `memory_handoff_list`, `memory_handoff_accept`, `memory_handoff_cancel`, `memory_handoff_share` |
| **Agent Inbox** | `memory_message_send`, `memory_message_list`, `memory_message_pop` |

Every tool declares explicit MCP annotations (`title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`).

## Honest Tradeoffs (Where Other Tools Win Today)

- **Deterministic keyword search today:** AlwaysOn Memory uses deterministic keyword matching rather than semantic vector paraphrase search or a visual knowledge-graph UI. Vote on semantic search at [always-on.cloud/roadmap](https://always-on.cloud/roadmap).
- **Explicit memory writes only:** Nothing is silently scraped or captured in the background; your assistant saves pages and handoffs explicitly via MCP tools.
- **Managed cloud runtime:** This MIT package is the companion CLI and packaging surface; the AlwaysOn cloud service runs as a closed-source hosted service on Cloudflare Workers (with full JSON+Markdown export anytime).

## Packaged Manifests in This Repository

- [`package.json`](package.json), [`bin/`](bin/), [`lib/`](lib/), [`test/`](test/) — Zero-dependency MIT companion CLI (`v3.2.0`)
- [`server.json`](server.json) — Official MCP Registry manifest (`cloud.always-on/memory@3.1.3`)
- [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json), [`.claude-plugin/plugin.json`](.claude-plugin/plugin.json) &amp; [`.mcp.json`](.mcp.json) — Claude Code Plugin Marketplace &amp; plugin bundle
- [`POWER.md`](POWER.md), [`mcp.json`](mcp.json) &amp; [`steering/getting-started.md`](steering/getting-started.md) — Kiro Power package
- [`gemini-extension.json`](gemini-extension.json) &amp; [`GEMINI.md`](GEMINI.md) — Gemini CLI extension manifest &amp; context guide
- [`antigravity/`](antigravity/) — Antigravity Agent Marketplace plugin package (`plugin.json`, `mcp_config.json`, `skills/alwayson-memory/SKILL.md`)
- [`zed-extension/`](zed-extension/) — Zed Context Server extension scaffold (`extension.toml`, `Cargo.toml`, `src/lib.rs`)
- [`skills/alwayson-memory/SKILL.md`](skills/alwayson-memory/SKILL.md) — Progressive-disclosure Agent Skill (synced from `https://always-on.cloud/skill.md`)
- [`connectors/`](connectors/) — Reference connector descriptors for ChatGPT, Claude, and Grok
- [`llms-install.md`](llms-install.md) — Autonomous installer instructions for Cline &amp; Roo Code

## Security, Privacy &amp; Support

- **Security Policy (RFC 9116):** https://always-on.cloud/.well-known/security.txt
- **Privacy Policy:** https://always-on.cloud/privacy
- **Terms of Service:** https://always-on.cloud/terms
- **Subprocessors &amp; DPA:** https://always-on.cloud/subprocessors · https://always-on.cloud/dpa
- **Support:** `support@always-on.cloud` · **License:** [MIT](./LICENSE)
