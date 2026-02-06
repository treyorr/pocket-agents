/**
 * Models API — service layer + route handlers.
 * Models represent registered LLM configurations (chat or embedding).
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
};

// ── Route Handlers ──────────────────────────────────────────

/** GET /api/models */
export function list(): Response {
	return Response.json(ModelService.list());
}

/** POST /api/models */
export async function create(req: Request): Promise<Response> {
	const body = await req.json();

	if (!body.name || typeof body.name !== "string") {
		return Response.json(
			{ error: "name is required and must be a string" },
			{ status: 400 },
		);
	}
	if (!body.provider || typeof body.provider !== "string") {
		return Response.json(
			{ error: "provider is required and must be a string" },
			{ status: 400 },
		);
	}
	if (body.type !== "chat" && body.type !== "embedding") {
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
		return Response.json(model, { status: 201 });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return Response.json({ error: msg }, { status: 500 });
	}
}
