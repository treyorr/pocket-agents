import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	mock,
} from "bun:test";

// Mock DB
const mockExecute = mock();
mock.module("../db", () => ({
	db: {
		execute: mockExecute,
	},
	initDb: mock(),
}));

// Mock Config
mock.module("../config", () => ({
	getConfig: () => ({ adminKey: undefined }),
}));

// Mock ToolService (used by syncSearchMemoryTool)
mock.module("../api/tools", () => ({
	ToolService: {
		ensureSearchMemoryTool: mock(() =>
			Promise.resolve({ id: "tool_search_memory" }),
		),
		attachToAgent: mock(() => Promise.resolve()),
		getByName: mock(() => Promise.resolve(null)),
	},
}));

let AgentService: typeof import("../api/agents").AgentService;

describe("AgentService", () => {
	beforeAll(async () => {
		({ AgentService } = await import("../api/agents"));
	});

	beforeEach(() => {
		mockExecute.mockReset();
	});

	it("should create an agent", async () => {
		// create -> returns row
		mockExecute.mockResolvedValueOnce({
			rows: [{ id: "agent_1", name: "Test Agent" }],
		});

		const input = {
			name: "Test Agent",
			chat_model_id: "model_1",
			description: "A test agent",
			config: { temperature: 0.5 },
		};

		const agent = await AgentService.create(input);
		expect(agent).toBeDefined();
		expect(agent.name).toBe("Test Agent");

		expect(mockExecute).toHaveBeenCalled();
		const call = mockExecute.mock.calls[0];
		expect(call).toBeDefined();
		if (!call) {
			throw new Error("Expected first DB call to exist");
		}
		expect(call[0].sql).toContain("INSERT INTO agents");
	});

	it("should get an agent by id", async () => {
		mockExecute.mockResolvedValueOnce({
			rows: [
				{
					id: "agent_1",
					name: "Test Agent",
					chat_model_id: "model_1",
					created_at: 1000,
					updated_at: 1000,
				},
			],
		});

		const agent = await AgentService.getById("agent_1");
		expect(agent).toBeDefined();
		expect(agent?.id).toBe("agent_1");
	});

	it("should return null if agent not found", async () => {
		mockExecute.mockResolvedValueOnce({ rows: [] });
		const agent = await AgentService.getById("nonexistent");
		expect(agent).toBeNull();
	});

	it("should list agents", async () => {
		mockExecute.mockResolvedValueOnce({
			rows: [
				{ id: "1", name: "A1" },
				{ id: "2", name: "A2" },
			],
		});

		const agents = await AgentService.list();
		expect(agents).toHaveLength(2);
		const firstAgent = agents[0];
		expect(firstAgent).toBeDefined();
		expect(firstAgent?.name).toBe("A1");
	});

	it("should update an agent", async () => {
		// 1. getById (check exist)
		mockExecute.mockResolvedValueOnce({
			rows: [{ id: "agent_1", name: "Old Name", config_json: "{}" }],
		});
		// 2. update -> returns updated row
		mockExecute.mockResolvedValueOnce({
			rows: [{ id: "agent_1", name: "New Name" }],
		});

		const updated = await AgentService.update("agent_1", { name: "New Name" });
		expect(updated).toBeDefined();
		expect(updated?.name).toBe("New Name");
	});

	it("should delete an agent", async () => {
		mockExecute.mockResolvedValueOnce({ rows: [], rowsAffected: 1 });
		const success = await AgentService.deleteById("agent_1");
		expect(success).toBe(true);
	});

	afterAll(() => {
		mock.restore();
	});
});
