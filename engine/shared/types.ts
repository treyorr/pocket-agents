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
	/** Maximum tool-calling loop iterations before halting. Default: 20 */
	max_iterations?: number;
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
	toolCalls?: Array<{
		toolName: string;
		args: Record<string, unknown>;
		result: unknown;
		durationMs: number;
	}>;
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

// ── API Keys (PocketBase-style auth) ────────────────────────

export type ApiKeyScope = "admin" | "client";

export interface CreateApiKeyInput {
	name: string;
	scope: ApiKeyScope;
	/** For client-scoped keys: restrict to these agent IDs */
	agent_ids?: string[];
}

export interface ApiKeyRow {
	id: string;
	name: string;
	key_hash: string;
	key_prefix: string;
	scope: ApiKeyScope;
	agent_ids_json: string | null;
	created_at: number;
	last_used_at: number | null;
	revoked_at: number | null;
}

/** Returned to clients — never includes the hash */
export interface ApiKeyPublic {
	id: string;
	name: string;
	key_prefix: string;
	scope: ApiKeyScope;
	agent_ids: string[] | null;
	created_at: number;
	last_used_at: number | null;
}

/** Returned only once at creation time — includes the raw key */
export interface ApiKeyCreated extends ApiKeyPublic {
	raw_key: string;
}

/** Resolved identity from auth middleware */
export interface AuthIdentity {
	type: "admin-bootstrap" | "admin-key" | "client-key";
	keyId?: string;
	/** For client keys: which agent IDs are allowed */
	agentIds?: string[];
}

// ── Collections (Knowledge Bases) ───────────────────────────

export interface CreateCollectionInput {
	name: string;
	description?: string;
	embedding_model_id: string;
}

export interface CollectionRow {
	id: string;
	name: string;
	description: string | null;
	embedding_model_id: string;
	embedding_dimensions: number;
	item_count: number;
	created_at: number;
}

// ── Memory Items (chunks stored in a collection) ────────────

export interface MemoryItemRow {
	id: number;
	collection_id: string;
	content: string;
	metadata_json: string | null;
	file_id: string | null;
	created_at: number;
}

// ── Files (uploaded documents) ──────────────────────────────

export type IngestionStatus = "pending" | "processing" | "completed" | "failed";

export interface FileRow {
	id: string;
	filename: string;
	mime_type: string;
	collection_id: string;
	storage_path: string;
	metadata_json: string | null;
	ingestion_status: IngestionStatus;
	chunk_count: number;
	error_message: string | null;
	created_at: number;
}

// ── Tools ───────────────────────────────────────────────────

export type ToolType = "http" | "internal";

/** HTTP tool configuration — url, method, headers, timeout */
export interface ToolHttpConfig {
	url: string;
	method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
	headers?: Record<string, string>;
	timeout_ms?: number;
}

/** Internal tool configuration (reserved for built-in tools) */
export interface ToolInternalConfig {
	handler: string;
}

export type ToolConfig = ToolHttpConfig | ToolInternalConfig;

export interface CreateToolInput {
	name: string;
	description: string;
	parameters: Record<string, unknown>;
	type: ToolType;
	config: ToolConfig;
	requires_approval?: boolean;
}

export interface ToolRow {
	id: string;
	name: string;
	description: string;
	parameters_json: string;
	type: ToolType;
	config_json: string;
	requires_approval: number;
	created_at: number;
}

export interface ToolTestInput {
	parameters: Record<string, unknown>;
}

export interface ToolTestResult {
	result: unknown;
	duration_ms: number;
	error?: string;
	request_headers?: Record<string, string>;
	response_headers?: Record<string, string>;
}

// ── Search (RAG) ────────────────────────────────────────────

export interface SearchRequest {
	query: string;
	k?: number;
}

export interface SearchResult {
	content: string;
	score: number;
	metadata: Record<string, unknown> | null;
	memory_item_id: number;
}

// ── Runs (durable agent execution) ──────────────────────────

export type RunStatus =
	| "pending"
	| "running"
	| "waiting"
	| "awaiting_approval"
	| "completed"
	| "failed";

export interface CreateRunInput {
	agent_id: string;
	input: Record<string, unknown>;
	callback_url?: string;
}

export interface RunRow {
	id: string;
	agent_id: string;
	input_json: string;
	output_json: string | null;
	status: RunStatus;
	pending_tool_call_json: string | null;
	created_at: number;
	updated_at: number;
}

export interface RunApprovalInput {
	/** Optional payload override — admin can fix agent hallucinations */
	payload_json?: Record<string, unknown>;
}

// ── Events (append-only timeline) ───────────────────────────

export type EventType =
	| "llm_call"
	| "tool_call"
	| "tool_result"
	| "memory_search"
	| "approval_requested"
	| "approval_approved"
	| "approval_rejected"
	| "run_started"
	| "run_completed"
	| "run_failed"
	| "error";

export interface EventRow {
	id: number;
	run_id: string | null;
	type: EventType;
	level: string;
	payload_json: string;
	created_at: number;
}
