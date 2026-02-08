/**
 * Secrets service layer — encrypted API key storage.
 * Route handlers in engine/server/routes.ts wire HTTP to these methods.
 *
 * @module api/secrets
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

  deleteById(id: string): boolean {
    return db.prepare("DELETE FROM secrets WHERE id = ?").run(id).changes > 0;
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
