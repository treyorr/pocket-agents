/**
 * Models service layer — CRUD operations for registered LLM configurations.
 * Route handlers in engine/server/routes.ts wire HTTP to these methods.
 *
 * @module api/models
 */

import { randomUUID } from "node:crypto";
import { db } from "../db";
import type { CreateModelInput, ModelRow } from "../shared/types";

// ── Service ─────────────────────────────────────────────────

export const ModelService = {
  create(data: CreateModelInput): ModelRow {
    const id = `model_${randomUUID()}`;
    return db
      .prepare(
        `INSERT INTO models (id, name, provider, type, secret_id, config_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      RETURNING *`,
      )
      .get(
        id,
        data.name,
        data.provider,
        data.type,
        data.secret_id || null,
        data.config ? JSON.stringify(data.config) : null,
        Date.now(),
      ) as ModelRow;
  },

  list(): ModelRow[] {
    return db
      .prepare("SELECT * FROM models ORDER BY created_at DESC")
      .all() as ModelRow[];
  },

  getById(id: string): ModelRow | null {
    return (
      (db.prepare("SELECT * FROM models WHERE id = ?").get(id) as ModelRow) ??
      null
    );
  },

  deleteById(id: string): boolean {
    return db.prepare("DELETE FROM models WHERE id = ?").run(id).changes > 0;
  },
};
