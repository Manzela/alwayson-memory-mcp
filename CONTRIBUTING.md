# Contribute to AlwaysOn Memory

For a setup problem, include the operating system, client, Node version and the step that failed. Share a minimal example with fake values. Check [SECURITY.md](SECURITY.md) before posting anything sensitive.

For CLI changes, use Node.js 22 or later. From the package directory run `npm test`, then try `node bin/alwayson-mcp.mjs demo` and `node bin/alwayson-mcp.mjs doctor --offline`. Some tests start a local HTTP server on the loopback interface. No paid account or production key is needed.

Keep the CLI free of runtime dependencies. If you change setup or verification, add a test for a successful connection and one for a failure. Include the commands you ran and the results in your pull request. For client guides, name the client version you checked and distinguish tests against a local fixture from a live connection.
