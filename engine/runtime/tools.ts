/**
 * Tool runtime — converts PocketAgents ToolRow records into Vercel AI SDK
 * server tools for use in the agent chat loop.
 *
 * Two tool types:
 *   - "http": Proxy gateway — fetch() with provider keys injection
 *   - "internal": Built-in handlers (search_memory, list_tools, etc.)
 *
 * Uses AI SDK's `jsonSchema()` to pass raw JSON Schema directly to tools,
 * avoiding the need for Zod translation of user-defined schemas.
 *
 * @module runtime/tools
 */

import {
	jsonSchema as createJsonSchema,
	tool as createTool,
	type Tool,
	type ToolExecutionOptions,
} from "ai";
import { CollectionService } from "../api/collections";
import { ToolService } from "../api/tools";
import type { ToolHttpConfig, ToolRow } from "../shared/types";
import { logger } from "../utils/logger";
import { resolveProviderKeyPlaceholders } from "../utils/provider-keys";
import { validateToolArgs } from "../utils/validation";
import { embed } from "./embeddings";

// ── Public API ──────────────────────────────────────────────

/**
 * Build Vercel AI SDK server tools from an agent's attached tool rows.
 * Returns a dictionary suitable for passing to `streamText({ tools: ... })`.
 *
 * @param agentId - The agent whose tools to build
 * @param collectionId - Optional knowledge collection ID to pre-bind to search_memory
 */
export async function buildAgentTools(
	agentId: string,
	collectionId?: string | null,
): Promise<Record<string, Tool>> {
	const rows = await ToolService.listForAgent(agentId);
	if (rows.length === 0) return {};

	const tools: Record<string, Tool> = {};
	for (const row of rows) {
		tools[row.name] = rowToVercelTool(row, collectionId ?? undefined);
	}

	logger.debug("Built agent tools", {
		agentId,
		toolCount: Object.keys(tools).length,
		names: rows.map((r) => r.name),
		collectionId: collectionId ?? null,
	});
	return tools;
}

/**
 * Convert a single ToolRow into a Vercel AI SDK tool.
 *
 * Strategy:
 * 1. Schema: Uses AI SDK's `jsonSchema()` to pass raw JSON Schema directly.
 *    This gives the LLM proper parameter info through the protocol AND
 *    validates arguments at runtime via our Ajv-based validateToolArgs.
 * 2. HITL: If `requires_approval` is true, we do NOT provide an `execute` function.
 *    This causes AI SDK to send the tool call to the client for approval.
 */
function rowToVercelTool(row: ToolRow, collectionId?: string) {
	const rawSchema = JSON.parse(row.parameters_json);

	// Use AI SDK's jsonSchema() with custom validation via Ajv
	const parameters = createJsonSchema(rawSchema, {
		validate: (value) => {
			if (
				typeof value !== "object" ||
				value === null ||
				Array.isArray(value) ||
				typeof rawSchema !== "object" ||
				rawSchema === null ||
				Array.isArray(rawSchema)
			) {
				return {
					success: false as const,
					error: new Error("Tool args and schema must be JSON objects"),
				};
			}
			const error = validateToolArgs(
				value as Record<string, unknown>,
				rawSchema as Record<string, unknown>,
			);
			if (error) {
				return { success: false as const, error: new Error(error) };
			}
			return { success: true as const, value };
		},
	});

	const baseDefinition = {
		description: row.description,
		parameters,
	};

	// If NO approval needed, provide server-side execution
	if (!row.requires_approval) {
		return createTool({
			...baseDefinition,
			execute: async (args: object, _options: ToolExecutionOptions) => {
				const toolArgs = args as Record<string, unknown>;
				if (row.type === "http") {
					return executeHttpTool(row, toolArgs);
				}
				return executeInternalTool(row, toolArgs, collectionId);
			},
		});
	}

	return createTool(baseDefinition);
}

// ── HTTP Tool Executor ──────────────────────────────────────

