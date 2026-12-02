# Getting Started with AlwaysOn Memory in Kiro

## 1. Connect in Kiro (OAuth 2.1 — Recommended)

Installing this Power configures `https://always-on.cloud/mcp` in `mcp.json`. On first tool use, Kiro opens your browser to approve OAuth 2.1 access (`kiro:` redirect scheme is natively allowlisted) and selects your AlwaysOn workspace.

### Alternative: Workspace Connection Key (`~/.kiro/settings/mcp.json`)

If you prefer a workspace-pinned Bearer key instead of browser OAuth:

```json
{
  "mcpServers": {
    "alwayson": {
      "url": "https://always-on.cloud/t/YOUR-WORKSPACE/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_CONNECTION_KEY"
      },
      "disabled": false
    }
  }
}
```

## 2. Recommended Project Memory Conventions

Use a consistent `project` slug (e.g., repository name `acme-api`) and organize durable notes under clear prefixes:
- `decisions/` — Architectural decisions and tradeoffs (`pinned: true` for core rules)
- `conventions/` — Code style, testing gates, and deployment invariants
- `gotchas/` — Known edge cases and root-caused pitfalls
- `runbooks/` — Operational verification steps

For temporary sprint or debugging context, set `expires_at` (ISO-8601 UTC timestamp) so AlwaysOn purges expired notes automatically.

## 3. Core Workflow

1. **Start of session:** Call `memory_briefing({ "workspace": "default", "project": "<project>" })`.
2. **Before asking repeated questions:** Call `memory_query({ "project": "<project>", "query": "<keywords>" })`.
3. **When a durable decision is made:** Call `memory_write_page` or `memory_patch_page`.
4. **Before switching tools or ending unfinished work:** Call `memory_handoff_begin` with `summary` and ordered `next_steps`.
