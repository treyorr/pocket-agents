import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	mock,
} from "bun:test";

// Mock DB — now uses bun:sqlite sync API (db.query().get/all/run)
const mockQuery = mock();
mock.module("../db", () => ({
	db: {
		query: mockQuery,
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
		ensureSearchMemoryTool: mock(() => ({ id: "tool_search_memory" })),
		attachToAgent: mock(),
		getByName: mock(() => null),
	},
}));

let AgentService: typeof import("../api/agents").AgentService;

describe("AgentService", () => {
	beforeAll(async () => {
		({ AgentService } = await import("../api/agents"));
	});

	beforeEach(() => {
		mockQuery.mockReset();
	});

	it("should create an agent", () => {
		// db.query() returns a Statement with .get() that returns the inserted row
		mockQuery.mockReturnValue({
			get: mock(() => ({ id: "agent_1", name: "Test Agent" })),
			all: mock(() => []),
			run: mock(() => ({ changes: 0 })),
		});

		const input = {
			name: "Test Agent",
			chat_model_id: "model_1",
			description: "A test agent",
			config: { temperature: 0.5 },
		};

		const agent = AgentService.create(input);
		expect(agent).toBeDefined();
		expect(agent.name).toBe("Test Agent");

		expect(mockQuery).toHaveBeenCalled();
		const call = mockQuery.mock.calls[0];
		expect(call).toBeDefined();
		if (!call) {
			throw new Error("Expected first DB call to exist");
		}
		expect(call[0]).toContain("INSERT INTO agents");
	});

	it("should get an agent by id", () => {
		mockQuery.mockReturnValue({
			get: mock(() => ({
				id: "agent_1",
				name: "Test Agent",
				chat_model_id: "model_1",
				created_at: 1000,
				updated_at: 1000,
			})),
		});

		const agent = AgentService.getById("agent_1");
		expect(agent).toBeDefined();
		expect(agent?.id).toBe("agent_1");
	});

	it("should return null if agent not found", () => {
		mockQuery.mockReturnValue({
			get: mock(() => null),
		});
		const agent = AgentService.getById("nonexistent");
		expect(agent).toBeNull();
	});

	it("should list agents", () => {
		mockQuery.mockReturnValue({
			all: mock(() => [
				{ id: "1", name: "A1" },
				{ id: "2", name: "A2" },
			]),
		});

		const agents = AgentService.list();
		expect(agents).toHaveLength(2);
		const firstAgent = agents[0];
		expect(firstAgent).toBeDefined();
		expect(firstAgent?.name).toBe("A1");
	});

	it("should update an agent", () => {
		// 1. getById (check exist)
		mockQuery.mockReturnValueOnce({
			get: mock(() => ({ id: "agent_1", name: "Old Name", config_json: "{}" })),
		});
		// 2. update -> returns updated row
		mockQuery.mockReturnValueOnce({
			get: mock(() => ({ id: "agent_1", name: "New Name" })),
		});

		const updated = AgentService.update("agent_1", { name: "New Name" });
		expect(updated).toBeDefined();
		expect(updated?.name).toBe("New Name");
	});

	it("should delete an agent", () => {
		mockQuery.mockReturnValue({
			run: mock(() => ({ changes: 1 })),
		});
		const success = AgentService.deleteById("agent_1");
		expect(success).toBe(true);
	});

	afterAll(() => {
		mock.restore();
	});
});
