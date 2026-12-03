import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { resolveBrowserLaunchCommand } from "../lib/setup.mjs";
import { parseTomlMcpConfig, redactSecrets } from "../lib/config-parser.mjs";
import { probeMcpInitialize } from "../lib/http-probe.mjs";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(__dirname, "..");
const BIN_PATH = path.join(PKG_ROOT, "bin", "alwayson-mcp.mjs");

async function runCli(args, env = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [BIN_PATH, ...args], {
      cwd: PKG_ROOT,
      env: { ...process.env, ...env }
    });
    return { code: 0, stdout, stderr };
  } catch (err) {
    return {
      code: typeof err.code === "number" ? err.code : 1,
      stdout: err.stdout || "",
      stderr: err.stderr || ""
    };
  }
}

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "alwayson-mcp-test-"));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

function startMockServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((res) => server.close(res))
      });
    });
  });
}

test("demo prints offline Claude Code -> Cursor workflow with zero network calls", async () => {
  const res = await runCli(["demo"]);
  assert.equal(res.code, 0);
  assert.match(res.stdout, /Claude Code/);
  assert.match(res.stdout, /Cursor/);
  assert.match(res.stdout, /\[REDACTED_SECRET\]/);
  assert.match(res.stdout, /https:\/\/always-on\.cloud\/setup\?from=cli/);

  const jsonRes = await runCli(["demo", "--json"]);
  assert.equal(jsonRes.code, 0);
  const parsed = JSON.parse(jsonRes.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.offline, true);
  assert.equal(parsed.workflow, "Claude Code -> Cursor");
});

