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
import type {
	AgentConfig,
	ChatMessage,
	ChatResponse,
	ModelConfig,
} from "./shared/types";
import type { TrackedToolCall } from "./runtime/tools";

/** Provider base URL registry — single source of truth for default endpoints. */
const PROVIDER_BASE_URLS: Record<string, string> = {
	openai: "https://api.openai.com/v1",
	groq: "https://api.groq.com/openai/v1",
	together: "https://api.together.xyz/v1",
	anthropic: "https://api.anthropic.com",
	google: "https://generativelanguage.googleapis.com/v1beta",
	ollama: "http://localhost:11434",
};

/** Providers that use OpenAI-compatible API shape. */
const OPENAI_COMPATIBLE_PROVIDERS = new Set(["openai", "groq", "together"]);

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
	trackedToolCalls?: TrackedToolCall[];
}

export async function runAgentChat(
	params: RunAgentChatParams,
): Promise<ChatResponse> {
	const adapter = resolveAdapter(params);
	const systemPrompts = params.agentConfig.system_prompt
		? [params.agentConfig.system_prompt]
		: undefined;
	const modelOptions = buildModelOptions(params.provider, params.agentConfig);

	const responseText = await chat({
		adapter,
		// biome-ignore lint: suspicious/noExplicitAny
		messages: params.messages as any,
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
		toolCalls: params.trackedToolCalls,
	};
}

/**
 * Resolve the TanStack AI adapter for a given provider + model.
 *
 * The `as any` casts on model names are unavoidable: TanStack AI adapters
 * use branded string literals for known models, but PocketAgent stores
 * model names dynamically in the DB. The casts are isolated here so
 * every other module stays strictly typed.
 */
function resolveAdapter(params: RunAgentChatParams): ChatAdapter {
	const baseUrl = params.modelConfig.base_url;
	// biome-ignore lint/suspicious/noExplicitAny: TanStack AI expects branded model-name literals; dynamic DB names require cast
	const model = params.model as any;

	if (OPENAI_COMPATIBLE_PROVIDERS.has(params.provider)) {
		const resolvedBaseUrl = baseUrl ?? PROVIDER_BASE_URLS[params.provider];
		if (params.provider === "openai" && !params.apiKey && !baseUrl) {
			return openaiText(model);
		}
		if (!params.apiKey) {
			throw new Error(
				`Missing API key for provider "${params.provider}". ` +
				"Attach a secret to the model or set environment variables.",
			);
		}
		return createOpenaiChat(model, params.apiKey, {
			baseURL: resolvedBaseUrl,
		});
	}

	switch (params.provider) {
		case "anthropic": {
			if (!params.apiKey && !baseUrl) return anthropicText(model);
			if (!params.apiKey) {
				throw new Error(
					'Missing API key for provider "anthropic". ' +
					"Attach a secret to the model or set environment variables.",
				);
			}
			return createAnthropicChat(model, params.apiKey, {
				baseURL: baseUrl ?? PROVIDER_BASE_URLS.anthropic,
			});
		}
		case "google": {
			if (!params.apiKey && !baseUrl) return geminiText(model);
			if (!params.apiKey) {
				throw new Error(
					'Missing API key for provider "google". ' +
					"Attach a secret to the model or set environment variables.",
				);
			}
			return createGeminiChat(model, params.apiKey, {
				baseURL: baseUrl ?? PROVIDER_BASE_URLS.google,
			});
		}
		case "ollama": {
			if (!baseUrl) return ollamaText(params.model);
			return createOllamaChat(
				params.model,
				baseUrl ?? PROVIDER_BASE_URLS.ollama,
			);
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
	const entries = Object.entries(options).filter(
		([, value]) => value !== undefined,
	);
	if (entries.length === 0) return undefined;
	return Object.fromEntries(entries) as ChatModelOptions;
}
