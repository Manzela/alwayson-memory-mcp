# Installing AlwaysOn Memory MCP (for AI Assistants, Cline & Roo Code)

AlwaysOn Memory is a hosted remote Streamable HTTP MCP server — **no local server process, Node package, Docker container, or Python runtime is required**.

## Option A: Remote OAuth 2.1 (Recommended — Zero Manual Secrets)

Add the following server entry to the user's MCP settings JSON (for Cline: `cline_mcp_settings.json`; for Roo Code / Cursor / VS Code: `mcp.json`):

```json
{
  "mcpServers": {
    "alwayson": {
      "type": "streamableHttp",
      "url": "https://always-on.cloud/mcp"
    }
  }
}
```

When the client connects, it automatically discovers OAuth 2.1 metadata at:
- `https://always-on.cloud/.well-known/oauth-protected-resource/mcp`
- `https://always-on.cloud/.well-known/oauth-authorization-server`

The browser opens so the user can sign in to their free AlwaysOn Memory workspace and approve access with PKCE S256 and rotating refresh tokens.

## Option B: Workspace Connection Key (Bearer Header)

If the client prefers static bearer headers instead of OAuth 2.1:
1. Ask the user to create a free workspace at `https://always-on.cloud/signup` and generate a connection key under **Connections**.
2. Ask the user for their workspace slug (`YOUR-WORKSPACE`) and connection key (`YOUR_CONNECTION_KEY`).
3. Configure the MCP settings entry:

```json
{
  "mcpServers": {
    "alwayson": {
      "type": "streamableHttp",
      "url": "https://always-on.cloud/t/YOUR-WORKSPACE/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_CONNECTION_KEY"
      }
    }
  }
}
```

## Verify Installation

Use `tools/list` to check which tools are available. With a workspace connection, call `memory_status` to verify access. Only call `memory_handoff_share` if the user asks for a link that anyone can open.

Full documentation: `https://always-on.cloud/docs` | Public Docs MCP (no auth): `https://always-on.cloud/docs/mcp` | Support: `support@always-on.cloud`.
