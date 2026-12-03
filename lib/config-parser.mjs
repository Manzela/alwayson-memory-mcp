import fs from "node:fs";
import path from "node:path";

const CONTAINER_KEYS = ["mcpServers", "servers", "mcp", "context_servers", "mcp_servers"];
const FORBIDDEN_PROTO_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const SECRET_TOKEN_RE = /\b(awm_[A-Za-z0-9_-]{8,}|sk_[a-z]+_[A-Za-z0-9]{8,}|ghp_[A-Za-z0-9]{12,}|Bearer\s+[A-Za-z0-9._-]{12,})\b/g;

/**
 * Redacts raw secret values before displaying or returning diagnostics.
 */
export function redactSecrets(input) {
  if (typeof input !== "string") return "";
  return input.replace(SECRET_TOKEN_RE, (match) => {
    if (match.toLowerCase().startsWith("bearer ")) {
      return "Bearer [REDACTED]";
    }
    return `${match.slice(0, 6)}...[REDACTED]`;
  });
}

/**
 * Checks whether raw text contains an unredacted AlwaysOn key (`awm_...`).
 */
export function containsRawAlwaysonKey(rawText) {
  return /\bawm_[A-Za-z0-9_-]{8,}\b/.test(rawText);
}

function stripTomlComment(line) {
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && inDouble) {
      escaped = true;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }
    if (ch === "#" && !inSingle && !inDouble) {
      return line.slice(0, i);
    }
  }
  if (inSingle || inDouble) {
    return { unclosedQuote: true, text: line };
  }
  return line;
}

