<p align="center">
  <img src="assets/icon-512.png" alt="AlwaysOn Memory" width="88" height="88" />
</p>

<h1 align="center">AlwaysOn Memory — Remote MCP Server &amp; Client Packaging</h1>

<p align="center">
  <strong>New AI session. Same project context.</strong><br />
  Persistent project memory, structured session handoffs, and project-scoped team knowledge over Streamable HTTP MCP (<code>https://always-on.cloud/mcp</code>).
</p>

<p align="center">
  <a href="https://always-on.cloud">Website</a> ·
  <a href="https://always-on.cloud/docs">Documentation</a> ·
  <a href="https://registry.modelcontextprotocol.io/v0.1/servers/cloud.always-on%2Fmemory/versions/latest">Official MCP Registry</a> ·
  <a href="https://always-on.cloud/skill.md">Agent Skill</a> ·
  <a href="https://always-on.cloud/pricing">Pricing</a>
</p>

---

![AlwaysOn Memory Hero](assets/screenshots/home-light.png)

## Why AlwaysOn Memory?

- **Hosted Streamable HTTP MCP across 19+ AI tools:** Connect Claude Code, Cursor, VS Code, GitHub Copilot CLI, Windsurf, Cline, Roo Code, Kiro, Zed, JetBrains, Gemini CLI, OpenAI Codex CLI, OpenCode, Grok CLI, Antigravity, Raycast, Claude, ChatGPT, Grok, Mistral Le Chat, Perplexity, and Docker MCP Toolkit directly to `https://always-on.cloud/mcp` using OAuth 2.1 (RFC 9728, Dynamic Client Registration with a strict OAuth 2.1 DCR redirect URI allowlist, PKCE S256, rotating refresh tokens) or per-workspace connection keys.
- **Physically isolated & encrypted per-workspace storage:** Every workspace runs in its own isolated SQLite database with FTS5 BM25 search, AES-256-GCM per-workspace envelope encryption for session handoffs and inbox messages, Scrubber v2 automatic pre-storage secret redaction, and OWASP ASI-06 prompt-smuggling sanitization.
- **Portable backup & non-destructive restore:** Export workspace data anytime with SHA-256 verified JSON and UTF-8 Markdown export (`?format=markdown`), plus a non-destructive append Restore UI.
- **Abuse-hardened auth & explicit memory control:** Email/password auth is protected by Invisible Cloudflare Turnstile, memories are saved only when you or your AI tool explicitly calls a memory tool, and every note is readable, editable, and deletable in the web UI.
- **Generous Free tier (no credit card required):** 150 memories, 10 MB isolated storage, 300 daily requests, 25 handoffs, 1 OAuth 2.1 browser-approved app, and 20 daily exports.

## Quick Install

### Claude Code (Direct MCP or Plugin Marketplace)
```bash
# Option A: Direct Streamable HTTP MCP (OAuth 2.1)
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

### OpenAI Codex CLI, GitHub Copilot CLI, OpenCode & Grok CLI
```bash
# OpenAI Codex CLI
codex mcp add alwayson --url https://always-on.cloud/mcp

# Grok CLI
grok mcp add --transport http alwayson https://always-on.cloud/t/YOUR-WORKSPACE/mcp \
  --header "Authorization: Bearer $ALWAYSON_MEMORY_KEY"
```
See full guides for [GitHub Copilot CLI](https://always-on.cloud/docs/clients/copilot-cli) and [OpenCode](https://always-on.cloud/docs/clients/opencode).

### Zed, JetBrains & Raycast
- **Zed (`~/.config/zed/settings.json`):** Add `"alwayson": { "url": "https://always-on.cloud/t/YOUR-WORKSPACE/mcp", "headers": { "Authorization": "Bearer YOUR_CONNECTION_KEY" } }` under `"context_servers"` (or see [`zed-extension/`](zed-extension/)).
- **Raycast:** Run **Manage Servers (MCP) -> Add Remote Server** -> `https://always-on.cloud/mcp` (OAuth 2.1 `raycast:` callback natively supported).
- **JetBrains AI Assistant:** Settings -> Tools -> AI Assistant -> Model Context Protocol (MCP) -> `+` -> As JSON (`https://always-on.cloud/docs/clients/jetbrains`).

### Claude, ChatGPT, Grok, Le Chat & Perplexity Connectors
Add Remote MCP URL **`https://always-on.cloud/mcp`** with **OAuth 2.1** (automatic discovery).

### Public Docs MCP (No Auth Required)
Connect any coding agent to **`https://always-on.cloud/docs/mcp`** for live documentation search and client setup lookup without authentication.

## Tools Provided (16 Annotated MCP Tools)

| Category | Tools |
| --- | --- |
| **Memory Pages** | `memory_write_page`, `memory_patch_page`, `memory_read_page`, `memory_delete_page` |
| **Search & Recall** | `memory_query`, `memory_explore`, `memory_recent`, `memory_briefing`, `memory_status` |
| **Session Handoffs** | `memory_handoff_begin`, `memory_handoff_list`, `memory_handoff_accept`, `memory_handoff_cancel` |
| **Agent Inbox** | `memory_message_send`, `memory_message_list`, `memory_message_pop` |

Every tool declares explicit MCP annotations (`title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`).

## Packaged Manifests in This Repository

- [`server.json`](server.json) — Official MCP Registry manifest (`cloud.always-on/memory@3.1.0`)
- [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json), [`.claude-plugin/plugin.json`](.claude-plugin/plugin.json) & [`.mcp.json`](.mcp.json) — Claude Code Plugin Marketplace & plugin bundle
- [`POWER.md`](POWER.md), [`mcp.json`](mcp.json) & [`steering/getting-started.md`](steering/getting-started.md) — Kiro Power package
- [`gemini-extension.json`](gemini-extension.json) & [`GEMINI.md`](GEMINI.md) — Gemini CLI extension manifest & context guide
- [`antigravity/`](antigravity/) — Antigravity Agent Marketplace plugin package (`plugin.json`, `mcp_config.json`, `skills/alwayson-memory/SKILL.md`)
- [`zed-extension/`](zed-extension/) — Zed Context Server extension scaffold (`extension.toml`, `Cargo.toml`, `src/lib.rs`)
- [`skills/alwayson-memory/SKILL.md`](skills/alwayson-memory/SKILL.md) — Progressive-disclosure Agent Skill (synced from `https://always-on.cloud/skill.md`)
- [`connectors/`](connectors/) — Reference connector descriptors for ChatGPT, Claude, and Grok
- [`llms-install.md`](llms-install.md) — Autonomous installer instructions for Cline & Roo Code

## Security, Privacy & Support

- **Security Policy (RFC 9116):** https://always-on.cloud/.well-known/security.txt
- **Privacy Policy:** https://always-on.cloud/privacy
- **Terms of Service:** https://always-on.cloud/terms
- **Subprocessors & DPA:** https://always-on.cloud/subprocessors · https://always-on.cloud/dpa
- **Support:** support@always-on.cloud · **Security:** security@always-on.cloud

## License

The packaging manifests, documentation, and Agent Skill in this repository are licensed under the [MIT License](LICENSE). The hosted AlwaysOn Memory Cloud service at `https://always-on.cloud` is governed by its [Terms of Service](https://always-on.cloud/terms).
