/**
 * Models API — service layer + route handlers.
 * Models represent registered LLM configurations (chat or embedding).
 */

import { randomUUID } from "node:crypto";
import { db } from "../db";
import type { CreateModelInput, ModelRow } from "../shared/types";
import { logger } from "../utils/logger";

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

// ── Route Handlers ──────────────────────────────────────────

/** GET /api/models */
export function list(): Response {
	const models = ModelService.list();
	logger.debug("Listed models", { count: models.length });
	return Response.json(models);
}

/** POST /api/models */
export async function create(req: Request): Promise<Response> {
	const body = await req.json();

	if (!body.name || typeof body.name !== "string") {
		logger.warn("Model create rejected: missing or invalid name");
		return Response.json(
			{ error: "name is required and must be a string" },
			{ status: 400 },
		);
	}
	if (!body.provider || typeof body.provider !== "string") {
		logger.warn("Model create rejected: missing or invalid provider");
		return Response.json(
			{ error: "provider is required and must be a string" },
			{ status: 400 },
		);
	}
	if (body.type !== "chat" && body.type !== "embedding") {
		logger.warn("Model create rejected: invalid type", { type: body.type });
		return Response.json(
			{ error: 'type must be "chat" or "embedding"' },
			{ status: 400 },
		);
	}

	try {
		const model = ModelService.create({
			name: body.name,
			provider: body.provider,
			type: body.type,
			secret_id: body.secret_id,
			config: body.config,
		});
		logger.info("Model created", {
			id: model.id,
			name: model.name,
			provider: model.provider,
		});
		return Response.json(model, { status: 201 });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		logger.error("Model creation failed", { error: msg });
		return Response.json({ error: msg }, { status: 500 });
	}
}

/** DELETE /api/models/:id */
export function remove(_req: Request, params: { id: string }): Response {
	if (!ModelService.deleteById(params.id)) {
		logger.warn("Model not found for deletion", { id: params.id });
		return Response.json({ error: "Model not found" }, { status: 404 });
	}
	logger.info("Model deleted", { id: params.id });
	return Response.json({ ok: true });
}
