/**
 * LLM Client — provider-aware wrapper around chat completion APIs.
 *
 * Supports two wire formats:
 *   1. OpenAI-compatible (openai, ollama, groq, together, any /v1/chat/completions)
 *   2. Anthropic (/v1/messages — different body shape + auth header)
 *
 * No external dependencies — just fetch().
 */

import type { ChatMessage, ChatResponse } from "./shared/types";

// ── Provider Defaults ───────────────────────────────────────

const PROVIDER_BASE_URLS: Record<string, string> = {
	openai: "https://api.openai.com/v1",
	anthropic: "https://api.anthropic.com/v1",
	ollama: "http://localhost:11434/v1",
	groq: "https://api.groq.com/openai/v1",
	together: "https://api.together.xyz/v1",
	google: "https://generativelanguage.googleapis.com/v1beta",
};

// ── Public Interface ────────────────────────────────────────

export interface LLMCallParams {
	provider: string;
	model: string;
	messages: ChatMessage[];
	apiKey?: string;
	baseUrl?: string;
	temperature?: number;
	maxTokens?: number;
	topP?: number;
}

/**
 * Call an LLM and return the assistant's response.
 * Routes to the correct wire format based on provider.
 */
export async function callLLM(params: LLMCallParams): Promise<ChatResponse> {
	if (params.provider === "anthropic") {
		return callAnthropic(params);
	}
	if (params.provider === "google") {
		return callGoogle(params);
	}
	return callOpenAICompatible(params);
}

// ── OpenAI-Compatible ───────────────────────────────────────

async function callOpenAICompatible(
	params: LLMCallParams,
): Promise<ChatResponse> {
	const baseUrl =
		params.baseUrl || PROVIDER_BASE_URLS[params.provider] || params.baseUrl;
	if (!baseUrl) {
		throw new Error(
			`No base URL for provider "${params.provider}". Set base_url in model config.`,
		);
	}

	const headers: Record<string, string> = {
		"Content-Type": "application/json",
	};
	if (params.apiKey) {
		headers.Authorization = `Bearer ${params.apiKey}`;
	}

	const body: Record<string, unknown> = {
		model: params.model,
		messages: params.messages,
	};
	if (params.temperature !== undefined) body.temperature = params.temperature;
	if (params.maxTokens !== undefined) body.max_tokens = params.maxTokens;
	if (params.topP !== undefined) body.top_p = params.topP;

	const res = await fetch(`${baseUrl}/chat/completions`, {
		method: "POST",
		headers,
		body: JSON.stringify(body),
	});

	if (!res.ok) {
		const errBody = await res.text();
		throw new Error(
			`LLM call failed (${res.status}): ${errBody.slice(0, 500)}`,
		);
	}

	const data = (await res.json()) as {
		choices: { message: { role: string; content: string } }[];
		model: string;
		usage?: {
			prompt_tokens: number;
			completion_tokens: number;
			total_tokens: number;
		};
	};

	const choice = data.choices[0];
	if (!choice) throw new Error("LLM returned no choices");

	return {
		message: {
			role: "assistant",
			content: choice.message.content,
		},
		model: data.model,
		usage: data.usage,
	};
}

// ── Anthropic ───────────────────────────────────────────────

async function callAnthropic(params: LLMCallParams): Promise<ChatResponse> {
	const baseUrl = params.baseUrl || PROVIDER_BASE_URLS.anthropic;

	const headers: Record<string, string> = {
		"Content-Type": "application/json",
		"anthropic-version": "2023-06-01",
	};
	if (params.apiKey) {
		headers["x-api-key"] = params.apiKey;
	}

	// Anthropic wants system prompt as a top-level field, not in messages
	const systemMessages = params.messages.filter((m) => m.role === "system");
	const nonSystemMessages = params.messages.filter((m) => m.role !== "system");

	const body: Record<string, unknown> = {
		model: params.model,
		messages: nonSystemMessages,
		max_tokens: params.maxTokens ?? 1024, // Anthropic requires max_tokens
	};
	if (systemMessages.length > 0) {
		body.system = systemMessages.map((m) => m.content).join("\n\n");
	}
	if (params.temperature !== undefined) body.temperature = params.temperature;
	if (params.topP !== undefined) body.top_p = params.topP;

	const res = await fetch(`${baseUrl}/messages`, {
		method: "POST",
		headers,
		body: JSON.stringify(body),
	});

	if (!res.ok) {
		const errBody = await res.text();
		throw new Error(
			`Anthropic call failed (${res.status}): ${errBody.slice(0, 500)}`,
		);
	}

	const data = (await res.json()) as {
		content: { type: string; text: string }[];
		model: string;
		usage?: {
			input_tokens: number;
			output_tokens: number;
		};
	};

	const textBlock = data.content.find((c) => c.type === "text");
	if (!textBlock) throw new Error("Anthropic returned no text content");

	return {
		message: {
			role: "assistant",
			content: textBlock.text,
		},
		model: data.model,
		usage: data.usage
			? {
					prompt_tokens: data.usage.input_tokens,
					completion_tokens: data.usage.output_tokens,
					total_tokens: data.usage.input_tokens + data.usage.output_tokens,
				}
			: undefined,
	};
}

// ── Google Gemini ───────────────────────────────────────────

async function callGoogle(params: LLMCallParams): Promise<ChatResponse> {
	const baseUrl = params.baseUrl || PROVIDER_BASE_URLS.google;
	const url = `${baseUrl}/models/${params.model}:generateContent`;
	const query = params.apiKey ? `?key=${params.apiKey}` : "";

	const headers: Record<string, string> = {
		"Content-Type": "application/json",
	};

	// Convert messages to Gemini format
	const contents = params.messages.map((msg) => ({
		role: msg.role === "assistant" ? "model" : "user",
		parts: [{ text: msg.content }],
	}));

	const body: {
		contents: unknown[];
		generationConfig?: {
			temperature?: number;
			maxOutputTokens?: number;
		};
	} = {
		contents,
	};
	if (params.temperature !== undefined || params.maxTokens !== undefined) {
		body.generationConfig = {};
		if (params.temperature !== undefined) body.generationConfig.temperature = params.temperature;
		if (params.maxTokens !== undefined) body.generationConfig.maxOutputTokens = params.maxTokens;
	}

	const res = await fetch(`${url}${query}`, {
		method: "POST",
		headers,
		body: JSON.stringify(body),
	});

	if (!res.ok) {
		const errBody = await res.text();
		throw new Error(
			`Google Gemini call failed (${res.status}): ${errBody.slice(0, 500)}`,
		);
	}

	const data = (await res.json()) as {
		candidates: {
			content: { parts: { text: string }[] };
			finishReason: string;
		}[];
		model: string;
		usageMetadata?: {
			promptTokenCount: number;
			candidatesTokenCount: number;
			totalTokenCount: number;
		};
	};

	const candidate = data.candidates[0];
	if (!candidate) throw new Error("Gemini returned no candidates");

	const text = candidate.content.parts.map((p) => p.text).join("");

	return {
		message: {
			role: "assistant",
			content: text,
		},
		model: data.model,
		usage: data.usageMetadata
			? {
					prompt_tokens: data.usageMetadata.promptTokenCount,
					completion_tokens: data.usageMetadata.candidatesTokenCount,
					total_tokens: data.usageMetadata.totalTokenCount,
				}
			: undefined,
	};
}
