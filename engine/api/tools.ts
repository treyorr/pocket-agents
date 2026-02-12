/**
 * Tools service layer — CRUD for tool registry + agent-tool bindings.
 * Route handlers in engine/server/routes.ts wire HTTP to these methods.
 *
 * Tools are either "http" (external webhook) or "internal" (built-in).
 * HTTP tools act as an API Gateway: provider keys injected into headers before
 * forwarding requests, so the LLM never sees credentials.
 *
 * @module api/tools
 */

import { randomUUID } from "node:crypto";
import { db } from "../db";
import type {
	CreateToolInput,
	ToolHttpConfig,
	ToolRow,
	ToolTestInput,
	ToolTestResult,
	UpdateToolInput,
} from "../shared/types";
import { resolveProviderKeyPlaceholders } from "../utils/provider-keys";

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

	async getByName(name: string): Promise<ToolRow | null> {
		const result = await db.execute({
			sql: "SELECT * FROM tools WHERE name = ?",
			args: [name],
		});
		return (result.rows[0] as unknown as ToolRow) ?? null;
	},

	/**
	 * Bootstrap all internal tools at server startup.
	 * Called once after DB init — ensures built-in tools exist
	 * the same way tables are created on first run.
	 */
	async bootstrapInternalTools(): Promise<void> {
		await this.ensureSearchMemoryTool();
	},

	/**
	 * Ensure the built-in `search_memory` internal tool exists.
	 * Idempotent — returns the existing row if already created.
	 */
	async ensureSearchMemoryTool(): Promise<ToolRow> {
		const existing = await this.getByName("search_memory");
		if (existing) return existing;

		return this.create({
			name: "search_memory",
			description:
				"Search your knowledge base for relevant information. Use this when the user asks questions that might be answered by your connected documents.",
			parameters: {
				type: "object",
				properties: {
					query: {
						type: "string",
						description: "The search query to find relevant knowledge",
					},
					k: {
						type: "number",
						description: "Number of results to return (default: 5)",
					},
				},
				required: ["query"],
			},
			type: "internal",
			config: { handler: "search_memory" },
			requires_approval: false,
		});
	},

	async deleteById(id: string): Promise<{ deleted: boolean; error?: string }> {
		// Block deletion of internal (system) tools
		const tool = await this.getById(id);
		if (tool?.type === "internal") {
			return {
				deleted: false,
				error:
					"Internal tools are provided by the runtime and cannot be deleted.",
			};
		}

		const result = await db.execute({
			sql: "DELETE FROM tools WHERE id = ?",
			args: [id],
		});
		return { deleted: result.rowsAffected > 0 };
	},

	/**
	 * Update mutable fields on a tool. Internal tools can have their
	 * description, parameters, and requires_approval updated.
	 * HTTP tools can also update their config.
	 */
	async update(id: string, data: UpdateToolInput): Promise<ToolRow | null> {
		const existing = await this.getById(id);
		if (!existing) return null;

		// Block updates to internal tools
		if (existing.type === "internal") {
			throw new Error("Internal tools cannot be modified.");
		}

		const sets: string[] = [];
		const args: (string | number | null)[] = [];

		if (data.description !== undefined) {
			sets.push("description = ?");
			args.push(data.description);
		}
		if (data.parameters !== undefined) {
			sets.push("parameters_json = ?");
			args.push(JSON.stringify(data.parameters));
		}
		if (data.requires_approval !== undefined) {
			sets.push("requires_approval = ?");
			args.push(data.requires_approval ? 1 : 0);
		}
		// Only allow config update on HTTP tools
		if (data.config !== undefined && existing.type === "http") {
			sets.push("config_json = ?");
			args.push(JSON.stringify(data.config));
		}

		if (sets.length === 0) return existing;

		args.push(id);
		const result = await db.execute({
			sql: `UPDATE tools SET ${sets.join(", ")} WHERE id = ? RETURNING *`,
			args,
		});
		return (result.rows[0] as unknown as ToolRow) ?? null;
	},

	// ── Agent-Tool bindings ─────────────────────────────────

	async attachToAgent(agentId: string, toolId: string): Promise<void> {
		await db.execute({
			sql: `INSERT OR IGNORE INTO agent_tools (agent_id, tool_id) VALUES (?, ?)`,
			args: [agentId, toolId],
		});
	},

	/**
	 * Detach a tool from an agent. Guards against removing `search_memory`
	 * while the agent has a linked knowledge collection.
	 * Returns `{ blocked: true, reason: string }` if blocked.
	 */
	async detachFromAgent(
		agentId: string,
		toolId: string,
	): Promise<{ blocked: boolean; reason?: string }> {
		// Check if this is search_memory and agent has a knowledge collection
		const tool = await this.getById(toolId);
		if (tool?.name === "search_memory") {
			const { AgentService } = await import("./agents");
			const agent = await AgentService.getById(agentId);
			if (agent?.knowledge_collection_id) {
				return {
					blocked: true,
					reason:
						"Cannot remove search_memory while a Knowledge Collection is linked. Remove the collection first.",
				};
			}
		}

		await db.execute({
			sql: "DELETE FROM agent_tools WHERE agent_id = ? AND tool_id = ?",
			args: [agentId, toolId],
		});
		return { blocked: false };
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
	 * provider keys injection. Returns raw result + timing + headers for the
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

		// Build headers, injecting provider keys where ${provider_keys.name} is used
		const headers: Record<string, string> = {
			"Content-Type": "application/json",
		};
		if (config.headers) {
			for (const [key, value] of Object.entries(config.headers)) {
				headers[key] = await resolveProviderKeyPlaceholders(value);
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

			// Sanitize request headers (strip provider key values for display)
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
// resolveProviderKeyPlaceholders imported from ../utils/provider-keys

/** Strip likely-key header values for safe display in Network Inspector */
function sanitizeHeaders(
	headers: Record<string, string>,
): Record<string, string> {
	const sanitized: Record<string, string> = {};
	for (const [key, value] of Object.entries(headers)) {
		const lk = key.toLowerCase();
		if (
			lk === "authorization" ||
			lk.includes("key") ||
			lk.includes("token")
		) {
			sanitized[key] = `${value.slice(0, 8)}***`;
		} else {
			sanitized[key] = value;
		}
	}
	return sanitized;
}
