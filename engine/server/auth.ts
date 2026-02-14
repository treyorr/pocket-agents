/**
 * Authentication middleware — PocketBase-style key checking.
 *
 * Three modes:
 * 1. Dev mode (no --admin-key) → all requests pass, no auth required.
 * 2. Bootstrap admin key (--admin-key flag) → matches raw CLI key directly.
 * 3. Database API key → SHA-256 hash lookup in api_keys table.
 *
 * Identity is attached to the request for downstream route handlers.
 *
 * @module server/auth
 */

import { AuthService } from "../api/auth";
import { KeyService } from "../api/keys";
import { getConfig } from "../config";
import type { AuthIdentity } from "../shared/types";

/**
 * Extract Bearer token from Authorization header.
 * Accepts: "Bearer <key>" or raw "<key>"
 */
function extractToken(req: Request): string | null {
	const header = req.headers.get("authorization");
	if (!header) return null;
	if (header.startsWith("Bearer ")) return header.slice(7).trim();
	return header.trim();
}

/** Whether auth is enabled (--admin-key was provided OR admin users exist). */
export async function isAuthEnabled(): Promise<boolean> {
	const config = getConfig();
	// If admin key is provided via CLI, auth is enabled (recovery mode)
	if (config?.adminKey) return true;
	// Otherwise, auth is enabled only if an admin user has been created (TOFU)
	return await AuthService.isInitialized();
}

/**
 * Resolve the caller's identity from the request.
 *
 * Returns null if auth is disabled (dev mode) — callers should
 * treat null as "open access, no restrictions."
 *
 * Returns AuthIdentity on success, or a 401/403 Response on failure.
 */
export async function resolveIdentity(
	req: Request,
): Promise<AuthIdentity | Response | null> {
	// If no admin key AND no admin users, we are in open dev mode / setup mode
	if (!(await isAuthEnabled())) return null;

	const token = extractToken(req);
	if (!token) {
		return Response.json(
			{ error: "Authentication required. Provide Authorization: Bearer <key>" },
			{ status: 401 },
		);
	}

	const config = getConfig();

	// 1. Check bootstrap admin key (from --admin-key CLI flag)
	if (config?.adminKey && token === config.adminKey) {
		return { type: "admin-bootstrap" };
	}

	// 2. Check for JWT (Superuser)
	try {
		const payload = AuthService.verify(token);
		if (typeof payload === "object" && payload.type === "admin") {
			return { type: "admin-user", userId: payload.id as string };
		}
	} catch (_e) {
		// Not a valid JWT, fall through to check DB keys
	}

	// 3. Check database API keys
	const keyRow = await KeyService.validate(token);
	if (!keyRow) {
		return Response.json(
			{ error: "Invalid API key or token" },
			{ status: 401 },
		);
	}

	if (keyRow.scope === "admin") {
		return { type: "admin-key", keyId: keyRow.id };
	}

	const agentIds = keyRow.agent_ids_json
		? (JSON.parse(keyRow.agent_ids_json) as string[])
		: undefined;

	return {
		type: "client-key",
		keyId: keyRow.id,
		agentIds,
	};
}

/** Check if an identity has admin-level access. */
export function isAdmin(identity: AuthIdentity | null): boolean {
	if (identity === null) return true; // Dev mode: everything is open
	return (
		identity.type === "admin-bootstrap" ||
		identity.type === "admin-key" ||
		identity.type === "admin-user"
	);
}

/**
 * Check if a client identity can access a specific agent.
 * Admins can access all agents. Client keys check their scope.
 */
export function canAccessAgent(
	identity: AuthIdentity | null,
	agentId: string,
): boolean {
	if (identity === null) return true; // Dev mode
	if (isAdmin(identity)) return true;
	if (!identity.agentIds) return false; // Client key with no scope → denied
	return identity.agentIds.includes(agentId);
}

// ── Route guard helpers (return Response on failure, undefined on success) ──

/** Require any valid authentication. Returns 401 Response or undefined. */
export async function requireAuth(
	req: Request,
): Promise<AuthIdentity | Response> {
	const identity = await resolveIdentity(req);
	if (identity === null) {
		// Dev mode → synthetic admin identity for handler consistency
		return { type: "admin-bootstrap" } satisfies AuthIdentity;
	}
	return identity; // Either AuthIdentity or 401/403 Response
}

/** Require admin access. Returns 403 Response if client key. */
export async function requireAdmin(
	req: Request,
): Promise<AuthIdentity | Response> {
	const result = await requireAuth(req);
	if (result instanceof Response) return result;
	if (!isAdmin(result)) {
		return Response.json({ error: "Admin access required" }, { status: 403 });
	}
	return result;
}

/**
 * Require access to a specific agent.
 * Admins always pass. Client keys must have the agent in scope.
 */
export async function requireAgentAccess(
	req: Request,
	agentId: string,
): Promise<AuthIdentity | Response> {
	const result = await requireAuth(req);
	if (result instanceof Response) return result;
	if (!canAccessAgent(result, agentId)) {
		return Response.json(
			{ error: "Access denied for this agent" },
			{ status: 403 },
		);
	}
	return result;
}
