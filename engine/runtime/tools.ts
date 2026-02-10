/**
 * Tool runtime — converts PocketAgent ToolRow records into TanStack AI
 * server tools for use in the agent chat loop.
 *
 * Two tool types:
 *   - "http": Proxy gateway — fetch() with secrets injection
 *   - "internal": Built-in handlers (search_memory, list_tools, etc.)
 *
 * Uses TanStack AI's `toolDefinition().server()` with JSON Schema
 * (tools store parameters_json as JSON Schema, not Zod).
 *
 * @module runtime/tools
 */

import type { JSONSchema } from "@tanstack/ai";
import { toolDefinition } from "@tanstack/ai";
import { CollectionService } from "../api/collections";
import { ToolService } from "../api/tools";
import type { ToolHttpConfig, ToolRow } from "../shared/types";
import { logger } from "../utils/logger";
import { resolveSecretPlaceholders } from "../utils/secrets";
import { validateToolArgs } from "../utils/validation";
import { embed } from "./embeddings";

// ── Tool Call Tracker ───────────────────────────────────────

/** A single tracked tool call — captured as a side-channel since TanStack AI
 *  doesn't expose tool call metadata when `stream: false`. */
export interface TrackedToolCall {
	toolName: string;
	args: Record<string, unknown>;
	result: unknown;
	durationMs: number;
}

/**
 * Collects tool call metadata during a chat request.
 * Create one per request and pass it to `buildAgentTools`.
 */
export class ToolCallTracker {
	private calls: TrackedToolCall[] = [];

	record(call: TrackedToolCall) {
		this.calls.push(call);
	}

	getCalls(): TrackedToolCall[] {
		return [...this.calls];
	}
}

// ── Public API ──────────────────────────────────────────────

/**
 * Build TanStack AI server tools from an agent's attached tool rows.
 * Returns an array suitable for passing to `chat({ tools: [...] })`.
 *
 * @param agentId - The agent whose tools to build
 * @param collectionId - Optional knowledge collection ID to pre-bind to search_memory
 * @param tracker - Optional tracker to capture tool call metadata
 */
export async function buildAgentTools(
	agentId: string,
	collectionId?: string | null,
	tracker?: ToolCallTracker,
) {
	const rows = await ToolService.listForAgent(agentId);
	if (rows.length === 0) return [];

	const tools = rows.map((row) =>
		rowToServerTool(row, collectionId ?? undefined, tracker),
	);
	logger.debug("Built agent tools", {
		agentId,
		toolCount: tools.length,
		names: rows.map((r) => r.name),
		collectionId: collectionId ?? null,
	});
	return tools;
}

/**
 * Convert a single ToolRow into a TanStack AI server tool.
 * HTTP tools become proxy fetch calls; internal tools dispatch
 * to built-in handlers.
 *
 * @param row - The tool row from the database
 * @param collectionId - Optional collection ID to pre-bind for search_memory
 * @param tracker - Optional tool call tracker
 */
function rowToServerTool(row: ToolRow, collectionId?: string, tracker?: ToolCallTracker) {
	const inputSchema: JSONSchema = JSON.parse(row.parameters_json);

	const def = toolDefinition({
		name: row.name,
		description: row.description,
		inputSchema,
		needsApproval: row.requires_approval === 1,
	});

	if (row.type === "http") {
		return def.server(async (args: unknown) => {
			const start = Date.now();
			const result = await executeHttpTool(row, args as Record<string, unknown>);
			tracker?.record({
				toolName: row.name,
				args: args as Record<string, unknown>,
				result,
				durationMs: Date.now() - start,
			});
			return result;
		});
	}

	// Internal tool — dispatch to built-in handler
	return def.server(async (args: unknown) => {
		const start = Date.now();
		const result = await executeInternalTool(
			row,
			args as Record<string, unknown>,
			collectionId,
		);
		tracker?.record({
			toolName: row.name,
			args: args as Record<string, unknown>,
			result,
			durationMs: Date.now() - start,
		});
		return result;
	});
}

// ── HTTP Tool Executor ──────────────────────────────────────

/**
 * Execute an HTTP tool: interpolate URL params, inject secrets into
 * headers, perform fetch, return parsed result.
 */
async function executeHttpTool(
	row: ToolRow,
	args: Record<string, unknown>,
): Promise<unknown> {
	// PRD: "Before executing any HTTP tool, the runtime performs strict
	// JSON Schema validation… If validation fails, a schema-error is
	// returned… without contacting the external URL."
	const schema = JSON.parse(row.parameters_json);
	const validationError = validateToolArgs(args, schema);
	if (validationError) {
		logger.warn("HTTP tool schema validation failed", {
			tool: row.name,
			error: validationError,
		});
		return { error: `Schema validation failed: ${validationError}` };
	}

	const config: ToolHttpConfig = JSON.parse(row.config_json);

	// Interpolate URL path parameters: {paramName} → value
	let url = config.url;
	for (const [key, value] of Object.entries(args)) {
		url = url.replaceAll(`{${key}}`, encodeURIComponent(String(value)));
	}

	// Build headers with secrets injection
	const headers: Record<string, string> = {
		"Content-Type": "application/json",
	};
	if (config.headers) {
		for (const [key, value] of Object.entries(config.headers)) {
			headers[key] = await resolveSecretPlaceholders(value);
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
			result = await res.json();
		} else {
			result = await res.text();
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
		const isNetworkError =
			!isTimeout &&
			(msg.includes("ECONNREFUSED") ||
				msg.includes("ENOTFOUND") ||
				msg.includes("fetch failed") ||
				msg.includes("NetworkError"));

		if (isTimeout) {
			logger.warn("HTTP tool timed out", { tool: row.name, timeoutMs });
			return { error: `Timeout after ${timeoutMs}ms`, errorType: "timeout" };
		}

		if (isNetworkError) {
			logger.error("HTTP tool network error", { tool: row.name, error: msg });
			return { error: `Network error: ${msg}`, errorType: "network" };
		}

		logger.error("HTTP tool fetch failed", { tool: row.name, error: msg });
		return { error: msg, errorType: "system" };
	}
}

// ── Internal Tool Executor ──────────────────────────────────

/**
 * Dispatch to built-in internal tool handlers.
 * @param collectionId - Optional pre-bound collection for search_memory
 */
async function executeInternalTool(
	row: ToolRow,
	args: Record<string, unknown>,
	collectionId?: string,
): Promise<unknown> {
	// Validate args against schema (same guard as HTTP tools)
	const schema = JSON.parse(row.parameters_json);
	const validationError = validateToolArgs(args, schema);
	if (validationError) {
		logger.warn("Internal tool schema validation failed", {
			tool: row.name,
			error: validationError,
		});
		return { error: `Schema validation failed: ${validationError}` };
	}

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

/**
 * Search memory handler.
 * @param args - LLM-provided arguments (query, k, optionally collection_id)
 * @param boundCollectionId - Pre-bound collection from the agent's knowledge link
 */
async function handleSearchMemory(
	args: Record<string, unknown>,
	boundCollectionId?: string,
): Promise<unknown> {
	// Use LLM-provided collection_id, or fall back to the agent's bound collection
	const collectionId =
		(args.collection_id as string | undefined) ?? boundCollectionId;
	const query = args.query as string | undefined;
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

// ── Helpers ─────────────────────────────────────────────────
// resolveSecretPlaceholders imported from ../utils/secrets
