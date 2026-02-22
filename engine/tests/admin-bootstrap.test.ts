import { afterEach, describe, expect, it, mock } from "bun:test";
import { bootstrapAdminKeys } from "../runtime/admin-keys";

// Mock KeyService
const mockCountActive = mock();
const mockUpsert = mock();

mock.module("../api/keys", () => ({
	KeyService: {
		countActiveAdminKeys: mockCountActive,
		upsertAdminKey: mockUpsert,
	},
}));

describe("admin key bootstrap", () => {
	const originalLog = console.log;

	afterEach(() => {
		console.log = originalLog;
		mockCountActive.mockReset();
		mockUpsert.mockReset();
	});

	it("generates and stores an admin key when DB has none and CLI key is absent", async () => {
		const logSpy = mock(() => {});
		console.log = logSpy;

		mockCountActive.mockResolvedValue(0);
		mockUpsert.mockResolvedValue(true);

		await bootstrapAdminKeys(undefined);

		expect(mockCountActive).toHaveBeenCalled();
		expect(mockUpsert).toHaveBeenCalledTimes(1);
		// Check that the key passed to upsert starts with pk_admin_
		const upsertCall = mockUpsert.mock.calls[0] as unknown as string[];
		if (!upsertCall) throw new Error("Expected upsert call");
		expect(upsertCall[0]).toMatch(/^pk_admin_/);
		expect(upsertCall[1]).toBe("Initial admin key");

		// Logs should be printed
		expect(logSpy).toHaveBeenCalledWith(
			"━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
		);
		expect(
			(logSpy.mock.calls as string[][]).some(
				(call) =>
					call &&
					typeof call[0] === "string" &&
					call[0].startsWith("  pk_admin_"),
			),
		).toBe(true);
	});

	it("stores CLI-provided admin key when DB has none and prints nothing", async () => {
		const logSpy = mock(() => {});
		console.log = logSpy;

		mockCountActive.mockResolvedValue(0);
		mockUpsert.mockResolvedValue(true);

		await bootstrapAdminKeys("pk_admin_aabbccddeeff00112233445566778899");

		expect(mockUpsert).toHaveBeenCalledWith(
			"pk_admin_aabbccddeeff00112233445566778899",
			"Initial admin key",
		);
		expect(logSpy).not.toHaveBeenCalled();
	});

	it("adds a new CLI key on restart when admin keys already exist", async () => {
		mockCountActive.mockResolvedValue(1);
		mockUpsert.mockResolvedValue(true);

		await bootstrapAdminKeys("pk_admin_cli_key");

		expect(mockUpsert).toHaveBeenCalledWith(
			"pk_admin_cli_key",
			"CLI admin key",
		);
	});

	it("does nothing if keys exist and no CLI key provided", async () => {
		mockCountActive.mockResolvedValue(1);

		await bootstrapAdminKeys(undefined);

		expect(mockUpsert).not.toHaveBeenCalled();
	});
});
