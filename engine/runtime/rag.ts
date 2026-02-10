/**
 * Passive RAG injection — embed user query, search collection, return context string.
 *
 * Called by resolveAgent() when an agent has a linked knowledge collection.
 * The returned context string is prepended to systemPrompts so the LLM sees
 * relevant chunks without needing a tool call.
 *
 * @module runtime/rag
 */

import { CollectionService } from "../api/collections";
import type { AgentRow } from "../shared/types";
import { logger } from "../utils/logger";
import { embed } from "./embeddings";

const DEFAULT_RAG_K = 5;

/**
 * Build a RAG context string from the agent's linked knowledge collection.
 * Returns null if no collection is linked or the query is empty.
 */
export async function buildRagContext(
	agent: AgentRow,
	lastUserMessage?: string,
): Promise<string | null> {
	if (!agent.knowledge_collection_id || !lastUserMessage) return null;

	const collection = await CollectionService.getById(
		agent.knowledge_collection_id,
	);
	if (!collection) {
		logger.warn("RAG collection not found", {
			agentId: agent.id,
			collectionId: agent.knowledge_collection_id,
		});
		return null;
	}

	try {
		const embedResult = await embed(collection.embedding_model_id, [
			lastUserMessage,
		]);
		const queryEmbedding = embedResult.embeddings[0];
		if (!queryEmbedding) return null;

		const results = await CollectionService.search(
			agent.knowledge_collection_id,
			queryEmbedding,
			DEFAULT_RAG_K,
		);

		if (results.length === 0) return null;

		const chunks = results.map((r) => r.content).join("\n\n---\n\n");
		return `Relevant context:\n\n${chunks}`;
	} catch (e) {
		logger.warn("RAG context build failed", {
			agentId: agent.id,
			error: e instanceof Error ? e.message : String(e),
		});
		return null;
	}
}
