/**
 * Agents service layer — CRUD operations for agent entities.
 * Route handlers in engine/server/routes.ts wire HTTP to these methods.
 *
 * @module api/agents
 */

import type { SQLQueryBindings } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import { db } from "../db";
import type {
  AgentRow,
  CreateAgentInput,
  UpdateAgentInput,
} from "../shared/types";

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
