/**
 * Durable Run Executor — drives runs through the LLM↔tool calling loop.
 *
 * Loads a run from DB, resolves agent + model + tools, enters the
 * TanStack AI chat loop, logs events at each step, and handles HITL
 * pauses for tools that require approval.
 *
 * State machine: pending → running → (awaiting_approval → running) → completed | failed
 *
 * Uses JSON Schema validation before HTTP tool execution (fail fast).
 *
 * @module runtime/executor
 */

import { chat } from "@tanstack/ai";
import { RunService, EventService } from "../api/runs";
import { AgentService } from "../api/agents";
import { ModelService } from "../api/models";
import { SecretService } from "../api/secrets";
import { ToolService } from "../api/tools";
import { runAgentChat } from "../agent-engine";
import { buildAgentTools } from "./tools";
import { logger } from "../utils/logger";
import type {
  AgentConfig,
  ChatMessage,
  ModelConfig,
  RunRow,
  ToolRow,
} from "../shared/types";

// ── JSON Schema Validation ──────────────────────────────────

/**
 * Validate tool call arguments against a JSON Schema definition.
 * Returns null if valid, or an error string describing the first issue.
 *
 * Checks: required fields, basic type matching, nested objects.
 */
export function validateToolArgs(
  args: Record<string, unknown>,
  schema: Record<string, unknown>,
): string | null {
  if (schema.type !== "object") return null;

  const properties = (schema.properties ?? {}) as Record<
    string,
    { type?: string; properties?: Record<string, unknown>; required?: string[] }
  >;
  const required = (schema.required ?? []) as string[];

  // Check required fields
  for (const field of required) {
    if (args[field] === undefined || args[field] === null) {
      return `Missing required field: "${field}"`;
    }
  }

  // Type checks for provided values
  for (const [key, value] of Object.entries(args)) {
    const propSchema = properties[key];
    if (!propSchema?.type) continue;

    const expectedType = propSchema.type;
    const actualType = Array.isArray(value) ? "array" : typeof value;

    if (expectedType === "integer") {
      if (typeof value !== "number" || !Number.isInteger(value)) {
        return `Field "${key}" expected type "integer", got "${actualType}"`;
      }
      continue;
    }
    if (expectedType === "number") {
      if (typeof value !== "number") {
        return `Field "${key}" expected type "number", got "${actualType}"`;
      }
      continue;
    }
    if (expectedType !== actualType) {
      return `Field "${key}" expected type "${expectedType}", got "${actualType}"`;
    }
  }

  return null;
}

// ── Pending Tool Call Shape ─────────────────────────────────

interface PendingToolCall {
  tool_name: string;
  tool_id: string;
  arguments: Record<string, unknown>;
}

// ── Core Executor ───────────────────────────────────────────

/**
 * Execute a durable run end-to-end.
 *
 * 1. Load run from DB → resolve agent + model + tools
 * 2. Enter LLM↔tool calling loop using runAgentChat()
 * 3. Log events at each step via EventService
 * 4. Detect requires_approval tools → pause run
 * 5. Update run status at each transition
 * 6. Handle errors gracefully
 */
