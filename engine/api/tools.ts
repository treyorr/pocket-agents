/**
 * Tools service layer — CRUD for tool registry + agent-tool bindings.
 * Route handlers in engine/server/routes.ts wire HTTP to these methods.
 *
 * Tools are either "http" (external webhook) or "internal" (built-in).
 * HTTP tools act as an API Gateway: secrets injected into headers before
 * forwarding requests, so the LLM never sees credentials.
 *
 * @module api/tools
 */

import { randomUUID } from "node:crypto";
import { db } from "../db";
import { SecretService } from "./secrets";
import type {
  CreateToolInput,
  ToolRow,
  ToolTestInput,
  ToolTestResult,
  ToolHttpConfig,
} from "../shared/types";

// ── Service ─────────────────────────────────────────────────

export const ToolService = {
  async create(data: CreateToolInput): Promise<ToolRow> {
    const id = `tool_${randomUUID()}`;
    const now = Date.now();

    const result = await db.execute({
      sql: `INSERT INTO tools (id, name, description, parameters_json, type, config_json, requires_approval, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING *`,
      args: [
        id,
        data.name,
        data.description,
        JSON.stringify(data.parameters),
        data.type,
        JSON.stringify(data.config),
        data.requires_approval ? 1 : 0,
        now,
      ],
    });
    return result.rows[0] as unknown as ToolRow;
  },

  async list(): Promise<ToolRow[]> {
    const result = await db.execute(
      "SELECT * FROM tools ORDER BY created_at DESC",
    );
    return result.rows as unknown as ToolRow[];
  },

  async getById(id: string): Promise<ToolRow | null> {
    const result = await db.execute({
      sql: "SELECT * FROM tools WHERE id = ?",
      args: [id],
    });
    return (result.rows[0] as unknown as ToolRow) ?? null;
  },

  async deleteById(id: string): Promise<boolean> {
    const result = await db.execute({
      sql: "DELETE FROM tools WHERE id = ?",
      args: [id],
    });
    return result.rowsAffected > 0;
  },

  // ── Agent-Tool bindings ─────────────────────────────────

  async attachToAgent(agentId: string, toolId: string): Promise<void> {
    await db.execute({
      sql: `INSERT OR IGNORE INTO agent_tools (agent_id, tool_id) VALUES (?, ?)`,
      args: [agentId, toolId],
    });
  },

  async detachFromAgent(agentId: string, toolId: string): Promise<void> {
    await db.execute({
      sql: "DELETE FROM agent_tools WHERE agent_id = ? AND tool_id = ?",
      args: [agentId, toolId],
    });
  },

  async listForAgent(agentId: string): Promise<ToolRow[]> {
    const result = await db.execute({
      sql: `SELECT t.* FROM tools t
      INNER JOIN agent_tools at ON at.tool_id = t.id
      WHERE at.agent_id = ?
      ORDER BY t.name ASC`,
      args: [agentId],
    });
    return result.rows as unknown as ToolRow[];
  },

  // ── Tool Testing (Playground) ───────────────────────────

  /**
   * Execute a tool in isolation. For HTTP tools, performs the fetch with
   * secrets injection. Returns raw result + timing + headers for the
   * Network Inspector UI.
   */
  async test(tool: ToolRow, input: ToolTestInput): Promise<ToolTestResult> {
    if (tool.type !== "http") {
      return {
        result: null,
        duration_ms: 0,
        error: `Testing is only supported for "http" tools. Got type="${tool.type}".`,
      };
    }

    const config: ToolHttpConfig = JSON.parse(tool.config_json);
    const params = input.parameters;

    // Interpolate URL path parameters: {paramName} → value
    let url = config.url;
    for (const [key, value] of Object.entries(params)) {
      url = url.replaceAll(`{${key}}`, encodeURIComponent(String(value)));
    }

    // Build headers, injecting secrets where ${secrets.name} is used
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (config.headers) {
      for (const [key, value] of Object.entries(config.headers)) {
        headers[key] = await resolveSecretPlaceholders(value);
      }
    }

    // Determine body for non-GET methods
    const method = config.method || "GET";
    const hasBody = method !== "GET" && method !== "DELETE";
    const body = hasBody ? JSON.stringify(params) : undefined;

    const timeoutMs = config.timeout_ms ?? 30_000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const start = performance.now();

    try {
      const res = await fetch(url, {
        method,
        headers,
        body,
        signal: controller.signal,
      });

      const duration_ms = Math.round(performance.now() - start);
      clearTimeout(timer);

      // Parse response — try JSON, fall back to text
      let result: unknown;
      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("json")) {
        result = await res.json();
      } else {
        result = await res.text();
      }

      // Collect response headers
      const responseHeaders: Record<string, string> = {};
      res.headers.forEach((v, k) => {
        responseHeaders[k] = v;
      });

      // Sanitize request headers (strip secret values for display)
      const requestHeaders = sanitizeHeaders(headers);

      if (!res.ok) {
        return {
          result,
          duration_ms,
          error: `HTTP ${res.status} ${res.statusText}`,
          request_headers: requestHeaders,
          response_headers: responseHeaders,
        };
      }

      return {
        result,
        duration_ms,
        request_headers: requestHeaders,
        response_headers: responseHeaders,
      };
    } catch (e) {
      clearTimeout(timer);
      const duration_ms = Math.round(performance.now() - start);
      const msg = e instanceof Error ? e.message : String(e);
      return {
        result: null,
        duration_ms,
        error: msg.includes("abort") ? `Timeout after ${timeoutMs}ms` : msg,
      };
    }
  },
};

// ── Helpers ───────────────────────────────────────────────────

/**
 * Replace ${secrets.secret_name} placeholders with decrypted secret values.
 * Looks up secrets by name (not id) for ergonomic tool configuration.
 */
async function resolveSecretPlaceholders(value: string): Promise<string> {
  const pattern = /\$\{secrets\.([^}]+)\}/g;
  const matches = [...value.matchAll(pattern)];
  if (matches.length === 0) return value;

  let resolved = value;
  for (const match of matches) {
    const secretName = match[1] as string;
    // Find secret by name
    const secrets = await db.execute({
      sql: "SELECT id FROM secrets WHERE name = ?",
      args: [secretName],
    });
    const row = secrets.rows[0] as unknown as { id: string } | undefined;
    if (!row) {
      throw new Error(`Secret not found: "${secretName}"`);
    }
    const decrypted = await SecretService.getDecryptedValue(row.id);
    if (decrypted === null) {
      throw new Error(`Failed to decrypt secret: "${secretName}"`);
    }
    resolved = resolved.replaceAll(match[0], decrypted);
  }
  return resolved;
}

/** Strip likely-secret header values for safe display in Network Inspector */
function sanitizeHeaders(headers: Record<string, string>): Record<string, string> {
  const sanitized: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    const lk = key.toLowerCase();
    if (lk === "authorization" || lk.includes("secret") || lk.includes("token")) {
      sanitized[key] = value.slice(0, 8) + "***";
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}
