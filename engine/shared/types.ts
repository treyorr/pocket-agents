/**
 * Shared type definitions used by both the backend (engine/) and frontend (ui/).
 * This is the single source of truth — never duplicate these in module-specific files.
 */

// ── Models ──────────────────────────────────────────────────

export type ModelType = "chat" | "embedding";

export interface ModelConfig {
	/** Override the provider's default base URL (e.g. Azure, Ollama, local proxy) */
	base_url?: string;
	/** API version string (used by Azure OpenAI) */
	api_version?: string;
}

export interface CreateModelInput {
	name: string;
	provider: string;
	type: ModelType;
	secret_id?: string;
	config?: ModelConfig;
}

export interface ModelRow {
	id: string;
	name: string;
	provider: string;
	type: string;
	secret_id: string | null;
	config_json: string | null;
	created_at: number;
}

// ── Secrets ─────────────────────────────────────────────────

export interface CreateSecretInput {
	name: string;
	value: string;
	description?: string;
}

/** Row returned to clients — never includes the encrypted value */
export interface SecretRow {
	id: string;
	name: string;
	description: string | null;
	created_at: number;
}

// ── Agents ──────────────────────────────────────────────────

export interface AgentConfig {
	/** The master prompt that defines agent personality and behavior */
	system_prompt?: string;
	/** Sampling temperature (0 = deterministic, 2 = creative). Default: 0.7 */
	temperature?: number;
	/** Maximum tokens in the LLM response */
	max_tokens?: number;
	/** Nucleus sampling threshold (0-1). Default: 1 */
	top_p?: number;
}

export interface CreateAgentInput {
	name: string;
	description?: string;
	chat_model_id: string;
	knowledge_collection_id?: string;
	config?: AgentConfig;
}

export interface UpdateAgentInput {
	name?: string;
	description?: string;
	chat_model_id?: string;
	knowledge_collection_id?: string | null;
	config?: Partial<AgentConfig>;
}

export interface AgentRow {
	id: string;
	name: string;
	description: string | null;
	chat_model_id: string;
	knowledge_collection_id: string | null;
	config_json: string | null;
	created_at: number;
	updated_at: number;
}

// ── Chat (ephemeral — not persisted) ────────────────────────

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
	role: ChatRole;
	content: string;
}

export interface ChatRequest {
	messages: ChatMessage[];
}

export interface ChatResponse {
	message: ChatMessage;
	model: string;
	usage?: {
		prompt_tokens: number;
		completion_tokens: number;
		total_tokens: number;
	};
}

// ── Server Info ─────────────────────────────────────────────

export interface ServerInfo {
	service: string;
	version: string;
	status: string;
}
