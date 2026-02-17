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
}));

// Mock Config
mock.module("../config", () => ({
	getConfig: () => ({ adminKey: undefined }),
}));

let AuthService: typeof import("../api/auth").AuthService;

describe("AuthService", () => {
	beforeAll(async () => {
		({ AuthService } = await import("../api/auth"));
	});

	beforeEach(() => {
		mockExecute.mockReset();
	});

	it("should return false for isInitialized when no users exist", async () => {
		mockExecute.mockResolvedValueOnce({ rows: [{ count: 0 }] });
		expect(await AuthService.isInitialized()).toBe(false);
	});

	it("should allow setup of first user", async () => {
		// 1. isInitialized check -> false
		mockExecute.mockResolvedValueOnce({ rows: [{ count: 0 }] });
		// 2. insert
		mockExecute.mockResolvedValueOnce({ rows: [] });

		const user = await AuthService.setup("admin@example.com", "password123");
		expect(user).toBeDefined();
		expect(user.email).toBe("admin@example.com");

		// Verify insert call
		expect(mockExecute).toHaveBeenCalledTimes(2);
		const insertCall = mockExecute.mock.calls[1];
		expect(insertCall).toBeDefined();
		if (!insertCall) {
			throw new Error("Expected insert DB call to exist");
		}
		expect(insertCall[0].sql).toContain("INSERT INTO admin_users");
		expect(insertCall[0].args[1]).toBe("admin@example.com");
	});

	it("should prevent setup if already initialized", async () => {
		// isInitialized check -> true
		mockExecute.mockResolvedValueOnce({ rows: [{ count: 1 }] });

		expect(
			AuthService.setup("other@example.com", "password123"),
		).rejects.toThrow("System already initialized");
	});

	it("should login with correct credentials", async () => {
		// Mock query for user
		// We need to return a user with a hashed password.
		// Since we can't easily generate a real bcrypt hash here without async,
		// we'll rely on the fact that AuthService uses specific hash.
		// Actually AuthService uses `compare` from bcryptjs.
		// We need to mock bcryptjs or generate a valid hash.
		// Let's rely on the real bcryptjs since it's a dev dependency or included.
		// BUT wait, we are in a test env.
		// I'll calculate a hash for "password123".
		const { hash } = await import("bcryptjs");
		const passwordHash = await hash("password123", 10);

		mockExecute.mockResolvedValueOnce({
			rows: [
				{
					id: "u1",
					email: "admin@example.com",
					password_hash: passwordHash,
					created_at: 1000,
					updated_at: 1000,
				},
			],
		});

		const { token, user } = await AuthService.login(
			"admin@example.com",
			"password123",
		);
		expect(token).toBeDefined();
		expect(user.email).toBe("admin@example.com");
	});

	it("should fail login with incorrect password", async () => {
		const { hash } = await import("bcryptjs");
		const passwordHash = await hash("password123", 10);

		mockExecute.mockResolvedValueOnce({
			rows: [
				{
					id: "u1",
					email: "admin@example.com",
					password_hash: passwordHash,
				},
			],
		});

		expect(
			AuthService.login("admin@example.com", "wrongpassword"),
		).rejects.toThrow("Invalid email or password");
	});

	afterAll(() => {
		mock.restore();
	});
});
