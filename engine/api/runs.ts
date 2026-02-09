/**
 * Runs service — durable agent execution with state machine.
 * Each run tracks input → tool calls → output with full event timeline.
 *
 * State machine: pending → running → (awaiting_approval → running) → completed | failed
 *
 * @module api/runs
 */

import { randomUUID } from "node:crypto";
import { db } from "../db";
import type {
  CreateRunInput,
  EventRow,
  EventType,
  RunRow,
  RunStatus,
} from "../shared/types";
import { logger } from "../utils/logger";

// ── Service ─────────────────────────────────────────────────

export const RunService = {
  /** Create a new run in "pending" status. */
  async create(data: CreateRunInput): Promise<RunRow> {
    const id = `run_${randomUUID()}`;
    const now = Date.now();

    const result = await db.execute({
      sql: `INSERT INTO runs (id, agent_id, input_json, status, created_at, updated_at)
      VALUES (?, ?, ?, 'pending', ?, ?)
      RETURNING *`,
      args: [id, data.agent_id, JSON.stringify(data.input), now, now],
    });
    return result.rows[0] as unknown as RunRow;
  },

  /** Get a run by ID. */
  async getById(id: string): Promise<RunRow | null> {
    const result = await db.execute({
      sql: "SELECT * FROM runs WHERE id = ?",
      args: [id],
    });
    return (result.rows[0] as unknown as RunRow) ?? null;
  },

  /** List all runs, newest first. */
  async list(limit = 50): Promise<RunRow[]> {
    const result = await db.execute({
      sql: "SELECT * FROM runs ORDER BY created_at DESC LIMIT ?",
      args: [limit],
    });
    return result.rows as unknown as RunRow[];
  },

  /** List runs for a specific agent. */
  async listForAgent(agentId: string, limit = 50): Promise<RunRow[]> {
    const result = await db.execute({
      sql: "SELECT * FROM runs WHERE agent_id = ? ORDER BY created_at DESC LIMIT ?",
      args: [agentId, limit],
    });
    return result.rows as unknown as RunRow[];
  },

  /** Update run status and optional fields. */
  async updateStatus(
    id: string,
    status: RunStatus,
    extra?: {
      output_json?: string;
      pending_tool_call_json?: string | null;
    },
  ): Promise<RunRow | null> {
    const now = Date.now();
    const sets = ["status = ?", "updated_at = ?"];
    const args: (string | number | null)[] = [status, now];

    if (extra?.output_json !== undefined) {
      sets.push("output_json = ?");
      args.push(extra.output_json);
    }
    if (extra?.pending_tool_call_json !== undefined) {
      sets.push("pending_tool_call_json = ?");
      args.push(extra.pending_tool_call_json);
    }

    args.push(id);

    const result = await db.execute({
      sql: `UPDATE runs SET ${sets.join(", ")} WHERE id = ? RETURNING *`,
      args,
    });
    return (result.rows[0] as unknown as RunRow) ?? null;
  },

  /** Delete a run and its events (events cascade via run_id). */
  async deleteById(id: string): Promise<boolean> {
    // Delete events first (no CASCADE FK on events.run_id)
    await db.execute({
      sql: "DELETE FROM events WHERE run_id = ?",
      args: [id],
    });
    const result = await db.execute({
      sql: "DELETE FROM runs WHERE id = ?",
      args: [id],
    });
    return result.rowsAffected > 0;
  },
};

// ── Event logging ───────────────────────────────────────────

export const EventService = {
  /** Append an event to the timeline. */
  async log(
    runId: string | null,
    type: EventType,
    payload: Record<string, unknown>,
    level = "info",
  ): Promise<void> {
    await db.execute({
      sql: `INSERT INTO events (run_id, type, level, payload_json, created_at)
      VALUES (?, ?, ?, ?, ?)`,
      args: [runId, type, level, JSON.stringify(payload), Date.now()],
    });
  },

  /** Get the full timeline for a run. */
  async listForRun(runId: string): Promise<EventRow[]> {
    const result = await db.execute({
      sql: "SELECT * FROM events WHERE run_id = ? ORDER BY created_at ASC",
      args: [runId],
    });
    return result.rows as unknown as EventRow[];
  },

  /** Get recent events across all runs. */
  async listRecent(limit = 100): Promise<EventRow[]> {
    const result = await db.execute({
      sql: "SELECT * FROM events ORDER BY created_at DESC LIMIT ?",
      args: [limit],
    });
    return result.rows as unknown as EventRow[];
  },
};