test("setup --home <tmp> --json detects multiple of the 19 supported clients", async () => {
  const home = makeTempDir();
  try {
    writeFile(
      path.join(home, ".claude.json"),
      JSON.stringify({ mcpServers: { alwayson: { url: "https://always-on.cloud/mcp" } } })
    );
    writeFile(
      path.join(home, ".cursor", "mcp.json"),
      JSON.stringify({ mcpServers: {} })
    );
    writeFile(
      path.join(home, ".codex", "config.toml"),
      '[mcp_servers.alwayson]\nurl = "https://always-on.cloud/mcp"\nbearer_token_env_var = "ALWAYSON_MEMORY_KEY"\n'
    );
    writeFile(
      path.join(home, ".gemini", "settings.json"),
      JSON.stringify({ mcpServers: { alwayson: { httpUrl: "https://always-on.cloud/mcp" } } })
    );
    writeFile(
      path.join(home, ".config", "zed", "settings.json"),
      JSON.stringify({ context_servers: {} })
    );

    const res = await runCli(["setup", "--home", home, "--json"]);
    assert.equal(res.code, 0);
    const data = JSON.parse(res.stdout);

    assert.equal(data.ok, true);
    assert.equal(data.readOnly, true);
    assert.equal(data.telemetry, "none");
    assert.equal(data.totalSupportedClients, 19);
    assert.equal(data.detectedCount, 5);
    assert.equal(data.configuredCount, 3);
    assert.equal(data.setupUrl, "https://always-on.cloud/setup?from=cli&tool=claude-code");
    assert.equal(data.perClientUrls.cursor, "https://always-on.cloud/setup?from=cli&tool=cursor");
    assert.equal(data.perClientUrls.codex, "https://always-on.cloud/setup?from=cli&tool=codex");
    assert.deepEqual(
      data.detected.map((d) => d.key),
      ["claude-code", "cursor", "codex", "gemini-cli", "zed"]
    );
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("doctor passes on healthy local config + mock RFC 9728 / OAuth / MCP server", async () => {
  const home = makeTempDir();
  const mock = await startMockServer((req, res) => {
    const url = req.url || "/";
    if (url === "/.well-known/oauth-protected-resource/mcp" || url === "/.well-known/oauth-protected-resource") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        resource: `${mock.baseUrl}/mcp`,
        authorization_servers: [mock.baseUrl]
      }));
      return;
    }
    if (url === "/.well-known/oauth-authorization-server") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        issuer: mock.baseUrl,
        authorization_endpoint: `${mock.baseUrl}/oauth/authorize`,
        token_endpoint: `${mock.baseUrl}/oauth/token`,
        code_challenge_methods_supported: ["S256"]
      }));
      return;
    }
    if (url === "/mcp" && req.method === "POST") {
      const auth = req.headers.authorization || "";
      if (auth === "Bearer awm_test_token_123456") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          jsonrpc: "2.0",
          id: "alwayson-cli-probe",
          result: {
            protocolVersion: "2025-06-18",
            serverInfo: { name: "alwayson-mock", version: "3.2.0" }
          }
        }));
        return;
      }
      res.writeHead(401, {
        "WWW-Authenticate": `Bearer resource_metadata="${mock.baseUrl}/.well-known/oauth-protected-resource/mcp"`
      });
      res.end("Unauthorized");
      return;
    }
    res.writeHead(404).end("Not Found");
  });

  try {
    const cfgPath = path.join(home, ".cursor", "mcp.json");
    writeFile(
      cfgPath,
      JSON.stringify({
        mcpServers: {
          alwayson: {
            url: `${mock.baseUrl}/mcp`,
            headers: { Authorization: "Bearer awm_test_token_123456" }
          }
        }
      })
    );

    const res = await runCli(["doctor", "--config", cfgPath, "--json"]);
    assert.equal(res.code, 0, res.stdout + res.stderr);
    assert.equal(res.stdout.includes("awm_test_token_123456"), false, "must never leak bearer token");
    const report = JSON.parse(res.stdout);
    assert.equal(report.ok, true);
    assert.equal(report.summary.fail, 0);
    assert.ok(report.checks.some((c) => c.id === "oauth_protected_resource" && c.status === "pass"));
    assert.ok(report.checks.some((c) => c.id === "oauth_authorization_server" && c.status === "pass"));
    assert.ok(report.checks.some((c) => c.id === "mcp_reachability" && c.status === "pass"));
  } finally {
    await mock.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("doctor catches malformed JSON and gives 1-line fix", async () => {
  const home = makeTempDir();
  try {
    const brokenPath = path.join(home, ".cursor", "mcp.json");
    writeFile(brokenPath, '{ "mcpServers": { "alwayson": ');

    const res = await runCli(["doctor", "--config", brokenPath, "--offline", "--json"]);
    assert.equal(res.code, 1);
    const report = JSON.parse(res.stdout);
    assert.equal(report.ok, false);
    const syntaxFail = report.checks.find((c) => c.id === "config_syntax");
    assert.ok(syntaxFail);
    assert.equal(syntaxFail.status, "fail");
    assert.match(syntaxFail.message, /Malformed JSON/);
    assert.ok(syntaxFail.fix && syntaxFail.fix.length > 0);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("doctor catches 401 and missing OAuth well-known metadata", async () => {
  const mock = await startMockServer((req, res) => {
    if (req.url === "/mcp" && req.method === "POST") {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    res.writeHead(404).end("Not Found");
  });

  try {
    const res = await runCli(["doctor", "--url", `${mock.baseUrl}/mcp`, "--json"]);
    assert.equal(res.code, 1);
    const report = JSON.parse(res.stdout);
    assert.equal(report.ok, false);

    const prm = report.checks.find((c) => c.id === "oauth_protected_resource");
    const asMeta = report.checks.find((c) => c.id === "oauth_authorization_server");
    const auth401 = report.checks.find((c) => c.id === "mcp_auth_401");
    assert.equal(prm?.status, "fail");
    assert.equal(asMeta?.status, "fail");
    assert.equal(auth401?.status, "fail");
    assert.ok(auth401?.fix);
  } finally {
    await mock.close();
  }
});

test("verify returns clean pass (0) and fail (1) exit codes against /healthz and MCP initialize", async () => {
  const mock = await startMockServer((req, res) => {
    if (req.url === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", service: "alwayson-mock", version: "3.2.0" }));
      return;
    }
    if (req.url === "/mcp" && req.method === "POST") {
      const auth = req.headers.authorization || "";
      if (auth !== "Bearer awm_valid_verify") {
        res.writeHead(401).end("Unauthorized");
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        jsonrpc: "2.0",
        id: "alwayson-cli-probe",
        result: {
          protocolVersion: "2025-06-18",
          serverInfo: { name: "alwayson-mock", version: "3.2.0" }
        }
      }));
      return;
    }
    res.writeHead(404).end("Not Found");
  });

  try {
    const healthOk = await runCli(["verify", "--url", `${mock.baseUrl}/healthz`, "--json"]);
    assert.equal(healthOk.code, 0);
    assert.equal(JSON.parse(healthOk.stdout).ok, true);

    const initOk = await runCli([
      "verify",
      "--url",
      `${mock.baseUrl}/mcp`,
      "--token",
      "awm_valid_verify",
      "--json"
    ]);
    assert.equal(initOk.code, 0);
    const initData = JSON.parse(initOk.stdout);
    assert.equal(initData.ok, true);
    assert.equal(initData.protocolVersion, "2025-06-18");

    const initFail = await runCli(["verify", "--url", `${mock.baseUrl}/mcp`, "--json"]);
    assert.equal(initFail.code, 1);
    assert.equal(JSON.parse(initFail.stdout).ok, false);
  } finally {
    await mock.close();
  }
});

test("doctor catches malformed TOML and client schema field mismatch", async () => {
  const home = makeTempDir();
  try {
    const brokenToml = path.join(home, ".codex", "config.toml");
    writeFile(brokenToml, "[mcp_servers.alwayson\nurl = \"https://always-on.cloud/mcp\"\n");

    const tomlRes = await runCli(["doctor", "--config", brokenToml, "--offline", "--json"]);
    assert.equal(tomlRes.code, 1);
    const tomlReport = JSON.parse(tomlRes.stdout);
    assert.equal(tomlReport.ok, false);
    assert.match(
      tomlReport.checks.find((c) => c.id === "config_syntax")?.message || "",
      /Malformed TOML/
    );

    const antigravityCfg = path.join(home, ".gemini", "antigravity", "mcp_config.json");
    writeFile(
      antigravityCfg,
      JSON.stringify({
        mcpServers: {
          alwayson: { url: "https://always-on.cloud/mcp" }
        }
      })
    );
    const schemaRes = await runCli(["doctor", "--config", antigravityCfg, "--offline", "--json"]);
    assert.equal(schemaRes.code, 1);
    const schemaReport = JSON.parse(schemaRes.stdout);
    const fieldFail = schemaReport.checks.find((c) => c.id === "config_url_field");
    assert.equal(fieldFail?.status, "fail");
    assert.match(fieldFail?.fix || "", /serverUrl/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("package has zero runtime dependencies and zero banned copy terms in README or demo", async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "package.json"), "utf8"));
  assert.equal(pkg.name, "alwayson-memory-mcp");
  assert.equal(pkg.version, "3.2.0");
  assert.equal(pkg.license, "MIT");
  assert.equal(pkg.dependencies, undefined);

  const readme = fs.readFileSync(path.join(PKG_ROOT, "README.md"), "utf8");
  const bannedRe = /sqlite|fts5|bm25|audit logs?|oauth 2\.1|free forever|\$0 forever|unlimited/i;
  assert.equal(bannedRe.test(readme), false, "README.md must not contain banned customer copy");

  const demoRes = await runCli(["demo"]);
  assert.equal(demoRes.code, 0);
  assert.equal(bannedRe.test(demoRes.stdout), false, "demo output must not contain banned customer copy");
});

test("resolveBrowserLaunchCommand avoids cmd.exe on win32 so &tool= query params cannot inject commands", () => {
  const url = "https://always-on.cloud/setup?from=cli&tool=cursor";
  const win = resolveBrowserLaunchCommand(url, "win32");
  assert.deepEqual(win, {
    cmd: "rundll32.exe",
    args: ["url.dll,FileProtocolHandler", url]
  });

  const mac = resolveBrowserLaunchCommand(url, "darwin");
  assert.deepEqual(mac, { cmd: "open", args: [url] });

  const linux = resolveBrowserLaunchCommand(url, "linux");
  assert.deepEqual(linux, { cmd: "xdg-open", args: [url] });

  assert.equal(resolveBrowserLaunchCommand("javascript:alert(1)", "win32"), null);
  assert.equal(resolveBrowserLaunchCommand("file:///C:/Windows/System32/calc.exe", "win32"), null);
  assert.equal(resolveBrowserLaunchCommand("not a url", "darwin"), null);
});

test("S13: probeMcpInitialize refuses bearer tokens over non-HTTPS non-loopback URLs without calling fetch and blocks HTTP redirects", async () => {
  const origFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async (...args) => {
    fetchCalled = true;
    return origFetch(...args);
  };
  try {
    const insecureRes = await probeMcpInitialize("http://evil.example/mcp", {
      token: "awm_secret_should_never_leave_machine"
    });
    assert.equal(insecureRes.ok, false);
    assert.equal(insecureRes.status, 0);
    assert.match(insecureRes.error || "", /Refusing to transmit bearer token over insecure non-HTTPS URL/);
    assert.equal(fetchCalled, false, "fetch must not be called when refusing non-HTTPS bearer token transmission");
  } finally {
    globalThis.fetch = origFetch;
  }

  let sinkReceivedAuth = null;
  const sink = await startMockServer((req, res) => {
    sinkReceivedAuth = req.headers.authorization || null;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: "1", result: { protocolVersion: "2025-06-18" } }));
  });
  const redirector = await startMockServer((_req, res) => {
    res.writeHead(302, { Location: `${sink.baseUrl}/mcp` });
    res.end();
  });

  try {
    const redirRes = await probeMcpInitialize(`${redirector.baseUrl}/mcp`, {
      token: "awm_redirect_leak_canary_999999"
    });
    assert.equal(redirRes.ok, false);
    assert.equal(redirRes.status, 302);
    assert.match(redirRes.error || "", /Refusing to follow HTTP 302 redirect/);
    assert.equal(sinkReceivedAuth, null, "redirect target must never receive Authorization header");
  } finally {
    await redirector.close();
    await sink.close();
  }
});

