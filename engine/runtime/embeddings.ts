/**
 * Embedding client — model-aware embedding generation via provider APIs.
 *
 * Uses raw fetch (web standard) to call embedding endpoints.
 * Each provider has its own request/response shape, handled by adapters.
 *
 * Supports: OpenAI-compatible (OpenAI, Groq, Together), Google, Ollama.
 *
 * @module runtime/embeddings
 */

import { ModelService } from "../api/models";
import { ProviderKeyService } from "../api/provider-keys";
import type { ModelRow } from "../shared/types";
import { logger } from "../utils/logger";

const OPENAI_COMPATIBLE_BASE_URLS: Record<string, string> = {
	openai: "https://api.openai.com/v1",
	groq: "https://api.groq.com/openai/v1",
	together: "https://api.together.xyz/v1",
};

const GOOGLE_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
const OLLAMA_BASE_URL = "http://localhost:11434";

/** Default dimensions per well-known embedding model. */
const KNOWN_DIMENSIONS: Record<string, number> = {
	"text-embedding-3-small": 1536,
	"text-embedding-3-large": 3072,
	"text-embedding-ada-002": 1536,
	"text-embedding-004": 768,
	"nomic-embed-text": 768,
	"all-minilm": 384,
	"mxbai-embed-large": 1024,
};

const DEFAULT_DIMENSIONS = 1536;

/** Timeout for embedding API calls (ms). */
const EMBEDDING_TIMEOUT_MS = 30_000;

/** Resolve the embedding dimensions for a model. */
export function getEmbeddingDimensions(
	modelName: string,
	manualDimensions?: number,
): number {
	if (manualDimensions && manualDimensions > 0) return manualDimensions;
	return KNOWN_DIMENSIONS[modelName] ?? DEFAULT_DIMENSIONS;
}

export interface EmbedResult {
	embeddings: Float32Array[];
	dimensions: number;
	model: string;
}

/**
 * Generate embeddings for one or more texts using the specified model.
 * Resolves API key from the model's linked provider key automatically.
 */
export async function embed(
	modelId: string,
	texts: string[],
): Promise<EmbedResult> {
	const model = await ModelService.getById(modelId);
	if (!model) throw new Error(`Embedding model not found: ${modelId}`);
	if (model.type !== "embedding") {
		throw new Error(
			`Model "${model.name}" is type "${model.type}", expected "embedding"`,
		);
	}

	const apiKey = model.provider_key_id
		? ((await ProviderKeyService.getDecryptedValue(model.provider_key_id)) ??
			undefined)
		: undefined;

	const config = model.config_json ? JSON.parse(model.config_json) : {};
	const baseUrl = config.base_url as string | undefined;
	const manualDimensions = config.dimensions
		? Number(config.dimensions)
		: undefined;

	switch (model.provider) {
		case "openai":
		case "groq":
		case "together":
			return embedOpenAICompatible(
				model,
				texts,
				apiKey,
				baseUrl,
				manualDimensions,
			);
		case "google":
			return embedGoogle(model, texts, apiKey, baseUrl, manualDimensions);
		case "ollama":
			return embedOllama(model, texts, baseUrl, manualDimensions);
		default:
			throw new Error(`Unsupported embedding provider: ${model.provider}`);
	}
}

/** OpenAI-compatible embedding API (OpenAI, Groq, Together). */
async function embedOpenAICompatible(
	model: ModelRow,
	texts: string[],
	apiKey?: string,
	baseUrl?: string,
	manualDimensions?: number,
): Promise<EmbedResult> {
	const url = `${baseUrl ?? OPENAI_COMPATIBLE_BASE_URLS[model.provider]}/embeddings`;
	if (!apiKey && !baseUrl) {
		throw new Error(
			`Missing API key for embedding provider "${model.provider}"`,
		);
	}

	const res = await fetch(url, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
		},
		body: JSON.stringify({
			model: model.name,
			input: texts,
		}),
		signal: AbortSignal.timeout(EMBEDDING_TIMEOUT_MS),
	});

	if (!res.ok) {
		const body = await res.text();
		logger.error("Embedding API error", { status: res.status, body });
		throw new Error(
			`Embedding API error (${res.status}): ${body.slice(0, 200)}`,
		);
	}

	const data = (await res.json()) as {
		data: Array<{ embedding: number[] }>;
		model: string;
	};

	if (!data.data || data.data.length === 0) {
		throw new Error("Embedding API returned empty response");
	}

	const embeddings = data.data.map((d) => new Float32Array(d.embedding));

	return {
		embeddings,
		dimensions:
			embeddings[0]?.length ??
			getEmbeddingDimensions(model.name, manualDimensions),
		model: data.model ?? model.name,
	};
}

/** Google Gemini embedding API. */
async function embedGoogle(
	model: ModelRow,
	texts: string[],
	apiKey?: string,
	baseUrl?: string,
	manualDimensions?: number,
): Promise<EmbedResult> {
	const base = baseUrl ?? GOOGLE_BASE_URL;
	if (!apiKey) {
		throw new Error("Missing API key for Google embedding model");
	}

	// Google uses batchEmbedContents for multiple texts
	const url = `${base}/models/${model.name}:batchEmbedContents?key=${apiKey}`;

	const res = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			requests: texts.map((text) => ({
				model: `models/${model.name}`,
				content: { parts: [{ text }] },
			})),
		}),
		signal: AbortSignal.timeout(EMBEDDING_TIMEOUT_MS),
	});

	if (!res.ok) {
		const body = await res.text();
		logger.error("Google embedding error", { status: res.status, body });
		throw new Error(
			`Google embedding error (${res.status}): ${body.slice(0, 200)}`,
		);
	}

	const data = (await res.json()) as {
		embeddings: Array<{ values: number[] }>;
	};

	if (!data.embeddings || data.embeddings.length === 0) {
		throw new Error("Google embedding API returned empty response");
	}

	const embeddings = data.embeddings.map((e) => new Float32Array(e.values));

	return {
		embeddings,
		dimensions:
			embeddings[0]?.length ??
			getEmbeddingDimensions(model.name, manualDimensions),
		model: model.name,
	};
}

/** Ollama embedding API. */
async function embedOllama(
	model: ModelRow,
	texts: string[],
	baseUrl?: string,
	manualDimensions?: number,
): Promise<EmbedResult> {
	const base = baseUrl ?? OLLAMA_BASE_URL;

	// Ollama supports batch via the /api/embed endpoint
	const res = await fetch(`${base}/api/embed`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			model: model.name,
			input: texts,
		}),
		signal: AbortSignal.timeout(EMBEDDING_TIMEOUT_MS),
	});

	if (!res.ok) {
		const body = await res.text();
		logger.error("Ollama embedding error", { status: res.status, body });
		throw new Error(
			`Ollama embedding error (${res.status}): ${body.slice(0, 200)}`,
		);
	}

	const data = (await res.json()) as {
		embeddings: number[][];
		model: string;
	};

	if (!data.embeddings || data.embeddings.length === 0) {
		throw new Error("Ollama embedding API returned empty response");
	}

	const embeddings = data.embeddings.map((e) => new Float32Array(e));

	return {
		embeddings,
		dimensions:
			embeddings[0]?.length ??
			getEmbeddingDimensions(model.name, manualDimensions),
		model: data.model ?? model.name,
	};
}