function parseTomlValue(rawValue) {
  const val = rawValue.trim();
  if (!val) {
    throw new Error("empty value");
  }
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    return val.slice(1, -1);
  }
  if (val === "true") return true;
  if (val === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(val)) return Number(val);
  if (val.startsWith("[") && val.endsWith("]")) return val;
  if (val.startsWith("{") && val.endsWith("}")) {
    const out = Object.create(null);
    const inner = val.slice(1, -1).trim();
    if (!inner) return out;
    for (const part of inner.split(",")) {
      const eqIdx = part.indexOf("=");
      if (eqIdx === -1) throw new Error(`malformed inline table entry "${part.trim()}"`);
      const k = part.slice(0, eqIdx).trim().replace(/^["']|["']$/g, "");
      if (!k || FORBIDDEN_PROTO_KEYS.has(k)) {
        throw new Error(`forbidden inline table key "${k}"`);
      }
      const v = parseTomlValue(part.slice(eqIdx + 1));
      out[k] = v;
    }
    return out;
  }
  if (val.startsWith('"') || val.startsWith("'") || val.startsWith("[") || val.startsWith("{")) {
    throw new Error("unterminated string or collection");
  }
  return val;
}

/**
 * Minimal, strict TOML parser for Codex `~/.codex/config.toml` (`[mcp_servers.<name>]`).
 */
export function parseTomlMcpConfig(rawText) {
  const lines = rawText.split(/\r?\n/);
  const root = Object.create(null);
  let currentPath = [];
  let bracketDepth = 0;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const stripped = stripTomlComment(lines[idx]);
    if (typeof stripped === "object" && stripped.unclosedQuote) {
      return { data: null, error: `Line ${idx + 1}: unterminated string literal` };
    }
    const line = stripped.trim();
    if (!line) continue;

    if (bracketDepth > 0) {
      for (const ch of line) {
        if (ch === "[") bracketDepth += 1;
        else if (ch === "]") bracketDepth -= 1;
      }
      continue;
    }

    if (line.startsWith("[")) {
      if (!line.endsWith("]")) {
        return { data: null, error: `Line ${idx + 1}: malformed table header (missing closing "]")` };
      }
      const isArrayTable = line.startsWith("[[") && line.endsWith("]]");
      const header = (isArrayTable ? line.slice(2, -2) : line.slice(1, -1)).trim();
      if (!header) {
        return { data: null, error: `Line ${idx + 1}: empty table header` };
      }
      const segments = header.split(".").map((seg) => seg.trim().replace(/^["']|["']$/g, ""));
      for (const seg of segments) {
        if (!seg || FORBIDDEN_PROTO_KEYS.has(seg)) {
          return { data: null, error: `Line ${idx + 1}: forbidden table header key "${seg}"` };
        }
      }
      currentPath = segments;
      let cursor = root;
      for (const seg of currentPath) {
        if (!Object.prototype.hasOwnProperty.call(cursor, seg) || !cursor[seg] || typeof cursor[seg] !== "object") {
          cursor[seg] = Object.create(null);
        }
        cursor = cursor[seg];
      }
      continue;
    }

    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) {
      return { data: null, error: `Line ${idx + 1}: expected "key = value"` };
    }
    const keyPart = line.slice(0, eqIdx).trim().replace(/^["']|["']$/g, "");
    const valPart = line.slice(eqIdx + 1).trim();
    if (!keyPart) {
      return { data: null, error: `Line ${idx + 1}: empty key before "="` };
    }
    if (FORBIDDEN_PROTO_KEYS.has(keyPart)) {
      return { data: null, error: `Line ${idx + 1}: forbidden key "${keyPart}"` };
    }
    if (valPart.startsWith("[") && !valPart.endsWith("]")) {
      bracketDepth = 1;
      continue;
    }
    try {
      const parsed = parseTomlValue(valPart);
      let cursor = root;
      for (const seg of currentPath) {
        cursor = cursor[seg];
      }
      cursor[keyPart] = parsed;
    } catch (err) {
      return { data: null, error: `Line ${idx + 1}: ${err.message}` };
    }
  }

  if (bracketDepth > 0) {
    return { data: null, error: "Unterminated array in TOML config" };
  }

  return { data: root, error: null };
}

function normalizeServerEntry(name, rawEntry, rootKey) {
  if (!rawEntry || typeof rawEntry !== "object" || Array.isArray(rawEntry)) {
    return null;
  }
  const url = typeof rawEntry.url === "string" ? rawEntry.url.trim() : null;
  const serverUrl = typeof rawEntry.serverUrl === "string" ? rawEntry.serverUrl.trim() : null;
  const httpUrl = typeof rawEntry.httpUrl === "string" ? rawEntry.httpUrl.trim() : null;
  const resolvedUrl = url || serverUrl || httpUrl || null;
  const urlField = url ? "url" : serverUrl ? "serverUrl" : httpUrl ? "httpUrl" : null;

  const headers =
    rawEntry.headers && typeof rawEntry.headers === "object" && !Array.isArray(rawEntry.headers)
      ? rawEntry.headers
      : rawEntry.http_headers && typeof rawEntry.http_headers === "object"
        ? rawEntry.http_headers
        : null;

  let authHeaderValue = null;
  if (headers) {
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === "authorization" && typeof v === "string") {
        authHeaderValue = v.trim();
        break;
      }
    }
  }

  const bearerTokenEnvVar =
    typeof rawEntry.bearer_token_env_var === "string" ? rawEntry.bearer_token_env_var.trim() : null;
  const hasEnvPlaceholder = Boolean(authHeaderValue && /\$\{env:[^}]+\}|\$[A-Z0-9_]+/.test(authHeaderValue));

  let bearerToken = null;
  if (authHeaderValue && !hasEnvPlaceholder) {
    const match = authHeaderValue.match(/^Bearer\s+(.+)$/i);
    bearerToken = match ? match[1].trim() : authHeaderValue;
  }

  return {
    name,
    rootKey,
    type: typeof rawEntry.type === "string" ? rawEntry.type : null,
    command: typeof rawEntry.command === "string" ? rawEntry.command : null,
    url: resolvedUrl,
    urlField,
    hasAuthHeader: Boolean(authHeaderValue || bearerTokenEnvVar),
    hasEnvPlaceholder,
    bearerTokenEnvVar,
    bearerToken,
    disabled: Boolean(rawEntry.disabled)
  };
}

/**
 * Parses a local MCP JSON or TOML config file without exposing raw secrets in diagnostics.
 */
export function parseMcpConfigFile(filePath) {
  let rawText = "";
  try {
    rawText = fs.readFileSync(filePath, "utf8");
  } catch (err) {
    return {
      path: filePath,
      exists: false,
      format: path.extname(filePath).toLowerCase() === ".toml" ? "toml" : "json",
      rootKey: null,
      servers: [],
      containsRawKey: false,
      error: `Cannot read file: ${err.message}`
    };
  }

  const ext = path.extname(filePath).toLowerCase();
  const format = ext === ".toml" ? "toml" : "json";
  const trimmed = rawText.trim();
  const containsRawKey = containsRawAlwaysonKey(rawText);

  if (!trimmed) {
    return {
      path: filePath,
      exists: true,
      format,
      rootKey: null,
      servers: [],
      containsRawKey: false,
      error: null
    };
  }

  let parsed = null;
  if (format === "toml") {
    const res = parseTomlMcpConfig(rawText);
    if (res.error) {
      return {
        path: filePath,
        exists: true,
        format,
        rootKey: null,
        servers: [],
        containsRawKey,
        error: `Malformed TOML: ${res.error}`
      };
    }
    parsed = res.data;
  } else {
    try {
      parsed = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return {
          path: filePath,
          exists: true,
          format,
          rootKey: null,
          servers: [],
          containsRawKey,
          error: "Malformed JSON: top-level value must be a JSON object"
        };
      }
    } catch (err) {
      return {
        path: filePath,
        exists: true,
        format,
        rootKey: null,
        servers: [],
        containsRawKey,
        error: `Malformed JSON: ${err.message}`
      };
    }
  }

  const servers = [];
  let detectedRootKey = null;
  for (const containerKey of CONTAINER_KEYS) {
    const group = parsed[containerKey];
    if (group && typeof group === "object" && !Array.isArray(group)) {
      detectedRootKey = detectedRootKey || containerKey;
      for (const [serverName, entry] of Object.entries(group)) {
        const normalized = normalizeServerEntry(serverName, entry, containerKey);
        if (normalized) servers.push(normalized);
      }
    }
  }

  return {
    path: filePath,
    exists: true,
    format,
    rootKey: detectedRootKey,
    servers,
    containsRawKey,
    error: null
  };
}

/**
 * Strips raw token material from a parsed server entry before JSON output.
 */
export function sanitizeServerForOutput(server) {
  return {
    name: server.name,
    rootKey: server.rootKey,
    type: server.type,
    command: server.command,
    url: server.url,
    urlField: server.urlField,
    hasAuthHeader: server.hasAuthHeader,
    hasEnvPlaceholder: server.hasEnvPlaceholder,
    bearerTokenEnvVar: server.bearerTokenEnvVar,
    disabled: server.disabled
  };
}
