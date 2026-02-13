import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { AgentService, syncSearchMemoryTool } from "../api/agents";
import { ModelService } from "../api/models";
import { ProviderKeyService } from "../api/provider-keys";
import type { AgentConfig, ModelConfig } from "../shared/types";
import { logger } from "../utils/logger";
import { buildRagContext } from "./rag";
import { buildAgentTools } from "./tools";

export interface ResolvedAgent {
	model: LanguageModel;
	systemPrompts: string[];
	tools: Record<string, any>;
	agentConfig: AgentConfig;
}

/**
 * Resolve everything needed to call streamText() for a given agent.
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
	if (!agent) throw new Error(`Agent not found: ${agentId} `);

	// 2. Resolve model + provider key
	const modelRow = await ModelService.getById(agent.chat_model_id);
	if (!modelRow) throw new Error(`Model not found: ${agent.chat_model_id} `);

	let apiKey: string | undefined;
	if (modelRow.provider_key_id) {
		apiKey =
			(await ProviderKeyService.getDecryptedValue(modelRow.provider_key_id)) ??
			undefined;
	}

	// 3. Parse configs
	const agentConfig: AgentConfig = agent.config_json
		? JSON.parse(agent.config_json)
		: {};
	const modelConfig: ModelConfig = modelRow.config_json
		? JSON.parse(modelRow.config_json)
		: {};

	// 4. Resolve Vercel AI SDK Model
	let model: LanguageModel;
	const modelName = modelRow.name;

	switch (modelRow.provider) {
		case "openai": {
			const openai = createOpenAI({
				apiKey: apiKey,
				baseURL: modelConfig.base_url,
			});
			model = openai(modelName);
			break;
		}
		case "anthropic": {
			// Anthropic provider handles env vars automatically if key is not passed,
			// but we prefer explicit key if available.
			if (apiKey) {
				process.env.ANTHROPIC_API_KEY = apiKey;
			}
			model = anthropic(modelName);
			break;
		}
		case "google": {
			if (apiKey) {
				process.env.GOOGLE_GENERATIVE_AI_API_KEY = apiKey;
			}
			model = google(modelName);
			break;
		}
		case "groq": {
			// Groq checks OpenAI compatibility
			const groq = createOpenAI({
				baseURL: "https://api.groq.com/openai/v1",
				apiKey: apiKey,
			});
			model = groq(modelName);
			break;
		}
		case "ollama": {
			// Ollama typically uses OpenAI compatible endpoint or dedicated provider
			// For now, assume OpenAI compatible at localhost:11434 if not configured
			const ollama = createOpenAI({
				baseURL: modelConfig.base_url ?? "http://localhost:11434/v1",
				apiKey: "ollama", // dummy key
			});
			model = ollama(modelName);
			break;
		}
		default:
			throw new Error(`Unsupported provider: ${modelRow.provider} `);
	}

	// 5. Lazy-sync search_memory tool if agent has a knowledge collection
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

	// 6. Build tools (Vercel Core Tool dictionary)
	let tools: Record<string, any> = {};
	try {
		tools = await buildAgentTools(agentId, agent.knowledge_collection_id);
	} catch (e) {
		logger.warn("Failed to build agent tools, proceeding without", {
			agentId,
			error: e instanceof Error ? e.message : String(e),
		});
	}

	// 7. Build RAG context (passive injection)
	const ragContext = await buildRagContext(agent, lastUserMessage);

	// 8. Assemble system prompts
	const systemPrompts: string[] = [];
	if (agentConfig.system_prompt) {
		systemPrompts.push(agentConfig.system_prompt);
	}
	if (Object.keys(tools).length > 0) {
		systemPrompts.push(
			"When a tool returns data, answer the user's question using the actual values from the result. Do not describe the data structure, keys, or JSON format. Be concise and helpful.",
		);
	}
	if (ragContext) systemPrompts.push(ragContext);

	logger.debug("Agent resolved", {
		agentId,
		model: modelRow.name,
		provider: modelRow.provider,
		toolCount: Object.keys(tools).length,
		hasRagContext: Boolean(ragContext),
	});

	return {
		model,
		systemPrompts,
		tools,
		agentConfig,
	};
}
