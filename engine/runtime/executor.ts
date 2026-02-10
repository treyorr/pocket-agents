/**
 * Durable Run Executor — stream interceptor that logs AG-UI events to DB.
 *
 * Replaces the old 608 LOC custom LLM↔tool loop. TanStack AI's chat()
 * now drives the agentic cycle; this module simply tees each event to
 * the events table while forwarding it to the client.
 *
 * @module runtime/executor
 */

import type { AGUIEvent } from "@tanstack/ai";
import { RunService } from "../api/runs";
import type { RunRow } from "../shared/types";
import { logger } from "../utils/logger";

// Re-export for backward compatibility
export { validateToolArgs } from "../utils/validation";

/** AG-UI event types that trigger an immediate DB flush. */
const SIGNIFICANT_EVENTS = new Set([
	"RUN_STARTED",
	"RUN_FINISHED",
	"RUN_ERROR",
	"TOOL_CALL_END",
]);

/** Maximum buffer size before an automatic flush. */
const BATCH_FLUSH_SIZE = 10;

/**
 * Async generator that intercepts an AG-UI event stream:
 * - Buffers events and batch-flushes to the events table
 * - Yields each event to the caller (for SSE forwarding)
 * - On stream end: flush remaining, mark run completed, fire callback
 * - On error: flush remaining, mark run failed, fire callback
 */
export async function* logAndForward(
	stream: AsyncIterable<AGUIEvent>,
	runId: string,
): AsyncGenerator<AGUIEvent> {
	const buffer: AGUIEvent[] = [];

	try {
		for await (const event of stream) {
			buffer.push(event);

			// Flush on significant events or when buffer is full
			if (
				SIGNIFICANT_EVENTS.has(event.type) ||
				buffer.length >= BATCH_FLUSH_SIZE
			) {
				await flushEvents(runId, buffer.splice(0));
			}

			yield event;
		}

		// Stream ended normally — flush remaining events
		if (buffer.length > 0) {
			await flushEvents(runId, buffer.splice(0));
		}

		await RunService.updateStatus(runId, "completed", {
			pending_tool_call_json: null,
		});
		logger.info("Run completed", { runId });

		fireCallbackIfNeeded(runId).catch((e) => {
			logger.error("Callback fire failed", {
				runId,
				error: e instanceof Error ? e.message : String(e),
			});
		});
	} catch (e) {
		// Flush whatever we have before marking failed
		if (buffer.length > 0) {
			await flushEvents(runId, buffer.splice(0)).catch(() => {});
		}

		const msg = e instanceof Error ? e.message : String(e);
		await RunService.updateStatus(runId, "failed", {
			output_json: JSON.stringify({ error: msg }),
			pending_tool_call_json: null,
		});
		logger.error("Run failed", { runId, error: msg });

		fireCallbackIfNeeded(runId).catch(() => {});
		throw e;
	}
}

// ── Event Persistence ───────────────────────────────────────

/** Batch-insert AG-UI events into the events table. */
async function flushEvents(runId: string, events: AGUIEvent[]): Promise<void> {
	if (events.length === 0) return;

	const { db } = await import("../db");

	await db.batch(
		events.map((event) => ({
			sql: "INSERT INTO events (run_id, type, payload_json, created_at) VALUES (?, ?, ?, ?)",
			args: [
				runId,
				event.type,
				JSON.stringify(event),
				"timestamp" in event
					? (event as { timestamp: number }).timestamp
					: Date.now(),
			],
		})),
		"write",
	);
}

// ── Async Callback Support ──────────────────────────────────

/**
 * Fire async callback if a run_callbacks record exists for this run.
 * Implements exponential backoff with max 3 retries.
 */
async function fireCallbackIfNeeded(runId: string): Promise<void> {
	const { db } = await import("../db");
	const { EventService } = await import("../api/runs");

	const result = await db.execute({
		sql: "SELECT * FROM run_callbacks WHERE run_id = ? AND status = 'pending'",
		args: [runId],
	});

	const callbacks = result.rows as unknown as Array<{
		id: string;
		run_id: string;
		callback_url: string;
		include_full_timeline: number;
		retry_count: number;
		retry_max: number;
		status: string;
	}>;

	if (callbacks.length === 0) return;

	const run = await RunService.getById(runId);
	if (!run) return;

	for (const cb of callbacks) {
		await fireCallback(cb, run);
	}
}

async function fireCallback(
	cb: {
		id: string;
		callback_url: string;
		include_full_timeline: number;
		retry_count: number;
		retry_max: number;
	},
	run: RunRow,
): Promise<void> {
	const { db } = await import("../db");
	const { EventService } = await import("../api/runs");

	// Build payload
	const payload: Record<string, unknown> = {
		run_id: run.id,
		agent_id: run.agent_id,
		status: run.status,
		output: run.output_json ? JSON.parse(run.output_json) : null,
	};

	if (cb.include_full_timeline) {
		const events = await EventService.listForRun(run.id);
		payload.events = events;
	}

	// Retry loop with exponential backoff
	const maxRetries = cb.retry_max || 3;
	let attempt = cb.retry_count;

	while (attempt < maxRetries) {
		try {
			const res = await fetch(cb.callback_url, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
				signal: AbortSignal.timeout(10_000),
			});

			if (res.ok) {
				await db.execute({
					sql: "UPDATE run_callbacks SET status = 'succeeded', completed_at = ?, retry_count = ? WHERE id = ?",
					args: [Date.now(), attempt + 1, cb.id],
				});
				logger.info("Callback delivered", {
					runId: run.id,
					callbackUrl: cb.callback_url,
				});
				return;
			}

			// Non-2xx — retry
			logger.warn("Callback HTTP error", {
				runId: run.id,
				status: res.status,
				attempt: attempt + 1,
			});
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			logger.warn("Callback fetch failed", {
				runId: run.id,
				attempt: attempt + 1,
				error: msg,
			});
		}

		attempt++;
		await db.execute({
			sql: "UPDATE run_callbacks SET retry_count = ? WHERE id = ?",
			args: [attempt, cb.id],
		});

		if (attempt < maxRetries) {
			// Exponential backoff: 1s, 2s, 4s
			const delay = 1000 * 2 ** (attempt - 1);
			await new Promise((resolve) => setTimeout(resolve, delay));
		}
	}

	// All retries exhausted
	await db.execute({
		sql: "UPDATE run_callbacks SET status = 'failed', error_message = 'Max retries exhausted', completed_at = ? WHERE id = ?",
		args: [Date.now(), cb.id],
	});
	logger.error("Callback failed after retries", {
		runId: run.id,
		callbackUrl: cb.callback_url,
	});
}
