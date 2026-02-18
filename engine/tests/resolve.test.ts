import { afterAll, beforeAll, describe, expect, it, mock } from "bun:test";

// Mock dependencies — uses bun:sqlite sync API (db.query() returning Statement)
const mockQuery = mock((sql: string) => {
	if (sql.includes("FROM agents")) {
		return {
			get: mock(() => ({
				id: "agent_1",
				chat_model_id: "model_1",
				config_json: JSON.stringify({ temperature: 0.7 }),
			})),
			all: mock(() => [
				{
					id: "agent_1",
					chat_model_id: "model_1",
					config_json: JSON.stringify({ temperature: 0.7 }),
				},
			]),
			run: mock(() => ({ changes: 0 })),
		};
	}

	if (sql.includes("FROM agent_tools") || sql.includes("FROM tools")) {
		return {
			get: mock(() => null),
			all: mock(() => []),
			run: mock(() => ({ changes: 0 })),
		};
	}

	return {
		get: mock(() => null),
		all: mock(() => []),
		run: mock(() => ({ changes: 0 })),
	};
});

mock.module("../db", () => ({
	db: {
		query: mockQuery,
	},
	initDb: mock(),
}));

mock.module("../api/models", () => ({
	ModelService: {
		getById: mock(() => ({
			id: "model_1",
			name: "gpt-4",
			provider: "openai",
			config_json: "{}",
		})),
	},
}));

mock.module("../api/provider-keys", () => ({
	ProviderKeyService: {
		getDecryptedValue: mock(() => "sk-test-key"),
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
