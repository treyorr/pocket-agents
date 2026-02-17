import { afterAll, beforeAll, describe, expect, it, mock } from "bun:test";
import { AuthService } from "../api/auth";
import type { AdminUser } from "../shared/types";

const originalAuthMethods = {
	isInitialized: AuthService.isInitialized,
	setup: AuthService.setup,
	login: AuthService.login,
	verify: AuthService.verify,
};

AuthService.isInitialized = mock(() => Promise.resolve(false));
AuthService.setup = mock((_email: string, _password: string) =>
	Promise.resolve({
		id: "u1",
		email: "admin@example.com",
		created_at: 1,
		updated_at: 1,
	} satisfies AdminUser),
);
AuthService.login = mock((_email: string, _password: string) =>
	Promise.resolve({
		token: "jwt_token",
		user: {
			id: "u1",
			email: "admin@example.com",
			created_at: 1,
			updated_at: 1,
		} satisfies AdminUser,
	}),
);
AuthService.verify = mock(() => ({ id: "u1", type: "admin" }));

// Mock requireAdmin (auth middleware)
mock.module("../server/auth", () => ({
	requireAdmin: mock(() =>
		Promise.resolve({ type: "admin-user", userId: "u1" }),
	),
	requireAgentAccess: mock(() =>
		Promise.resolve({ type: "admin-user", userId: "u1" }),
	),
}));

let routes: typeof import("../server/routes").routes;

describe("Auth API", () => {
	beforeAll(async () => {
		({ routes } = await import("../server/routes"));
	});

	it("GET /api/auth/init should return status", async () => {
		const handler = routes["/api/auth/init"].GET;
		const res = await handler();
		const data = await res.json();
		expect(data).toHaveProperty("initialized");
	});

	it("POST /api/auth/setup should create user and return token", async () => {
		const handler = routes["/api/auth/setup"].POST;
		const req = new Request("http://localhost/api/auth/setup", {
			method: "POST",
			body: JSON.stringify({
				email: "admin@example.com",
				password: "password",
			}),
		});
		const res = await handler(req);
		expect(res.status).toBe(201);
		const data = await res.json();
		expect(data).toHaveProperty("token");
		expect(data).toHaveProperty("user");
	});

	it("POST /api/auth/login should return token", async () => {
		const handler = routes["/api/auth/login"].POST;
		const req = new Request("http://localhost/api/auth/login", {
			method: "POST",
			body: JSON.stringify({
				email: "admin@example.com",
				password: "password",
			}),
		});
		const res = await handler(req);
		const data = await res.json();
		expect(data.token).toBe("jwt_token");
	});

	it("GET /api/auth/me should return user info", async () => {
		const handler = routes["/api/auth/me"].GET;
		const req = new Request("http://localhost/api/auth/me");
		const res = await handler(req);
		const data = await res.json();
		// The mock requireAdmin returns { type: "admin-user" }
		expect(data.type).toBe("admin-user");
	});

	afterAll(() => {
		AuthService.isInitialized = originalAuthMethods.isInitialized;
		AuthService.setup = originalAuthMethods.setup;
		AuthService.login = originalAuthMethods.login;
		AuthService.verify = originalAuthMethods.verify;
		mock.restore();
	});
});
