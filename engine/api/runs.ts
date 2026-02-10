/**
 * Runs service — durable agent execution with state machine + streaming handler.
 * Each run tracks input → AG-UI events → output with full event timeline.
 *
 * State machine: pending → running → completed | failed
 *
 * @module api/runs
 */

import { randomUUID } from "node:crypto";
import type { AGUIEvent } from "@tanstack/ai";
import { chat, maxIterations, toServerSentEventsResponse } from "@tanstack/ai";
import { db } from "../db";
import { logAndForward } from "../runtime/executor";
import { resolveAgent } from "../runtime/resolve";
import type {
	CreateRunInput,
	EventRow,
	RunRow,
	RunStatus,
} from "../shared/types";
import { logger } from "../utils/logger";

// ── Run Service ─────────────────────────────────────────────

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

// ── Event Service ───────────────────────────────────────────

export const EventService = {
	/** Append an event to the timeline. Type is any AG-UI event type string. */
	async log(
		runId: string | null,
		type: string,
		payload: Record<string, unknown>,
	): Promise<void> {
		await db.execute({
			sql: `INSERT INTO events (run_id, type, payload_json, created_at)
      VALUES (?, ?, ?, ?)`,
			args: [runId, type, JSON.stringify(payload), Date.now()],
		});
	},

	/** Get the full timeline for a run. */
	async listForRun(runId: string): Promise<EventRow[]> {
		const result = await db.execute({
			sql: "SELECT * FROM events WHERE run_id = ? ORDER BY id ASC",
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

// ── Streaming Run Handler ───────────────────────────────────

/**
 * POST /api/agents/:id/runs — create a durable run that streams AG-UI
 * events AND logs them to the events table.
 */
export async function handleRun(
	req: Request,
	params: { id: string },
): Promise<Response> {
	const body = await req.json();
	if (!body.input || typeof body.input !== "object") {
		return Response.json(
			{ error: "input object is required" },
			{ status: 400 },
		);
	}

	// Extract user message for RAG context
	const userMessage =
		typeof body.input.message === "string"
			? body.input.message
			: typeof body.input.content === "string"
				? body.input.content
				: undefined;

	try {
		// Resolve agent before creating run (fail fast on invalid agent/model)
		const resolved = await resolveAgent(params.id, userMessage);

		// Create run record
		const run = await RunService.create({
			agent_id: params.id,
			input: body.input,
		});

		// Store callback if provided
		if (body.callback_url && typeof body.callback_url === "string") {
			await db.execute({
				sql: `INSERT INTO run_callbacks (id, run_id, callback_url, include_full_timeline, created_at)
        VALUES (?, ?, ?, ?, ?)`,
				args: [
					crypto.randomUUID(),
					run.id,
					body.callback_url,
					body.include_full_timeline ? 1 : 0,
					Date.now(),
				],
			});
		}

		// Transition to running
		await RunService.updateStatus(run.id, "running");

		// Build messages from input
		const messages = [
			{
				role: "user" as const,
				content: userMessage || JSON.stringify(body.input),
			},
		];

		// Get the raw AG-UI stream from TanStack AI
		const rawStream = chat({
			adapter: resolved.adapter,
			// biome-ignore lint/suspicious/noExplicitAny: messages are dynamic from user input
			messages: messages as any,
			tools: resolved.tools,
			systemPrompts:
				resolved.systemPrompts.length > 0 ? resolved.systemPrompts : undefined,
			agentLoopStrategy: maxIterations(
				resolved.agentConfig.max_iterations ?? 10,
			),
			modelOptions: resolved.modelOptions,
		});

		// Intercept: log each event to DB, then forward to client
		const loggedStream = logAndForward(
			rawStream as AsyncIterable<AGUIEvent>,
			run.id,
		);

		logger.info("Run streaming started", {
			runId: run.id,
			agentId: params.id,
		});
		return toServerSentEventsResponse(loggedStream);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		logger.error("Run creation failed", {
			agentId: params.id,
			error: msg,
		});
		return Response.json({ error: msg }, { status: 502 });
	}
}

// ── Replay Handler ──────────────────────────────────────────

/**
 * GET /api/runs/:id/replay — stream stored events as SSE.
 * Reads events from DB and replays them as if they were live.
 */
export async function replayRun(
	_req: Request,
	params: { id: string },
): Promise<Response> {
	const run = await RunService.getById(params.id);
	if (!run) {
		return Response.json({ error: "Run not found" }, { status: 404 });
	}

	const events = await EventService.listForRun(params.id);

	async function* generateEvents(): AsyncGenerator<AGUIEvent> {
		for (const event of events) {
			yield JSON.parse(event.payload_json);
		}
	}

	return toServerSentEventsResponse(generateEvents());
}
