# AlwaysOn Memory — Zed Context Server Extension

## Immediate Setup in Zed (No Extension Required)

Zed supports remote Streamable HTTP MCP servers directly in `~/.config/zed/settings.json`:

```json
{
  "context_servers": {
    "alwayson": {
      "url": "https://always-on.cloud/t/YOUR-WORKSPACE/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_CONNECTION_KEY"
      }
    }
  }
}
```

Full client guide: https://always-on.cloud/docs/clients/zed

## Publishing to `zed-industries/extensions` (Human-in-the-Loop Policy)

Per [`zed-industries/extensions/AI_POLICY.md`](https://github.com/zed-industries/extensions/blob/main/AI_POLICY.md) and [`CONTRIBUTING.md`](https://github.com/zed-industries/extensions/blob/main/CONTRIBUTING.md), Zed requires a human maintainer to:
1. Mirror this folder into a standalone repository (e.g. `Manzela/zed-alwayson-memory` with `LICENSE`).
2. Install and test it locally in Zed via **Extensions -> Install Dev Extension** (`rustup target add wasm32-wasip1`).
3. Open the submodule PR to `zed-industries/extensions` (`extensions.toml` + `extensions/mcp-server-alwayson-memory`) with a human-written PR description.
