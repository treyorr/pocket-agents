import { beforeAll, beforeEach, describe, expect, it, mock } from "bun:test";

const mockGetActiveById = mock();
const mockCountActiveAdminKeys = mock();
const mockRevoke = mock();

mock.module("../server/auth", () => ({
	requireAdmin: mock(() => Promise.resolve({ type: "admin-key", keyId: "k1" })),
	requireAgentAccess: mock(() =>
		Promise.resolve({ type: "admin-key", keyId: "k1" }),
	),
}));

mock.module("../api/keys", () => ({
	KeyService: {
		getActiveById: mockGetActiveById,
		countActiveAdminKeys: mockCountActiveAdminKeys,
		revoke: mockRevoke,
	},
}));

let routes: typeof import("../server/routes").routes;

describe("API key admin routes", () => {
	beforeAll(async () => {
		({ routes } = await import("../server/routes"));
	});

	beforeEach(() => {
		mockGetActiveById.mockReset();
		mockCountActiveAdminKeys.mockReset();
		mockRevoke.mockReset();
	});

	it("DELETE /api/admin/api-keys/:id should reject deleting the last admin key", async () => {
		mockGetActiveById.mockResolvedValueOnce({ id: "k1", scope: "admin" });
		mockCountActiveAdminKeys.mockResolvedValueOnce(1);

		const handler = routes["/api/admin/api-keys/:id"].DELETE;
		const req = new Request("http://localhost/api/admin/api-keys/k1");

		Object.defineProperty(req, "params", { value: { id: "k1" } });
		const res = await handler(req);
		const data = await res.json();

		expect(res.status).toBe(409);
		expect(data.error).toBe("Cannot delete the last admin key");
		expect(mockRevoke).not.toHaveBeenCalled();
	});

	it("DELETE /api/admin/api-keys/:id should allow deleting one of multiple admin keys", async () => {
		mockGetActiveById.mockResolvedValueOnce({ id: "k2", scope: "admin" });
		mockCountActiveAdminKeys.mockResolvedValueOnce(2);
		mockRevoke.mockResolvedValueOnce(true);

		const handler = routes["/api/admin/api-keys/:id"].DELETE;
		const req = new Request("http://localhost/api/admin/api-keys/k2");

		Object.defineProperty(req, "params", { value: { id: "k2" } });
		const res = await handler(req);
		const data = await res.json();

		expect(res.status).toBe(200);
		expect(data.ok).toBe(true);
	});

	it("DELETE /api/admin/api-keys/:id should allow deleting client keys", async () => {
		mockGetActiveById.mockResolvedValueOnce({ id: "k3", scope: "client" });
		mockRevoke.mockResolvedValueOnce(true);

		const handler = routes["/api/admin/api-keys/:id"].DELETE;
		const req = new Request("http://localhost/api/admin/api-keys/k3");

		Object.defineProperty(req, "params", { value: { id: "k3" } });
		const res = await handler(req);
		const data = await res.json();

		expect(res.status).toBe(200);
		expect(data.ok).toBe(true);
	});
});