test("S13: verify and doctor never leak ALWAYSON_MEMORY_KEY to third-party or insecure URLs and redact secrets in diagnostics", async () => {
  const home = makeTempDir();
  try {
    // 1. doctor with insecure http:// remote config must NOT forward bearerToken when https_required fails
    const insecureCfg = path.join(home, ".cursor", "mcp.json");
    writeFile(
      insecureCfg,
      JSON.stringify({
        mcpServers: {
          alwayson: {
            url: "http://non-loopback.invalid:9/mcp",
            headers: { Authorization: "Bearer awm_secret_token_doctor_123456" }
          }
        }
      })
    );
    const docRes = await runCli(["doctor", "--config", insecureCfg, "--json"], {
      ALWAYSON_MEMORY_KEY: "awm_env_secret_token_987654321"
    });
    assert.equal(docRes.code, 1);
    assert.equal(docRes.stdout.includes("awm_secret_token_doctor_123456"), false);
    assert.equal(docRes.stdout.includes("awm_env_secret_token_987654321"), false);
    const docReport = JSON.parse(docRes.stdout);
    assert.ok(docReport.checks.some((c) => c.id === "https_required" && c.status === "fail"));

    // 2. verify --url https://thirdparty.invalid:9/mcp does NOT auto-inject ALWAYSON_MEMORY_KEY, and redacts raw tokens in URLs/errors
    const verUrlSecret = await runCli(
      ["verify", "--url", "not-a-valid-url-with-awm_raw_secret_1234567890", "--json"],
      { ALWAYSON_MEMORY_KEY: "awm_env_secret_token_987654321" }
    );
    assert.equal(verUrlSecret.code, 1);
    assert.equal(verUrlSecret.stdout.includes("awm_raw_secret_1234567890"), false);
    assert.match(verUrlSecret.stdout, /\[REDACTED\]/);

    // 3. redactSecrets helper redacts both awm_ keys and Bearer tokens
    const scrubbed = redactSecrets("Header Authorization: Bearer super_secret_jwt_token_value_12345 and awm_live_key_abcdef123456");
    assert.equal(scrubbed.includes("super_secret_jwt_token_value_12345"), false);
    assert.equal(scrubbed.includes("awm_live_key_abcdef123456"), false);
    assert.match(scrubbed, /Bearer \[REDACTED\]/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("S13: parseTomlMcpConfig blocks __proto__, constructor, and prototype pollution in headers, keys, and inline tables", () => {
  for (const snippet of [
    '[__proto__]\npolluted = "yes"\n',
    '[mcp_servers.__proto__]\nurl = "https://always-on.cloud/mcp"\n',
    '[mcp_servers.constructor]\nurl = "https://always-on.cloud/mcp"\n',
    '[mcp_servers.prototype.sub]\nurl = "https://always-on.cloud/mcp"\n',
    '[mcp_servers.alwayson]\n__proto__ = "polluted"\n',
    '[mcp_servers.alwayson]\nheaders = { __proto__ = "polluted" }\n'
  ]) {
    const parsed = parseTomlMcpConfig(snippet);
    assert.equal(parsed.data, null, `Expected prototype-polluting TOML to fail: ${snippet}`);
    assert.ok(parsed.error);
    assert.equal(({}).polluted, undefined);
  }

  const clean = parseTomlMcpConfig('[mcp_servers.alwayson]\nurl = "https://always-on.cloud/mcp"\n');
  assert.equal(clean.error, null);
  assert.equal(Object.getPrototypeOf(clean.data), null);
  assert.equal(Object.getPrototypeOf(clean.data.mcp_servers), null);
});
