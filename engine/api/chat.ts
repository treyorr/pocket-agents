/**
 * Chat API — ephemeral conversations with agents.
 *
 * POST /api/agents/:id/chat
 *
 * This is a debug/quick-access endpoint. Messages are NOT persisted —
 * the caller sends the full conversation history each time, and gets
 * back the assistant's response. Perfect for the UI chat widget.
 *
 * For durable, logged runs use POST /api/agents/:id/runs (future).
 */

import { runAgentChat } from "../agent-engine";
import { buildAgentTools, ToolCallTracker } from "../runtime/tools";
import type {
	AgentConfig,
	ChatMessage,
	ChatRequest,
	ModelConfig,
} from "../shared/types";
import { logger } from "../utils/logger";
import { syncSearchMemoryTool } from "./agents";
import { AgentService } from "./agents";
import { ModelService } from "./models";
import { SecretService } from "./secrets";

/** POST /api/agents/:id/chat — ephemeral LLM conversation */
export async function chat(
	req: Request,
	params: { id: string },
): Promise<Response> {
	logger.debug("Chat request received", { agentId: params.id });

	// 1. Resolve agent
	const agent = await AgentService.getById(params.id);
	if (!agent) {
		logger.warn("Chat failed: agent not found", { agentId: params.id });
		return Response.json({ error: "Agent not found" }, { status: 404 });
	}

	// 2. Parse request body
	const body = (await req.json()) as ChatRequest;
	if (
		!body.messages ||
		!Array.isArray(body.messages) ||
		body.messages.length === 0
	) {
		logger.warn("Chat failed: invalid messages payload", {
			agentId: params.id,
		});
		return Response.json(
			{ error: "messages is required and must be a non-empty array" },
			{ status: 400 },
		);
	}

	// 3. Resolve model
	const model = await ModelService.getById(agent.chat_model_id);
	if (!model) {
		logger.error("Chat failed: agent's model not found", {
			agentId: params.id,
			modelId: agent.chat_model_id,
		});
		return Response.json(
			{ error: `Agent's chat model not found: ${agent.chat_model_id}` },
			{ status: 500 },
		);
	}

	// 4. Resolve API key from model's linked secret
	let apiKey: string | undefined;
	if (model.secret_id) {
		apiKey =
			(await SecretService.getDecryptedValue(model.secret_id)) ?? undefined;
	}
	const envKey = resolveProviderEnvKey(model.provider);
	const hasEnvKey = envKey ? Boolean(process.env[envKey]) : false;
	const requiresKey = providerRequiresKey(model.provider);
	if (requiresKey && !apiKey && !hasEnvKey) {
		logger.warn("Chat failed: missing API key", {
			agentId: params.id,
			provider: model.provider,
			model: model.name,
			secretId: model.secret_id,
		});
		return Response.json(
			{
				error:
					"Missing API key. Attach a secret to this model or set the provider env var.",
				provider: model.provider,
				expectedEnvVar: envKey ?? null,
			},
			{ status: 400 },
		);
	}

	logger.debug("Chat resolving LLM call", {
		agentId: params.id,
		model: model.name,
		provider: model.provider,
		messageCount: body.messages.length,
	});

	// 5. Build message list — prepend system prompt if configured
	const agentConfig: AgentConfig = agent.config_json
		? JSON.parse(agent.config_json)
		: {};
	const modelConfig: ModelConfig = model.config_json
		? JSON.parse(model.config_json)
		: {};

	const messages: ChatMessage[] = [];
	if (agentConfig.system_prompt) {
		messages.push({ role: "system", content: agentConfig.system_prompt });
	}
	messages.push(...body.messages);

	// 6. Lazy-sync: ensure search_memory is attached for existing agents
	//    (one-time catch-up for agents created before auto-attachment code)
	if (agent.knowledge_collection_id) {
		try {
			await syncSearchMemoryTool(params.id, agent.knowledge_collection_id);
		} catch (e) {
			logger.warn("Lazy sync of search_memory failed", {
				agentId: params.id,
				error: e instanceof Error ? e.message : String(e),
			});
		}
	}

	// 7. Resolve agent's attached tools → TanStack AI server tools
	const tracker = new ToolCallTracker();
	// biome-ignore lint: dynamic tool array from DB
	let tools: any[] = [];
	try {
		tools = await buildAgentTools(params.id, agent.knowledge_collection_id, tracker);
		if (tools.length > 0) {
			logger.debug("Chat loaded agent tools", {
				agentId: params.id,
				toolCount: tools.length,
			});
		}
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		logger.warn("Failed to load agent tools, proceeding without", {
			agentId: params.id,
			error: msg,
		});
		tools = [];
	}

	// 8. Call LLM via TanStack AI (with tools if available)
	try {
		const response = await runAgentChat({
			provider: model.provider,
			model: model.name,
			messages,
			agentConfig,
			modelConfig,
			apiKey,
			tools: tools.length > 0 ? tools : undefined,
			trackedToolCalls: tracker.getCalls(),
		});

		// Re-capture calls after LLM execution (tracker mutates during chat)
		response.toolCalls = tracker.getCalls();

		logger.info("Chat completed", {
			agentId: params.id,
			model: model.name,
			provider: model.provider,
			toolsAvailable: tools.length,
			toolCallsMade: response.toolCalls?.length ?? 0,
		});
		return Response.json(response);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		logger.error("Chat LLM call failed", {
			agentId: params.id,
			model: model.name,
			provider: model.provider,
			error: msg,
		});
		return Response.json({ error: msg }, { status: 502 });
	}
}

function providerRequiresKey(provider: string): boolean {
	switch (provider) {
		case "ollama":
			return false;
		case "openai":
		case "anthropic":
		case "google":
		case "groq":
		case "together":
			return true;
		default:
			return true;
	}
}

function resolveProviderEnvKey(provider: string): string | null {
	switch (provider) {
		case "openai":
			return "OPENAI_API_KEY";
		case "anthropic":
			return "ANTHROPIC_API_KEY";
		case "google":
			return "GEMINI_API_KEY";
		case "groq":
			return "GROQ_API_KEY";
		case "together":
			return "TOGETHER_API_KEY";
		default:
			return null;
	}
}
