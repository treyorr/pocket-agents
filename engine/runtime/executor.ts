/**
 * Durable Run Executor — AI SDK callback-based event logger.
 *
 * Provides callback factories for Vercel AI SDK's `streamText()` that
 * log run lifecycle events to the DB. Each callback maps AI SDK signals
 * (onStepFinish, onFinish, etc.) to our own event schema in the events table.
 *
 * @module runtime/executor
 */

import type { StepResult, Tool } from "ai";
import { RunService } from "../api/runs";
import type { RunRow } from "../shared/types";
import { logger } from "../utils/logger";

// ── Event Types ─────────────────────────────────────────────

/**
 * Platform event types logged to the events table.
 * Platform-specific event types for the run event timeline.
 */
export type PlatformEventType =
	| "RUN_STARTED"
	| "TEXT_MESSAGE_START"
	| "TEXT_MESSAGE_CONTENT"
	| "TEXT_MESSAGE_END"
	| "TOOL_CALL_START"
	| "TOOL_CALL_RESULT"
	| "STEP_FINISHED"
	| "RUN_FINISHED"
	| "RUN_ERROR";

export interface PlatformEvent {
	type: PlatformEventType;
	timestamp: number;
	data?: Record<string, unknown>;
}

// ── Maximum buffer size before an automatic flush ───────────
const BATCH_FLUSH_SIZE = 10;

// ── Event Buffer ────────────────────────────────────────────

/**
 * Creates a buffered event logger for a given run.
 * Events are batched and flushed either when the buffer reaches
 * BATCH_FLUSH_SIZE or when a significant event occurs.
 */
function createEventBuffer(runId: string) {
	const buffer: PlatformEvent[] = [];

	const SIGNIFICANT_EVENTS = new Set<PlatformEventType>([
		"RUN_STARTED",
		"RUN_FINISHED",
		"RUN_ERROR",
		"TOOL_CALL_RESULT",
	]);

	async function push(event: PlatformEvent): Promise<void> {
		buffer.push(event);
		if (
			SIGNIFICANT_EVENTS.has(event.type) ||
			buffer.length >= BATCH_FLUSH_SIZE
		) {
			await flush();
		}
	}

	async function flush(): Promise<void> {
		if (buffer.length === 0) return;
		const events = buffer.splice(0);

		const { db } = await import("../db");
		await db.batch(
			events.map((event) => ({
				sql: "INSERT INTO events (run_id, type, payload_json, created_at) VALUES (?, ?, ?, ?)",
				args: [runId, event.type, JSON.stringify(event), event.timestamp],
			})),
			"write",
		);
	}

	return { push, flush };
}

// ── AI SDK Callback Factories ───────────────────────────────

export interface RunCallbackOptions {
	runId: string;
	/** Optional: called when the run finishes (success or failure). */
	onRunEnd?: (run: RunRow) => void;
}

/**
 * Creates AI SDK `streamText()` callbacks that log events for a durable run.
 *
 * Usage:
 * ```ts
 * const callbacks = createRunCallbacks({ runId });
 * const result = streamText({
 *   model,
 *   messages,
 *   tools,
 *   ...callbacks,
 * });
 * ```
 */
