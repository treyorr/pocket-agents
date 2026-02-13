/**
 * Agent resolution pipeline — shared by chat and run endpoints.
 *
 * Loads agent from DB, resolves model + provider key + adapter + tools + RAG context.
 * Both POST /api/agents/:id/chat and POST /api/agents/:id/runs call this
 * before invoking TanStack AI's chat().
 *
 * @module runtime/resolve
 */

import type { chat } from "@tanstack/ai";
import { buildModelOptions, resolveAdapter } from "../agent-engine";
import { AgentService, syncSearchMemoryTool } from "../api/agents";
import { ModelService } from "../api/models";
import { ProviderKeyService } from "../api/provider-keys";
import type { AgentConfig, ModelConfig } from "../shared/types";
import { logger } from "../utils/logger";
import { buildRagContext } from "./rag";
import { buildAgentTools } from "./tools";

type ChatOptions = Parameters<typeof chat>[0];

export interface ResolvedAgent {
	adapter: ChatOptions["adapter"];
	systemPrompts: string[];
	tools: ChatOptions["tools"];
	agentConfig: AgentConfig;
	modelOptions: ChatOptions["modelOptions"];
}

/**
 * Resolve everything needed to call chat() for a given agent.
 *
 * @param agentId - The agent to resolve
 * @param lastUserMessage - Last user message text (used for passive RAG injection)
 */
export async function resolveAgent(
	agentId: string,
	lastUserMessage?: string,
): Promise<ResolvedAgent> {
	// 1. Load agent
	const agent = await AgentService.getById(agentId);
	if (!agent) throw new Error(`Agent not found: ${agentId}`);

	// 2. Resolve model + provider key
	const model = await ModelService.getById(agent.chat_model_id);
	if (!model) throw new Error(`Model not found: ${agent.chat_model_id}`);

	let apiKey: string | undefined;
	if (model.provider_key_id) {
		apiKey =
			(await ProviderKeyService.getDecryptedValue(model.provider_key_id)) ??
			undefined;
	}

	// 3. Parse configs
	const agentConfig: AgentConfig = agent.config_json
		? JSON.parse(agent.config_json)
		: {};
	const modelConfig: ModelConfig = model.config_json
		? JSON.parse(model.config_json)
		: {};

	// 4. Build adapter
	const adapter = resolveAdapter(
		model.provider,
		model.name,
		apiKey,
		modelConfig,
	);

	// 5. Build model options (temperature, max_tokens, etc.)
	const modelOptions = buildModelOptions(model.provider, agentConfig);

	// 6. Lazy-sync search_memory tool if agent has a knowledge collection
	if (agent.knowledge_collection_id) {
		try {
			await syncSearchMemoryTool(agentId, agent.knowledge_collection_id);
		} catch (e) {
			logger.warn("Lazy sync of search_memory failed", {
				agentId,
				error: e instanceof Error ? e.message : String(e),
			});
		}
	}

	// 7. Build server tools from DB
	// biome-ignore lint/suspicious/noExplicitAny: dynamic tool array from DB
	let tools: any[] = [];
	try {
		tools = await buildAgentTools(agentId, agent.knowledge_collection_id);
	} catch (e) {
		logger.warn("Failed to build agent tools, proceeding without", {
			agentId,
			error: e instanceof Error ? e.message : String(e),
		});
	}

	// 8. Build RAG context (passive injection)
	const ragContext = await buildRagContext(agent, lastUserMessage);

	// 9. Assemble system prompts
	const systemPrompts: string[] = [];
	if (agentConfig.system_prompt) {
		systemPrompts.push(agentConfig.system_prompt);
	}
	// When the agent has tools, instruct the LLM to use tool result data
	// directly instead of describing the JSON structure.
	if (tools.length > 0) {
		systemPrompts.push(
			"When a tool returns data, answer the user's question using the actual values from the result. Do not describe the data structure, keys, or JSON format. Be concise and helpful.",
		);
	}
	if (ragContext) systemPrompts.push(ragContext);

	logger.debug("Agent resolved", {
		agentId,
		model: model.name,
		provider: model.provider,
		toolCount: tools.length,
		hasRagContext: Boolean(ragContext),
	});

	return {
		adapter,
		systemPrompts,
		tools: tools.length > 0 ? tools : undefined,
		agentConfig,
		modelOptions,
	};
}
