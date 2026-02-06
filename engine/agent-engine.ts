/**
 * Agent Engine — TanStack AI powered chat execution.
 *
 * This is an internal implementation detail that maps PocketAgent's
 * models, secrets, and configs to TanStack AI adapters. It keeps the
 * public API and DB schema stable while simplifying agent workflows.
 */

import { chat } from "@tanstack/ai";
import { anthropicText, createAnthropicChat } from "@tanstack/ai-anthropic";
import { createGeminiChat, geminiText } from "@tanstack/ai-gemini";
import { createOllamaChat, ollamaText } from "@tanstack/ai-ollama";
import { createOpenaiChat, openaiText } from "@tanstack/ai-openai";
import type { AgentConfig, ChatMessage, ChatResponse, ModelConfig } from "./shared/types";

const OPENAI_COMPATIBLE_BASE_URLS: Record<string, string> = {
	openai: "https://api.openai.com/v1",
	groq: "https://api.groq.com/openai/v1",
	together: "https://api.together.xyz/v1",
};

const ANTHROPIC_DEFAULT_BASE_URL = "https://api.anthropic.com";
const GEMINI_DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
const OLLAMA_DEFAULT_HOST = "http://localhost:11434";

type ChatOptions = Parameters<typeof chat>[0];
type ChatAdapter = ChatOptions["adapter"];
type ChatTools = ChatOptions["tools"];
type ChatModelOptions = ChatOptions["modelOptions"];

export interface RunAgentChatParams {
	provider: string;
	model: string;
	messages: ChatMessage[];
	agentConfig: AgentConfig;
	modelConfig: ModelConfig;
	apiKey?: string;
	tools?: ChatTools;
}

export async function runAgentChat(
	params: RunAgentChatParams,
): Promise<ChatResponse> {
	const adapter = resolveAdapter(params);
	const systemPrompts = params.agentConfig.system_prompt
		? [params.agentConfig.system_prompt]
		: undefined;
	const modelOptions = buildModelOptions(
		params.provider,
		params.agentConfig,
	);

	const responseText = await chat({
		adapter,
		messages: params.messages,
		systemPrompts,
		modelOptions,
		tools: params.tools,
		stream: false,
	});

	return {
		message: {
			role: "assistant",
			content: responseText,
		},
		model: params.model,
	};
}

function resolveAdapter(params: RunAgentChatParams): ChatAdapter {
	const baseUrl = params.modelConfig.base_url;

	switch (params.provider) {
		case "openai":
		case "groq":
		case "together": {
			const resolvedBaseUrl = baseUrl ?? OPENAI_COMPATIBLE_BASE_URLS[params.provider];
			if (params.provider === "openai" && !params.apiKey && !baseUrl) {
				return openaiText(params.model);
			}
			if (!params.apiKey) {
				throw new Error(
					`Missing API key for provider "${params.provider}". ` +
						"Attach a secret to the model or set environment variables.",
				);
			}
			const adapter = createOpenaiChat(params.apiKey, {
				baseURL: resolvedBaseUrl,
			});
			return adapter(params.model);
		}
		case "anthropic": {
			if (!params.apiKey && !baseUrl) {
				return anthropicText(params.model);
			}
			if (!params.apiKey) {
				throw new Error(
					"Missing API key for provider \"anthropic\". " +
						"Attach a secret to the model or set environment variables.",
				);
			}
			const adapter = createAnthropicChat(params.apiKey, {
				baseURL: baseUrl ?? ANTHROPIC_DEFAULT_BASE_URL,
			});
			return adapter(params.model);
		}
		case "google": {
			if (!params.apiKey && !baseUrl) {
				return geminiText(params.model);
			}
			if (!params.apiKey) {
				throw new Error(
					"Missing API key for provider \"google\". " +
						"Attach a secret to the model or set environment variables.",
				);
			}
			const adapter = createGeminiChat(params.apiKey, {
				baseURL: baseUrl ?? GEMINI_DEFAULT_BASE_URL,
			});
			return adapter(params.model);
		}
		case "ollama": {
			if (!baseUrl) {
				return ollamaText(params.model);
			}
			const adapter = createOllamaChat(baseUrl ?? OLLAMA_DEFAULT_HOST);
			return adapter(params.model);
		}
		default:
			throw new Error(`Unsupported provider: ${params.provider}`);
	}
}

function buildModelOptions(
	provider: string,
	config: AgentConfig,
): ChatModelOptions {
	const temperature = config.temperature;
	const maxTokens = config.max_tokens;
	const topP = config.top_p;

	if (
		temperature === undefined &&
		maxTokens === undefined &&
		topP === undefined
	) {
		return undefined;
	}

	switch (provider) {
		case "google":
			return compactModelOptions({
				temperature,
				maxOutputTokens: maxTokens,
				topP,
			});
		case "ollama":
			return compactModelOptions({
				temperature,
				num_predict: maxTokens,
				top_p: topP,
			});
		case "anthropic":
		case "openai":
		case "groq":
		case "together":
		default:
			return compactModelOptions({
				temperature,
				max_tokens: maxTokens,
				top_p: topP,
			});
	}
}

function compactModelOptions(
	options: Record<string, unknown>,
): ChatModelOptions {
	const entries = Object.entries(options).filter(([, value]) => value !== undefined);
	if (entries.length === 0) return undefined;
	return Object.fromEntries(entries) as ChatModelOptions;
}
