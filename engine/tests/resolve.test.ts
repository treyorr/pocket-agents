import { describe, expect, it, mock } from "bun:test";
import { resolveAgent } from "../runtime/resolve";

// Mock dependencies
mock.module("../api/agents", () => ({
	AgentService: {
		getById: mock(() =>
			Promise.resolve({
				id: "agent_1",
				chat_model_id: "model_1",
				config_json: JSON.stringify({ temperature: 0.7 }),
			}),
		),
	},
	syncSearchMemoryTool: mock(() => Promise.resolve()),
}));

mock.module("../api/models", () => ({
	ModelService: {
		getById: mock(() =>
			Promise.resolve({
				id: "model_1",
				name: "gpt-4",
				provider: "openai",
				config_json: "{}",
			}),
		),
	},
}));

mock.module("../api/provider-keys", () => ({
	ProviderKeyService: {
		getDecryptedValue: mock(() => Promise.resolve("sk-test-key")),
	},
}));

mock.module("../runtime/tools", () => ({
	buildAgentTools: mock(() => Promise.resolve({})),
}));

mock.module("../runtime/rag", () => ({
	buildRagContext: mock(() => Promise.resolve("")),
}));

describe("resolveAgent", () => {
	it("should resolve an agent correctly", async () => {
		const result = await resolveAgent("agent_1");
		expect(result).toBeDefined();
		expect(result.model).toBeDefined();
		expect(result.agentConfig.temperature).toBe(0.7);
	});
});
