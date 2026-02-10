/**
 * Agents service layer — CRUD operations for agent entities.
 * Route handlers in engine/server/routes.ts wire HTTP to these methods.
 *
 * @module api/agents
 */

import { randomUUID } from "node:crypto";
import type { InValue } from "@libsql/client";
import { db } from "../db";
import type {
	AgentRow,
	CreateAgentInput,
	UpdateAgentInput,
} from "../shared/types";

// ── Service ─────────────────────────────────────────────────

export const AgentService = {
	async create(data: CreateAgentInput): Promise<AgentRow> {
		const id = `agent_${randomUUID()}`;
		const now = Date.now();

		const result = await db.execute({
			sql: `INSERT INTO agents (id, name, description, chat_model_id, knowledge_collection_id, config_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING *`,
			args: [
				id,
				data.name,
				data.description || null,
				data.chat_model_id,
				data.knowledge_collection_id || null,
				data.config ? JSON.stringify(data.config) : null,
				now,
				now,
			],
		});
		const agent = result.rows[0] as unknown as AgentRow;

		// Auto-attach search_memory if knowledge collection is linked
		await syncSearchMemoryTool(agent.id, agent.knowledge_collection_id);

		return agent;
	},

	async list(): Promise<AgentRow[]> {
		const result = await db.execute(
			"SELECT * FROM agents ORDER BY created_at DESC",
		);
		return result.rows as unknown as AgentRow[];
	},

	async getById(id: string): Promise<AgentRow | null> {
		const result = await db.execute({
			sql: "SELECT * FROM agents WHERE id = ?",
			args: [id],
		});
		return (result.rows[0] as unknown as AgentRow) ?? null;
	},

	async update(id: string, data: UpdateAgentInput): Promise<AgentRow | null> {
		const existing = await AgentService.getById(id);
		if (!existing) return null;

		// Build SET clause from provided fields only
		const fields: string[] = [];
		const values: InValue[] = [];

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

		const result = await db.execute({
			sql: `UPDATE agents SET ${fields.join(", ")} WHERE id = ? RETURNING *`,
			args: values,
		});
		const agent = (result.rows[0] as unknown as AgentRow) ?? null;

		// Sync search_memory tool if knowledge_collection_id changed
		if (agent && data.knowledge_collection_id !== undefined) {
			await syncSearchMemoryTool(agent.id, agent.knowledge_collection_id);
		}

		return agent;
	},

	async deleteById(id: string): Promise<boolean> {
		const result = await db.execute({
			sql: "DELETE FROM agents WHERE id = ?",
			args: [id],
		});
		return result.rowsAffected > 0;
	},
};

// ── Helpers ─────────────────────────────────────────────────

/**
 * Sync the search_memory tool attachment based on knowledge collection.
 * - If collectionId is set: ensure tool exists + attach
 * - If collectionId is null/undefined: detach search_memory
 */
export async function syncSearchMemoryTool(
	agentId: string,
	collectionId: string | null | undefined,
): Promise<void> {
	const { ToolService } = await import("./tools");

	if (collectionId) {
		// Ensure tool exists and attach it
		const tool = await ToolService.ensureSearchMemoryTool();
		await ToolService.attachToAgent(agentId, tool.id);
	} else {
		// Detach search_memory if it exists
		const tool = await ToolService.getByName("search_memory");
		if (tool) {
			// Bypass the guard — we're the system removing it
			await db.execute({
				sql: "DELETE FROM agent_tools WHERE agent_id = ? AND tool_id = ?",
				args: [agentId, tool.id],
			});
		}
	}
}