export function createRunCallbacks(opts: RunCallbackOptions) {
	const { runId } = opts;
	const eventBuffer = createEventBuffer(runId);
	let stepIndex = 0;

	// Log run started immediately
	const startPromise = (async () => {
		await RunService.updateStatus(runId, "running");
		await eventBuffer.push({
			type: "RUN_STARTED",
			timestamp: Date.now(),
			data: { runId },
		});
	})();

	return {
		/**
		 * Called after each step (text generation or tool call round) completes.
		 */
		onStepFinish: async (step: StepResult<Record<string, Tool>>) => {
			// Ensure start event is logged first
			await startPromise;

			// Log text content if present
			if (step.text) {
				await eventBuffer.push({
					type: "TEXT_MESSAGE_CONTENT",
					timestamp: Date.now(),
					data: {
						stepIndex,
						text: step.text,
					},
				});
			}

			// Log tool calls if present
			if (step.toolCalls && step.toolCalls.length > 0) {
				for (const tc of step.toolCalls) {
					await eventBuffer.push({
						type: "TOOL_CALL_START",
						timestamp: Date.now(),
						data: {
							stepIndex,
							toolCallId: tc.toolCallId,
							toolName: tc.toolName,
							args: tc.args,
						},
					});
				}
			}

			// Log tool results if present
			if (step.toolResults && step.toolResults.length > 0) {
				const toolResults = step.toolResults as Array<{
					toolCallId: string;
					toolName: string;
					result: unknown;
				}>;
				for (const tr of toolResults) {
					await eventBuffer.push({
						type: "TOOL_CALL_RESULT",
						timestamp: Date.now(),
						data: {
							stepIndex,
							toolCallId: tr.toolCallId,
							toolName: tr.toolName,
							result: tr.result,
						},
					});
				}
			}

			await eventBuffer.push({
				type: "STEP_FINISHED",
				timestamp: Date.now(),
				data: {
					stepIndex,
					finishReason: step.finishReason,
					usage: step.usage,
				},
			});

			stepIndex++;
		},

		/**
		 * Called when the entire streamText operation completes.
		 */
		onFinish: async (result: {
			text: string;
			finishReason: string;
			usage: {
				promptTokens: number;
				completionTokens: number;
				totalTokens: number;
			};
		}) => {
			await startPromise;

			await eventBuffer.push({
				type: "RUN_FINISHED",
				timestamp: Date.now(),
				data: {
					finishReason: result.finishReason,
					text: result.text?.slice(0, 1000), // Truncate for storage
					usage: result.usage,
				},
			});

			await eventBuffer.flush();

			// Update run status and store token usage
			await RunService.updateStatus(runId, "completed", {
				output_json: JSON.stringify({
					text: result.text,
					finishReason: result.finishReason,
				}),
				pending_tool_call_json: null,
				tokens_prompt: Number.isFinite(result.usage?.promptTokens)
					? result.usage.promptTokens
					: 0,
				tokens_completion: Number.isFinite(result.usage?.completionTokens)
					? result.usage.completionTokens
					: 0,
				tokens_total: Number.isFinite(result.usage?.totalTokens)
					? result.usage.totalTokens
					: 0,
			});

			logger.info("Run completed", { runId, usage: result.usage });

			fireCallbackIfNeeded(runId).catch((e) => {
				logger.error("Callback fire failed", {
					runId,
					error: e instanceof Error ? e.message : String(e),
				});
			});

			if (opts.onRunEnd) {
				const run = await RunService.getById(runId);
				if (run) opts.onRunEnd(run);
			}
		},
	};
}

/**
 * Mark a run as failed and log the error event.
 * Call this in the catch block when streamText throws.
 */
export async function markRunFailed(
	runId: string,
	error: unknown,
): Promise<void> {
	const msg = error instanceof Error ? error.message : String(error);

	const eventBuffer = createEventBuffer(runId);
	await eventBuffer.push({
		type: "RUN_ERROR",
		timestamp: Date.now(),
		data: { error: msg },
	});
	await eventBuffer.flush();

	await RunService.updateStatus(runId, "failed", {
		output_json: JSON.stringify({ error: msg }),
		pending_tool_call_json: null,
	});
	logger.error("Run failed", { runId, error: msg });

	fireCallbackIfNeeded(runId).catch(() => {});
}

// ── Async Callback Support ──────────────────────────────────

/**
 * Fire async callback if a run_callbacks record exists for this run.
 * Implements exponential backoff with max 3 retries.
 */
async function fireCallbackIfNeeded(runId: string): Promise<void> {
	const { db } = await import("../db");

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
			const delay = 1000 * 2 ** (attempt - 1);
			await new Promise((resolve) => setTimeout(resolve, delay));
		}
	}

	await db.execute({
		sql: "UPDATE run_callbacks SET status = 'failed', error_message = 'Max retries exhausted', completed_at = ? WHERE id = ?",
		args: [Date.now(), cb.id],
	});
	logger.error("Callback failed after retries", {
		runId: run.id,
		callbackUrl: cb.callback_url,
	});
}
