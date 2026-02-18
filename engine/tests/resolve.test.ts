import { afterAll, beforeAll, describe, expect, it, mock } from "bun:test";

// Mock dependencies
const mockExecute = mock((query: string | { sql: string }) => {
	const sql = typeof query === "string" ? query : query.sql;
	if (sql.includes("FROM agents")) {
		return Promise.resolve({
			rows: [
				{
					id: "agent_1",
					chat_model_id: "model_1",
					config_json: JSON.stringify({ temperature: 0.7 }),
				},
			],
		});
	}

	return Promise.resolve({ rows: [] });
});

mock.module("../db", () => ({
	db: {
		execute: mockExecute,
	},
	initDb: mock(),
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

let resolveAgent: typeof import("../runtime/resolve").resolveAgent;

describe("resolveAgent", () => {
	beforeAll(async () => {
		({ resolveAgent } = await import("../runtime/resolve"));
	});

	it("should resolve an agent correctly", async () => {
		const result = await resolveAgent("agent_1");
		expect(result).toBeDefined();
		expect(result.model).toBeDefined();
		expect(result.agentConfig.temperature).toBe(0.7);
	});

	afterAll(() => {
		mock.restore();
	});
});
