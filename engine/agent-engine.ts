/**
 * Agent Engine — TanStack AI adapter resolution.
 *
 * Provides resolveAdapter() — the provider adapter factory that maps
 * PocketAgent's models, secrets, and configs to TanStack AI adapters.
 * Also provides buildModelOptions() for provider-specific model config.
 */

import type { chat } from "@tanstack/ai";
import { anthropicText, createAnthropicChat } from "@tanstack/ai-anthropic";
import { createGeminiChat, geminiText } from "@tanstack/ai-gemini";
import { createOllamaChat, ollamaText } from "@tanstack/ai-ollama";
import { createOpenaiChat, openaiText } from "@tanstack/ai-openai";
import type { AgentConfig, ModelConfig } from "./shared/types";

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
type ChatModelOptions = ChatOptions["modelOptions"];

/**
 * Resolve the TanStack AI adapter for a given provider + model.
 *
 * The `as any` casts on model names are unavoidable: TanStack AI adapters
 * use branded string literals for known models, but PocketAgent stores
 * model names dynamically in the DB. The casts are isolated here so
 * every other module stays strictly typed.
 */
export function resolveAdapter(
	provider: string,
	modelName: string,
	apiKey?: string,
	modelConfig?: ModelConfig,
): ChatAdapter {
	const baseUrl = modelConfig?.base_url;
	// biome-ignore lint/suspicious/noExplicitAny: TanStack AI expects branded model-name literals; dynamic DB names require cast
	const model = modelName as any;

	if (OPENAI_COMPATIBLE_PROVIDERS.has(provider)) {
		const resolvedBaseUrl = baseUrl ?? PROVIDER_BASE_URLS[provider];
		if (provider === "openai" && !apiKey && !baseUrl) {
			return openaiText(model);
		}
		if (!apiKey) {
			throw new Error(
				`Missing API key for provider "${provider}". ` +
					"Attach a secret to the model or set environment variables.",
			);
		}
		return createOpenaiChat(model, apiKey, {
			baseURL: resolvedBaseUrl,
		});
	}

	switch (provider) {
		case "anthropic": {
			if (!apiKey && !baseUrl) return anthropicText(model);
			if (!apiKey) {
				throw new Error(
					'Missing API key for provider "anthropic". ' +
						"Attach a secret to the model or set environment variables.",
				);
			}
			return createAnthropicChat(model, apiKey, {
				baseURL: baseUrl ?? PROVIDER_BASE_URLS.anthropic,
			});
		}
		case "google": {
			if (!apiKey && !baseUrl) return geminiText(model);
			if (!apiKey) {
				throw new Error(
					'Missing API key for provider "google". ' +
						"Attach a secret to the model or set environment variables.",
				);
			}
			return createGeminiChat(model, apiKey, {
				baseURL: baseUrl ?? PROVIDER_BASE_URLS.google,
			});
		}
		case "ollama": {
			if (!baseUrl) return ollamaText(modelName);
			return createOllamaChat(modelName, baseUrl ?? PROVIDER_BASE_URLS.ollama);
		}
		default:
			throw new Error(`Unsupported provider: ${provider}`);
	}
}

/** Build provider-specific model options from agent config. */
export function buildModelOptions(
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
