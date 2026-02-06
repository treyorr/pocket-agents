/**
 * Chat API — ephemeral conversations with agents.
 *
 * POST /api/agents/:id/chat
 *
 * This is a debug/quick-access endpoint. Messages are NOT persisted —
 * the caller sends the full conversation history each time, and gets
 * back the assistant's response. Perfect for the UI chat widget.
 *
 * For durable, logged runs use POST /api/agents/:id/runs (future).
 */

import type {
	AgentConfig,
	ChatMessage,
	ChatRequest,
	ModelConfig,
} from "../shared/types";
import { callLLM } from "../llm";
import { AgentService } from "./agents";
import { ModelService } from "./models";
import { SecretService } from "./secrets";

/** POST /api/agents/:id/chat — ephemeral LLM conversation */
export async function chat(
	req: Request,
	params: { id: string },
): Promise<Response> {
	// 1. Resolve agent
	const agent = AgentService.getById(params.id);
	if (!agent) {
		return Response.json({ error: "Agent not found" }, { status: 404 });
	}

	// 2. Parse request body
	const body = (await req.json()) as ChatRequest;
	if (
		!body.messages ||
		!Array.isArray(body.messages) ||
		body.messages.length === 0
	) {
		return Response.json(
			{ error: "messages is required and must be a non-empty array" },
			{ status: 400 },
		);
	}

	// 3. Resolve model
	const model = ModelService.getById(agent.chat_model_id);
	if (!model) {
		return Response.json(
			{ error: `Agent's chat model not found: ${agent.chat_model_id}` },
			{ status: 500 },
		);
	}

	// 4. Resolve API key from model's linked secret
	let apiKey: string | undefined;
	if (model.secret_id) {
		apiKey = SecretService.getDecryptedValue(model.secret_id) ?? undefined;
	}

	// 5. Build message list — prepend system prompt if configured
	const agentConfig: AgentConfig = agent.config_json
		? JSON.parse(agent.config_json)
		: {};
	const modelConfig: ModelConfig = model.config_json
		? JSON.parse(model.config_json)
		: {};

	const messages: ChatMessage[] = [];
	if (agentConfig.system_prompt) {
		messages.push({ role: "system", content: agentConfig.system_prompt });
	}
	messages.push(...body.messages);

	// 6. Call LLM
	try {
		const response = await callLLM({
			provider: model.provider,
			model: model.name,
			messages,
			apiKey,
			baseUrl: modelConfig.base_url,
			temperature: agentConfig.temperature,
			maxTokens: agentConfig.max_tokens,
			topP: agentConfig.top_p,
		});
		return Response.json(response);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return Response.json({ error: msg }, { status: 502 });
	}
}