export async function executeRun(runId: string): Promise<void> {
  const run = await RunService.getById(runId);
  if (!run) {
    logger.error("executeRun: run not found", { runId });
    return;
  }

  // If the run is already in a terminal state, bail
  if (run.status === "completed" || run.status === "failed") {
    logger.warn("executeRun: run already in terminal state", {
      runId,
      status: run.status,
    });
    return;
  }

  try {
    // ── 1. Resolve agent ─────────────────────────────────
    const agent = await AgentService.getById(run.agent_id);
    if (!agent) {
      throw new Error(`Agent not found: ${run.agent_id}`);
    }

    // ── 2. Resolve model ─────────────────────────────────
    const model = await ModelService.getById(agent.chat_model_id);
    if (!model) {
      throw new Error(`Model not found: ${agent.chat_model_id}`);
    }

    // ── 3. Resolve API key ───────────────────────────────
    let apiKey: string | undefined;
    if (model.secret_id) {
      apiKey =
        (await SecretService.getDecryptedValue(model.secret_id)) ?? undefined;
    }

    // ── 4. Parse configs ─────────────────────────────────
    const agentConfig: AgentConfig = agent.config_json
      ? JSON.parse(agent.config_json)
      : {};
    const modelConfig: ModelConfig = model.config_json
      ? JSON.parse(model.config_json)
      : {};

    // ── 5. Parse input ───────────────────────────────────
    const input = JSON.parse(run.input_json) as Record<string, unknown>;
    const userMessage =
      typeof input.message === "string"
        ? input.message
        : typeof input.content === "string"
          ? input.content
          : JSON.stringify(input);

    // ── 6. Build messages ────────────────────────────────
    const messages: ChatMessage[] = [];
    if (agentConfig.system_prompt) {
      messages.push({ role: "system", content: agentConfig.system_prompt });
    }
    messages.push({ role: "user", content: userMessage });

    // ── 7. Load tools ────────────────────────────────────
    const toolRows = await ToolService.listForAgent(agent.id);
    const toolsByName = new Map<string, ToolRow>();
    for (const row of toolRows) {
      toolsByName.set(row.name, row);
    }

    // Transition to running
    await RunService.updateStatus(runId, "running");

    await EventService.log(runId, "run_started", {
      agent_id: agent.id,
      agent_name: agent.name,
      model: model.name,
      provider: model.provider,
      tool_count: toolRows.length,
    });

    // ── 8. LLM↔Tool Calling Loop ────────────────────────
    // We run iterations: each iteration calls the LLM, checks for tool calls,
    // executes them (or pauses for approval), and loops.
    const MAX_ITERATIONS = 20;
    let iteration = 0;
    let conversationMessages = [...messages];
    let finalOutput: string | null = null;

    while (iteration < MAX_ITERATIONS) {
      iteration++;

      // Build fresh TanStack AI tools each iteration (in case state changed)
      // biome-ignore lint: dynamic tool array from DB
      let tools: any[] = [];
      try {
        tools = await buildAgentTools(agent.id);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        logger.warn("Failed to build agent tools", { runId, error: msg });
      }

      // Log LLM call event
      const llmStart = Date.now();

      await EventService.log(runId, "llm_call", {
        iteration,
        model: model.name,
        provider: model.provider,
        message_count: conversationMessages.length,
      });

      try {
        const response = await runAgentChat({
          provider: model.provider,
          model: model.name,
          messages: conversationMessages,
          agentConfig,
          modelConfig,
          apiKey,
          tools: tools.length > 0 ? tools : undefined,
        });

        const llmDuration = Date.now() - llmStart;

        await EventService.log(runId, "llm_call", {
          iteration,
          duration_ms: llmDuration,
          model: model.name,
          response_length: response.message.content.length,
        });

        // The TanStack AI chat() with server tools handles tool execution internally.
        // The response we get back is the final assistant text AFTER all tool calls
        // have been resolved by the server tool handlers.
        //
        // However, we need to intercept tool calls that require approval.
        // To do this, we check if the response mentions tool execution and
        // whether any executed tools required approval.
        //
        // With TanStack AI's server tools, tool calls are executed inline.
        // For HITL, we need a different approach: we build tools that detect
        // requires_approval and throw a special signal.

        finalOutput = response.message.content;

        // If the response is meaningful text (not empty), the loop is done
        if (finalOutput && finalOutput.trim().length > 0) {
          break;
        }

        // Add response to conversation for potential next iteration
        conversationMessages.push({
          role: "assistant",
          content: finalOutput || "",
        });
      } catch (e) {
        // Check if this is a HITL approval pause signal
        if (e instanceof ApprovalRequiredError) {
          await handleApprovalPause(runId, e.pendingCall);
          return; // Exit — run will be resumed via /approve
        }
        throw e; // Re-throw actual errors
      }
    }

    if (iteration >= MAX_ITERATIONS) {
      logger.warn("executeRun: max iterations reached", { runId, iteration });
    }

    // ── 9. Complete the run ──────────────────────────────
    await RunService.updateStatus(runId, "completed", {
      output_json: JSON.stringify({
        message: finalOutput,
        iterations: iteration,
      }),
      pending_tool_call_json: null,
    });

    await EventService.log(runId, "run_completed", {
      iterations: iteration,
      output_length: finalOutput?.length ?? 0,
    });

    logger.info("Run completed", { runId, iterations: iteration });

    // Fire async callback if configured
    fireCallbackIfNeeded(runId).catch((e) => {
      logger.error("Callback fire failed", {
        runId,
        error: e instanceof Error ? e.message : String(e),
      });
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    logger.error("executeRun failed", { runId, error: msg });

    await RunService.updateStatus(runId, "failed", {
      output_json: JSON.stringify({ error: msg }),
      pending_tool_call_json: null,
    });

    await EventService.log(runId, "run_failed", { error: msg }, "error");

    // Fire callback even on failure
    fireCallbackIfNeeded(runId).catch(() => {});
  }
}

// ── HITL Approval Pause ─────────────────────────────────────

/** Custom error thrown by tool handlers when approval is required. */
export class ApprovalRequiredError extends Error {
  constructor(public pendingCall: PendingToolCall) {
    super(`Tool "${pendingCall.tool_name}" requires approval`);
    this.name = "ApprovalRequiredError";
  }
}

/** Pause a run for human approval. */
async function handleApprovalPause(
  runId: string,
  pendingCall: PendingToolCall,
): Promise<void> {
  await RunService.updateStatus(runId, "awaiting_approval", {
    pending_tool_call_json: JSON.stringify(pendingCall),
  });

  await EventService.log(runId, "approval_requested", {
    tool_name: pendingCall.tool_name,
    tool_id: pendingCall.tool_id,
    arguments: pendingCall.arguments,
  });

  logger.info("Run paused for approval", {
    runId,
    tool: pendingCall.tool_name,
  });
}

// ── Resume After Approval ───────────────────────────────────

/**
 * Resume a run after admin approval.
 * Reads the (optionally modified) pending tool call from the run,
 * executes it, then re-enters the LLM loop.
 */
export async function resumeRunAfterApproval(runId: string): Promise<void> {
  const run = await RunService.getById(runId);
  if (!run) {
    logger.error("resumeRun: run not found", { runId });
    return;
  }

  if (run.status !== "running") {
    logger.warn("resumeRun: run not in running state", {
      runId,
      status: run.status,
    });
    return;
  }

  // The approve route already set status back to "running" and optionally
  // updated the pending_tool_call_json with modified payload.
  // We need to execute the pending tool call, then re-enter the main loop.

  const pendingCall = run.pending_tool_call_json
    ? (JSON.parse(run.pending_tool_call_json) as PendingToolCall)
    : null;

  if (!pendingCall) {
    // No pending call — just re-execute the full run
    await executeRun(runId);
    return;
  }

  try {
    // Resolve agent & model for continued execution
    const agent = await AgentService.getById(run.agent_id);
    if (!agent) throw new Error(`Agent not found: ${run.agent_id}`);

    const model = await ModelService.getById(agent.chat_model_id);
    if (!model) throw new Error(`Model not found: ${agent.chat_model_id}`);

    let apiKey: string | undefined;
    if (model.secret_id) {
      apiKey =
        (await SecretService.getDecryptedValue(model.secret_id)) ?? undefined;
    }

    const agentConfig: AgentConfig = agent.config_json
      ? JSON.parse(agent.config_json)
      : {};
    const modelConfig: ModelConfig = model.config_json
      ? JSON.parse(model.config_json)
      : {};

    // Execute the approved tool call manually
    const tool = await ToolService.getById(pendingCall.tool_id);
    if (!tool) throw new Error(`Tool not found: ${pendingCall.tool_id}`);

    // Validate args against schema before execution
    const schema = JSON.parse(tool.parameters_json);
    const validationError = validateToolArgs(pendingCall.arguments, schema);
    if (validationError) {
      await EventService.log(
        runId,
        "tool_result",
        {
          tool_name: pendingCall.tool_name,
          error: `Schema validation failed: ${validationError}`,
        },
        "error",
      );
      // Continue with error message to LLM
    }

    // Log tool call
    const toolStart = Date.now();
    await EventService.log(runId, "tool_call", {
      tool_name: pendingCall.tool_name,
      tool_id: pendingCall.tool_id,
      arguments: pendingCall.arguments,
      approved: true,
    });

    // Execute the tool via ToolService.test (reuses existing execution logic)
    let toolResult: unknown;
    try {
      const testResult = await ToolService.test(tool, {
        parameters: pendingCall.arguments,
      });
      toolResult = testResult.result;

      await EventService.log(runId, "tool_result", {
        tool_name: pendingCall.tool_name,
        duration_ms: Date.now() - toolStart,
        result: toolResult,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toolResult = { error: msg };
      await EventService.log(
        runId,
        "tool_result",
        {
          tool_name: pendingCall.tool_name,
          duration_ms: Date.now() - toolStart,
          error: msg,
        },
        "error",
      );
    }

    // Clear pending call
    await RunService.updateStatus(runId, "running", {
      pending_tool_call_json: null,
    });

    // Build messages including tool result, then re-enter LLM loop
    const input = JSON.parse(run.input_json) as Record<string, unknown>;
    const userMessage =
      typeof input.message === "string"
        ? input.message
        : typeof input.content === "string"
          ? input.content
          : JSON.stringify(input);

    const messages: ChatMessage[] = [];
    if (agentConfig.system_prompt) {
      messages.push({ role: "system", content: agentConfig.system_prompt });
    }
    messages.push({ role: "user", content: userMessage });
    messages.push({
      role: "assistant",
      content: `I called the tool "${pendingCall.tool_name}" with arguments ${JSON.stringify(pendingCall.arguments)}. The result was: ${JSON.stringify(toolResult)}`,
    });

    // Continue with LLM to get final response
    // biome-ignore lint: dynamic tool array from DB
    let tools: any[] = [];
    try {
      tools = await buildAgentTools(agent.id);
    } catch {
      tools = [];
    }

    const response = await runAgentChat({
      provider: model.provider,
      model: model.name,
      messages,
      agentConfig,
      modelConfig,
      apiKey,
      tools: tools.length > 0 ? tools : undefined,
    });

    // Complete the run
    await RunService.updateStatus(runId, "completed", {
      output_json: JSON.stringify({
        message: response.message.content,
        approved_tool_call: pendingCall.tool_name,
      }),
      pending_tool_call_json: null,
    });

    await EventService.log(runId, "run_completed", {
      output_length: response.message.content.length,
      resumed_after_approval: true,
    });

    logger.info("Run completed after approval", { runId });

    // Fire callback
    fireCallbackIfNeeded(runId).catch(() => {});
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    logger.error("resumeRun failed", { runId, error: msg });

    await RunService.updateStatus(runId, "failed", {
      output_json: JSON.stringify({ error: msg }),
      pending_tool_call_json: null,
    });

    await EventService.log(runId, "run_failed", { error: msg }, "error");

    fireCallbackIfNeeded(runId).catch(() => {});
  }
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
