/**
 * API Router — composes all resource routes into a single object for Bun.serve().
 *
 * Static routes go into `staticRoutes` (Bun's native route table).
 * Parameterized routes (e.g. /api/agents/:id) are handled by `matchDynamic()`.
 *
 * To add a new resource:
 *   1. Create engine/api/foo.ts with service + handlers
 *   2. Add static routes below
 *   3. If it needs path params, add a pattern to dynamicRoutes
 */

import { logger } from "../utils/logger";
import * as agents from "./agents";
import * as chat from "./chat";
import * as models from "./models";
import * as secrets from "./secrets";

// ── Types ───────────────────────────────────────────────────

type Handler = (
	req: Request,
	params: Record<string, string>,
) => Response | Promise<Response>;

interface DynamicRoute {
	pattern: RegExp;
	/** Map of HTTP method → handler */
	methods: Record<string, Handler>;
}

// ── Static Routes (exact path match) ────────────────────────

export const staticRoutes = {
	"/api/models": {
		GET: models.list,
		POST: models.create,
	},
	"/api/secrets": {
		GET: secrets.list,
		POST: secrets.create,
	},
	"/api/agents": {
		GET: agents.list,
		POST: agents.create,
	},
} as const;

// ── Dynamic Routes (path params via regex) ──────────────────

const dynamicRoutes: DynamicRoute[] = [
	// /api/agents/:id/chat — ephemeral conversation (must come before generic :id)
	{
		pattern: /^\/api\/agents\/([^/]+)\/chat$/,
		methods: {
			POST: (req, p) => chat.chat(req, p as { id: string }),
		},
	},
	// /api/agents/:id — CRUD
	{
		pattern: /^\/api\/agents\/([^/]+)$/,
		methods: {
			GET: (req, p) => agents.get(req, p as { id: string }),
			PATCH: (req, p) => agents.update(req, p as { id: string }),
			DELETE: (req, p) => agents.remove(req, p as { id: string }),
		},
	},
	// /api/models/:id — delete
	{
		pattern: /^\/api\/models\/([^/]+)$/,
		methods: {
			DELETE: (req, p) => models.remove(req, p as { id: string }),
		},
	},
	// /api/secrets/:id — delete
	{
		pattern: /^\/api\/secrets\/([^/]+)$/,
		methods: {
			DELETE: (req, p) => secrets.remove(req, p as { id: string }),
		},
	},
];

/**
 * Attempt to match a request against parameterized API routes.
 * Returns a Response if matched, null otherwise.
 */
export function matchDynamic(
	req: Request,
	url: URL,
): Response | Promise<Response> | null {
	for (const route of dynamicRoutes) {
		const match = url.pathname.match(route.pattern);
		if (!match) continue;

		const handler = route.methods[req.method];
		if (!handler) {
			logger.warn("Method not allowed", {
				method: req.method,
				path: url.pathname,
			});
			return Response.json({ error: "Method not allowed" }, { status: 405 });
		}

		logger.debug("Matched dynamic route", {
			method: req.method,
			path: url.pathname,
		});
		// First capture group → id (extend if needed for multi-param routes)
		return handler(req, { id: match[1] as string });
	}
	return null;
}
