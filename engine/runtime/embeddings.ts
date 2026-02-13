/**
 * Embedding client — thin wrapper around the AI SDK `embedMany()` function.
 *
 * Resolves the correct provider/model from the database and delegates all
 * HTTP, batching, and retry logic to the AI SDK.
 *
 * Supports: OpenAI-compatible (OpenAI, Groq, Together), Google, Ollama.
 *
 * @module runtime/embeddings
 */

import { google } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { embedMany as aiEmbedMany, type EmbeddingModel } from "ai";
import { ModelService } from "../api/models";
import { ProviderKeyService } from "../api/provider-keys";
import type { ModelConfig, ModelRow } from "../shared/types";
import { logger } from "../utils/logger";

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
 * Resolve an AI SDK EmbeddingModel from a database model row.
 */
function resolveEmbeddingModel(
	modelRow: ModelRow,
	apiKey?: string,
	modelConfig?: ModelConfig,
): EmbeddingModel<string> {
	const modelName = modelRow.name;
	const baseUrl = modelConfig?.base_url as string | undefined;

	switch (modelRow.provider) {
		case "openai": {
			const openai = createOpenAI({ apiKey, baseURL: baseUrl });
			return openai.embedding(modelName);
		}
		case "groq": {
			const groq = createOpenAI({
				baseURL: baseUrl ?? "https://api.groq.com/openai/v1",
				apiKey,
			});
			return groq.embedding(modelName);
		}
		case "together": {
			const together = createOpenAI({
				baseURL: baseUrl ?? "https://api.together.xyz/v1",
				apiKey,
			});
			return together.embedding(modelName);
		}
		case "google": {
			if (apiKey) {
				process.env.GOOGLE_GENERATIVE_AI_API_KEY = apiKey;
			}
			return google.textEmbeddingModel(modelName);
		}
		case "ollama": {
			const ollama = createOpenAI({
				baseURL: baseUrl ?? "http://localhost:11434/v1",
				apiKey: "ollama",
			});
			return ollama.embedding(modelName);
		}
		default:
			// Fallback to generic OpenAI compatible for any other provider (grok, etc.)
			try {
				const generic = createOpenAI({ apiKey, baseURL: baseUrl });
				return generic.embedding(modelName);
			} catch {
				throw new Error(`Unsupported embedding provider: ${modelRow.provider}`);
			}
	}
}

/**
 * Generate embeddings for one or more texts using the specified model.
 * Resolves API key from the model's linked provider key automatically.
 */
export async function embed(
	modelId: string,
	texts: string[],
): Promise<EmbedResult> {
	const modelRow = await ModelService.getById(modelId);
	if (!modelRow) throw new Error(`Embedding model not found: ${modelId}`);
	if (modelRow.type !== "embedding") {
		throw new Error(
			`Model "${modelRow.name}" is type "${modelRow.type}", expected "embedding"`,
		);
	}

	// Resolve API key
	let apiKey: string | undefined;
	if (modelRow.provider_key_id) {
		apiKey =
			(await ProviderKeyService.getDecryptedValue(modelRow.provider_key_id)) ??
			undefined;
	}

	// Parse model config
	const modelConfig: ModelConfig = modelRow.config_json
		? JSON.parse(modelRow.config_json)
		: {};

	const manualDimensions = modelConfig.dimensions
		? Number(modelConfig.dimensions)
		: undefined;

	// Resolve AI SDK embedding model
	const model = resolveEmbeddingModel(modelRow, apiKey, modelConfig);

	logger.debug("Generating embeddings via AI SDK", {
		model: modelRow.name,
		provider: modelRow.provider,
		textCount: texts.length,
	});

	// Call AI SDK embedMany
	const { embeddings } = await aiEmbedMany({ model, values: texts });

	// Convert number[][] to Float32Array[] (preserving downstream interface)
	const float32Embeddings = embeddings.map((e) => new Float32Array(e));

	return {
		embeddings: float32Embeddings,
		dimensions:
			float32Embeddings[0]?.length ??
			getEmbeddingDimensions(modelRow.name, manualDimensions),
		model: modelRow.name,
	};
}
