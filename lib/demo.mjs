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
        summary: "Saved the billing decision for project atlas."
      },
      {
        tool: "Cursor",
        action: "memory_briefing + memory_query",
        query: "launch billing",
        recalled: "Start with monthly billing. Add annual plans after the pilot."
      }
    ],
    nextStep: "npx alwayson-memory-mcp setup"
  };

  if (options.json) {
    console.log(JSON.stringify(transcript, null, 2));
    return { exitCode: 0, result: transcript };
  }

  const lines = [
    "AlwaysOn Memory · Offline example",
    "This walkthrough uses sample data. It makes no network calls.",
    "",
    "1. In Claude Code, save a decision for Atlas.",
    "   memory_write_page → Start with monthly billing. Add annual plans after the pilot.",
    "   Example of a masked key → [REDACTED_SECRET]",
    "   memory_handoff_begin → The checkout test still fails. Check the renewal date.",
    "",
    "2. In Cursor, ask where you left off.",
    "   memory_briefing → Check the renewal date in the checkout test.",
    "   memory_query → " + transcript.steps[1].recalled,
    "",
    "Connect your tools with npx alwayson-memory-mcp setup",
    "Check your connection with npx alwayson-memory-mcp doctor",
    "https://always-on.cloud/setup?from=cli"
  ];

  console.log(lines.join("\n"));
  return { exitCode: 0, result: transcript };
}
