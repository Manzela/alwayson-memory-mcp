/**
 * Offline local Atlas API terminal demo showing `Claude Code -> Cursor` cross-tool recall
 * with zero signup and zero network calls.
 */
export async function runDemo(options = {}) {
  const transcript = {
    ok: true,
    offline: true,
    project: "atlas",
    workflow: "Claude Code -> Cursor",
    steps: [
      {
        tool: "Claude Code",
        action: "memory_write_page",
        page: "decisions/billing-launch-scope",
        scrubbed: "sk_live_example -> [REDACTED_SECRET]",
        latencyMs: 11,
        summary: "Saved billing launch decision and active checkout handoff to workspace atlas."
      },
      {
        tool: "Cursor",
        action: "memory_briefing + memory_query",
        query: "launch billing",
        latencyMs: 14,
        localRamMb: 0,
        recalled: "Ship monthly billing first, verify webhook net_amount > 0 before paid tier flip."
      }
    ],
    nextStep: "npx alwayson-mcp setup"
  };

  if (options.json) {
    console.log(JSON.stringify(transcript, null, 2));
    return { exitCode: 0, result: transcript };
  }

  const lines = [
    "AlwaysOn Memory — Offline 5-Second Cross-Tool Demo (Zero Signup, 0 Network Calls)",
    "",
    "1) [Claude Code] Finishing architecture session in project \"atlas\"...",
    "   -> memory_write_page(\"decisions/billing-launch-scope\")",
    "      Content: \"Ship monthly plans first; verify webhook net_amount > 0.\"",
    "      Secret guard: sk_live_demo9981 -> [REDACTED_SECRET] (saved in 11 ms)",
    "   -> memory_handoff_save(\"Next: wire Cursor billing settings UI\")",
    "",
    "2) [Switch IDE -> Cursor] New window, zero prompt re-explaining...",
    "   -> memory_briefing(project: \"atlas\")",
    "   -> memory_query(query: \"launch billing\")",
    "      Recalled in 14 ms (0 MB local RAM, 0 background LLM burn):",
    "      \"Ship monthly plans first; verify webhook net_amount > 0.\"",
    "      Open handoff: \"Next: wire Cursor billing settings UI\"",
    "",
    "Ready to connect your real tools?",
    "  Scan local tools:  npx alwayson-mcp setup",
    "  Diagnose configs:  npx alwayson-mcp doctor",
    "  Setup URL:         https://always-on.cloud/setup?from=cli"
  ];

  console.log(lines.join("\n"));
  return { exitCode: 0, result: transcript };
}
