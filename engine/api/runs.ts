/**
 * Runs service — durable agent execution with state machine + streaming handler.
 * Each run tracks input -> AI SDK events -> output with full event timeline.
 *
 * State machine: pending -> running -> completed | failed
 *
 * @module api/runs
 */

import { randomUUID } from "node:crypto";
import {
	convertToModelMessages,
	type ModelMessage,
	stepCountIs,
	streamText,
	type UIMessage,
} from "ai";
import { db } from "../db";
import { createRunCallbacks } from "../runtime/executor";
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
	create(data: CreateRunInput): RunRow {
		const id = `run_${randomUUID()}`;
		const now = Date.now();

		return db
			.query(
				`INSERT INTO runs (id, agent_id, input_json, status, created_at, updated_at)
      VALUES (?, ?, ?, 'pending', ?, ?)
      RETURNING *`,
			)
			.get(id, data.agent_id, JSON.stringify(data.input), now, now) as RunRow;
	},

	/** Get a run by ID. */
	getById(id: string): RunRow | null {
		return (
			(db.query("SELECT * FROM runs WHERE id = ?").get(id) as RunRow) ?? null
		);
	},

	/** List all runs, newest first. */
	list(limit = 50): RunRow[] {
		return db
			.query("SELECT * FROM runs ORDER BY created_at DESC LIMIT ?")
			.all(limit) as RunRow[];
	},

	/** List runs for a specific agent. */
	listForAgent(agentId: string, limit = 50): RunRow[] {
		return db
			.query(
				"SELECT * FROM runs WHERE agent_id = ? ORDER BY created_at DESC LIMIT ?",
			)
			.all(agentId, limit) as RunRow[];
	},

	/** Update run status and optional fields (including token counts). */
	updateStatus(
		id: string,
		status: RunStatus,
		extra?: {
			output_json?: string;
			pending_tool_call_json?: string | null;
			tokens_prompt?: number;
			tokens_completion?: number;
			tokens_total?: number;
		},
	): RunRow | null {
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
		if (extra?.tokens_prompt !== undefined) {
			sets.push("tokens_prompt = ?");
			args.push(extra.tokens_prompt);
		}
		if (extra?.tokens_completion !== undefined) {
			sets.push("tokens_completion = ?");
			args.push(extra.tokens_completion);
		}
		if (extra?.tokens_total !== undefined) {
			sets.push("tokens_total = ?");
			args.push(extra.tokens_total);
		}

		args.push(id);

		return (
			(db
				.query(
					`UPDATE runs SET ${sets.join(", ")} WHERE id = ? RETURNING *`,
				)
				.get(...args) as RunRow) ?? null
		);
	},

	/** Delete a run and its events (events cascade via run_id). */
	deleteById(id: string): boolean {
		// Delete events first (no CASCADE FK on events.run_id)
		db.query("DELETE FROM events WHERE run_id = ?").run(id);
		const result = db.query("DELETE FROM runs WHERE id = ?").run(id);
		return result.changes > 0;
	},
};

// ── Event Service ───────────────────────────────────────────

export const EventService = {
	/** Append an event to the timeline. */
	log(
		runId: string | null,
		type: string,
		payload: Record<string, unknown>,
	): void {
		db.query(
			`INSERT INTO events (run_id, type, payload_json, created_at)
      VALUES (?, ?, ?, ?)`,
		).run(runId, type, JSON.stringify(payload), Date.now());
	},

	/** Get the full timeline for a run. */
	listForRun(runId: string): EventRow[] {
		return db
			.query("SELECT * FROM events WHERE run_id = ? ORDER BY id ASC")
			.all(runId) as EventRow[];
	},

	/** Get recent events across all runs. */
	listRecent(limit = 100): EventRow[] {
		return db
			.query("SELECT * FROM events ORDER BY created_at DESC LIMIT ?")
			.all(limit) as EventRow[];
	},
};

// ── Streaming Run Handler ───────────────────────────────────

/**
 * POST /api/agents/:id/runs — create a durable run that streams AI SDK
 * data stream events AND logs them to the events table.
 *
 * Uses Vercel AI SDK's streamText() with run callbacks for event logging.
 * Returns an AI SDK DataStream response compatible with useChat() clients.
 */
export async function handleRun(
	req: Request,
	params: { id: string },
): Promise<Response> {
	const body = (await req.json()) as {
		input?: Record<string, unknown>;
		messages?: UIMessage[] | ModelMessage[];
		callback_url?: string;
		include_full_timeline?: boolean;
	};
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
		const run = RunService.create({
			agent_id: params.id,
			input: body.input,
		});

		// Store callback if provided
		if (body.callback_url && typeof body.callback_url === "string") {
			db.query(
				`INSERT INTO run_callbacks (id, run_id, callback_url, include_full_timeline, created_at)
        VALUES (?, ?, ?, ?, ?)`,
			).run(
				crypto.randomUUID(),
				run.id,
				body.callback_url,
				body.include_full_timeline ? 1 : 0,
				Date.now(),
			);
		}

		// Build messages from input
		const messages: ModelMessage[] = [];

		// If body.messages is provided, convert UI messages when present.
		if (Array.isArray(body.messages) && body.messages.length > 0) {
			const first = body.messages[0] as Record<string, unknown>;
			if ("parts" in first) {
				const modelMessages = await convertToModelMessages(
					body.messages as UIMessage[],
				);
				messages.push(...(modelMessages as ModelMessage[]));
			} else {
				messages.push(...(body.messages as ModelMessage[]));
			}
		} else {
			// Otherwise build from input object
			messages.push({
				role: "user",
				content: userMessage || JSON.stringify(body.input),
			});
		}

		// Create run callbacks for event logging
		const callbacks = createRunCallbacks({ runId: run.id });

		// Stream with AI SDK + durable logging callbacks
		const result = streamText({
			model: resolved.model,
			system: resolved.systemPrompts.join("\n\n"),
			messages,
			tools: resolved.tools,
			stopWhen: stepCountIs(resolved.agentConfig.max_iterations ?? 10),
			temperature: resolved.agentConfig.temperature,
			onStepFinish: callbacks.onStepFinish,
			onFinish: callbacks.onFinish,
		});

		logger.info("Run streaming started", {
			runId: run.id,
			agentId: params.id,
		});

		// Return AI SDK DataStream response — compatible with useChat()
		return result.toUIMessageStreamResponse({
			headers: {
				"X-Run-Id": run.id,
			},
		});
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		logger.error("Run creation failed", {
			agentId: params.id,
			error: msg,
		});
		return Response.json({ error: msg }, { status: 502 });
	}
}
