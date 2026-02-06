/**
 * Secrets API — service layer + route handlers.
 * Secrets store encrypted API keys for LLM providers.
 */

import { randomUUID } from "node:crypto";
import { getConfig } from "../config";
import { db } from "../db";
import type { CreateSecretInput, SecretRow } from "../shared/types";
import { decrypt, encrypt } from "../utils/crypto";

// ── Service ─────────────────────────────────────────────────

export const SecretService = {
	create(data: CreateSecretInput): SecretRow {
		const config = getConfig();
		const id = `secret_${randomUUID()}`;
		const encryptedValue = encrypt(data.value, config.encryptionKey);

		return db
			.prepare(
				`INSERT INTO secrets (id, name, value, description, created_at)
			VALUES (?, ?, ?, ?, ?)
			RETURNING id, name, description, created_at`,
			)
			.get(
				id,
				data.name,
				encryptedValue,
				data.description || null,
				Date.now(),
			) as SecretRow;
	},

	list(): SecretRow[] {
		return db
			.prepare(
				"SELECT id, name, description, created_at FROM secrets ORDER BY created_at DESC",
			)
			.all() as SecretRow[];
	},

	getById(id: string): SecretRow | null {
		return (
			(db
				.prepare(
					"SELECT id, name, description, created_at FROM secrets WHERE id = ?",
				)
				.get(id) as SecretRow) ?? null
		);
	},

	/** Decrypt and return the raw secret value — use carefully */
	getDecryptedValue(id: string): string | null {
		const config = getConfig();
		const row = db
			.prepare("SELECT value FROM secrets WHERE id = ?")
			.get(id) as { value: Buffer } | null;
		if (!row) return null;
		return decrypt(row.value, config.encryptionKey);
	},
};

// ── Route Handlers ──────────────────────────────────────────

/** GET /api/secrets */
export function list(): Response {
	return Response.json(SecretService.list());
}

/** POST /api/secrets */
export async function create(req: Request): Promise<Response> {
	const body = await req.json();

	if (!body.name || typeof body.name !== "string") {
		return Response.json(
			{ error: "name is required and must be a string" },
			{ status: 400 },
		);
	}
	if (!body.value || typeof body.value !== "string") {
		return Response.json(
			{ error: "value is required and must be a string" },
			{ status: 400 },
		);
	}

	try {
		const secret = SecretService.create({
			name: body.name,
			value: body.value,
			description: body.description,
		});
		return Response.json(secret, { status: 201 });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return Response.json({ error: msg }, { status: 500 });
	}
}