async function executeHttpTool(
	row: ToolRow,
	args: Record<string, unknown>,
): Promise<unknown> {
	// Re-validate just in case (though execute wrapper does it too)
	// We skip strict schema fix here as we did it in the wrapper usually
	// But let's keep robust handling.

	const config: ToolHttpConfig = JSON.parse(row.config_json);

	// Interpolate URL path parameters: {paramName} → value
	let url = config.url;
	for (const [key, value] of Object.entries(args)) {
		url = url.replaceAll(`{${key}}`, encodeURIComponent(String(value)));
	}

	// Build headers with provider keys injection
	const headers: Record<string, string> = {
		"Content-Type": "application/json",
	};
	if (config.headers) {
		for (const [key, value] of Object.entries(config.headers)) {
			headers[key] = await resolveProviderKeyPlaceholders(value);
		}
	}

	const method = config.method || "GET";
	const hasBody = method !== "GET" && method !== "DELETE";
	const body = hasBody ? JSON.stringify(args) : undefined;

	const timeoutMs = config.timeout_ms ?? 30_000;
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);

	try {
		logger.debug("HTTP tool executing", { tool: row.name, url, method });

		const res = await fetch(url, {
			method,
			headers,
			body,
			signal: controller.signal,
		});
		clearTimeout(timer);

		const contentType = res.headers.get("content-type") ?? "";
		let result: unknown;

		if (contentType.includes("json")) {
			try {
				result = await res.json();
			} catch {
				result = await res.text();
			}
		} else {
			result = await res.text();
		}

		// Try parsing string JSON
		if (typeof result === "string") {
			const trimmed = result.trim();
			if (
				(trimmed.startsWith("{") && trimmed.endsWith("}")) ||
				(trimmed.startsWith("[") && trimmed.endsWith("]"))
			) {
				try {
					result = JSON.parse(trimmed);
				} catch {
					// keep as string
				}
			}
		}

		if (!res.ok) {
			logger.warn("HTTP tool returned error", {
				tool: row.name,
				status: res.status,
			});
			return { error: `HTTP ${res.status} ${res.statusText}`, body: result };
		}

		logger.debug("HTTP tool success", { tool: row.name, status: res.status });

		return result;
	} catch (e) {
		clearTimeout(timer);
		const msg = e instanceof Error ? e.message : String(e);
		const isTimeout = msg.includes("abort");

		if (isTimeout) {
			return { error: `Timeout after ${timeoutMs}ms` };
		}
		return { error: msg };
	}
}

// ── Generic Tool Executor ───────────────────────────────────

/**
 * Executes a tool (HTTP or Internal) based on its row definition.
 * Should be used by the /api/tools/execute endpoint and other internal callers.
 */
export async function executeTool(
	row: ToolRow,
	args: Record<string, unknown>,
	collectionId?: string,
): Promise<unknown> {
	if (row.type === "http") {
		return executeHttpTool(row, args);
	}
	if (row.type === "internal") {
		return executeInternalTool(row, args, collectionId);
	}
	throw new Error(`Unknown tool type: ${row.type}`);
}

// ── Internal Tool Executor ──────────────────────────────────

async function executeInternalTool(
	row: ToolRow,
	args: Record<string, unknown>,
	collectionId?: string,
): Promise<unknown> {
	const config = JSON.parse(row.config_json) as { handler: string };

	switch (config.handler) {
		case "search_memory":
			return handleSearchMemory(args, collectionId);
		case "list_tools":
			return handleListTools();
		case "list_collections":
			return handleListCollections();
		default:
			return { error: `Unknown internal tool handler: ${config.handler}` };
	}
}

// ── Built-in Handlers ───────────────────────────────────────

async function handleSearchMemory(
	args: Record<string, unknown>,
	boundCollectionId?: string,
): Promise<unknown> {
	const collectionId = (args.collection_id as string) ?? boundCollectionId;
	const query = args.query as string;
	const k = typeof args.k === "number" ? args.k : 5;

	if (!collectionId || !query) {
		return {
			error: collectionId
				? "query is required"
				: "collection_id and query are required",
		};
	}

	const collection = await CollectionService.getById(collectionId);
	if (!collection) {
		return { error: `Collection not found: ${collectionId}` };
	}

	try {
		const embedResult = await embed(collection.embedding_model_id, [query]);
		const queryEmbedding = embedResult.embeddings[0];
		if (!queryEmbedding) {
			return { error: "Failed to generate query embedding" };
		}
		const results = await CollectionService.search(
			collectionId,
			queryEmbedding,
			k,
		);
		return { results };
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return { error: msg };
	}
}

async function handleListTools(): Promise<unknown> {
	const tools = await ToolService.list();
	return {
		tools: tools.map((t) => ({
			name: t.name,
			description: t.description,
			type: t.type,
		})),
	};
}

async function handleListCollections(): Promise<unknown> {
	const collections = await CollectionService.list();
	return {
		collections: collections.map((c) => ({
			id: c.id,
			name: c.name,
			description: c.description,
			item_count: c.item_count,
		})),
	};
}
