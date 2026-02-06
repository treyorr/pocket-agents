/**
 * Agents API — service layer + route handlers.
 * Agents are the core entity: they reference a chat model and optionally
 * a knowledge collection, and can be configured with system prompts, etc.
 */

import type { SQLQueryBindings } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import { db } from "../db";
import type {
	AgentRow,
	CreateAgentInput,
	UpdateAgentInput,
} from "../shared/types";
import { logger } from "../utils/logger";
import { ModelService } from "./models";

// ── Service ─────────────────────────────────────────────────

export const AgentService = {
	create(data: CreateAgentInput): AgentRow {
		const id = `agent_${randomUUID()}`;
		const now = Date.now();

		return db
			.prepare(
				`INSERT INTO agents (id, name, description, chat_model_id, knowledge_collection_id, config_json, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			RETURNING *`,
			)
			.get(
				id,
				data.name,
				data.description || null,
				data.chat_model_id,
				data.knowledge_collection_id || null,
				data.config ? JSON.stringify(data.config) : null,
				now,
				now,
			) as AgentRow;
	},

	list(): AgentRow[] {
		return db
			.prepare("SELECT * FROM agents ORDER BY created_at DESC")
			.all() as AgentRow[];
	},

	getById(id: string): AgentRow | null {
		return (
			(db.prepare("SELECT * FROM agents WHERE id = ?").get(id) as AgentRow) ??
			null
		);
	},

	update(id: string, data: UpdateAgentInput): AgentRow | null {
		const existing = AgentService.getById(id);
		if (!existing) return null;

		// Build SET clause from provided fields only
		const fields: string[] = [];
		const values: SQLQueryBindings[] = [];

		if (data.name !== undefined) {
			fields.push("name = ?");
			values.push(data.name);
		}
		if (data.description !== undefined) {
			fields.push("description = ?");
			values.push(data.description);
		}
		if (data.chat_model_id !== undefined) {
			fields.push("chat_model_id = ?");
			values.push(data.chat_model_id);
		}
		if (data.knowledge_collection_id !== undefined) {
			fields.push("knowledge_collection_id = ?");
			values.push(data.knowledge_collection_id);
		}
		if (data.config !== undefined) {
			// Merge with existing config so partial updates don't nuke other fields
			const existingConfig = existing.config_json
				? JSON.parse(existing.config_json)
				: {};
			const merged = { ...existingConfig, ...data.config };
			fields.push("config_json = ?");
			values.push(JSON.stringify(merged));
		}

		// Nothing to update
		if (fields.length === 0) return existing;

		fields.push("updated_at = ?");
		values.push(Date.now());

		// Append the WHERE id
		values.push(id);

		return db
			.prepare(
				`UPDATE agents SET ${fields.join(", ")} WHERE id = ? RETURNING *`,
			)
			.get(...values) as AgentRow;
	},

	deleteById(id: string): boolean {
		return db.prepare("DELETE FROM agents WHERE id = ?").run(id).changes > 0;
	},
};

// ── Route Handlers ──────────────────────────────────────────

/** GET /api/agents */
export function list(): Response {
	const agents = AgentService.list();
	logger.debug("Listed agents", { count: agents.length });
	return Response.json(agents);
}

/** POST /api/agents */
export async function create(req: Request): Promise<Response> {
	const body = await req.json();

	if (!body.name || typeof body.name !== "string") {
		logger.warn("Agent create rejected: missing or invalid name");
		return Response.json(
			{ error: "name is required and must be a string" },
			{ status: 400 },
		);
	}
	if (!body.chat_model_id || typeof body.chat_model_id !== "string") {
		logger.warn("Agent create rejected: missing or invalid chat_model_id");
		return Response.json(
			{ error: "chat_model_id is required and must be a string" },
			{ status: 400 },
		);
	}

	// Verify the referenced chat model actually exists
	const model = ModelService.getById(body.chat_model_id);
	if (!model) {
		logger.warn("Agent create rejected: model not found", {
			modelId: body.chat_model_id,
		});
		return Response.json(
			{ error: `Model not found: ${body.chat_model_id}` },
			{ status: 400 },
		);
	}

	try {
		const agent = AgentService.create({
			name: body.name,
			description: body.description,
			chat_model_id: body.chat_model_id,
			knowledge_collection_id: body.knowledge_collection_id,
			config: body.config,
		});
		logger.info("Agent created", { id: agent.id, name: agent.name });
		return Response.json(agent, { status: 201 });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		logger.error("Agent creation failed", { error: msg });
		return Response.json({ error: msg }, { status: 500 });
	}
}

/** GET /api/agents/:id */
export function get(_req: Request, params: { id: string }): Response {
	const agent = AgentService.getById(params.id);
	if (!agent) {
		logger.warn("Agent not found", { id: params.id });
		return Response.json({ error: "Agent not found" }, { status: 404 });
	}
	logger.debug("Agent retrieved", { id: params.id });
	return Response.json(agent);
}

/** PATCH /api/agents/:id */
export async function update(
	req: Request,
	params: { id: string },
): Promise<Response> {
	const body = await req.json();

	if (body.chat_model_id) {
		const model = ModelService.getById(body.chat_model_id);
		if (!model) {
			logger.warn("Agent update rejected: model not found", {
				modelId: body.chat_model_id,
			});
			return Response.json(
				{ error: `Model not found: ${body.chat_model_id}` },
				{ status: 400 },
			);
		}
	}

	try {
		const agent = AgentService.update(params.id, {
			name: body.name,
			description: body.description,
			chat_model_id: body.chat_model_id,
			knowledge_collection_id: body.knowledge_collection_id,
			config: body.config,
		});
		if (!agent) {
			logger.warn("Agent not found for update", { id: params.id });
			return Response.json({ error: "Agent not found" }, { status: 404 });
		}
		logger.info("Agent updated", { id: agent.id, name: agent.name });
		return Response.json(agent);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		logger.error("Agent update failed", { id: params.id, error: msg });
		return Response.json({ error: msg }, { status: 500 });
	}
}

/** DELETE /api/agents/:id */
export function remove(_req: Request, params: { id: string }): Response {
	if (!AgentService.deleteById(params.id)) {
		logger.warn("Agent not found for deletion", { id: params.id });
		return Response.json({ error: "Agent not found" }, { status: 404 });
	}
	logger.info("Agent deleted", { id: params.id });
	return Response.json({ ok: true });
}
