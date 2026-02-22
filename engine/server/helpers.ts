/**
 * Route helpers — typed request param extraction and shared
 * error/response builders for Bun.serve() route handlers.
 *
 * Eliminates repeated `(req as { params: ... }).params` casts
 * and duplicated catch-block error formatting across routes.
 *
 * @module server/helpers
 */

import { logger } from "../utils/logger";

/**
 * Extract typed route params from a Bun.serve() request.
 * Bun injects a `params` property on Request objects for :param routes.
 */
export function getParams<T extends Record<string, string>>(req: Request): T {
	return (req as unknown as { params: T }).params;
}

/** Standard 404 response for a missing entity. */
export function notFound(entity: string): Response {
	return Response.json({ error: `${entity} not found` }, { status: 404 });
}

/** Standard 400 response for a validation error. */
export function badRequest(message: string): Response {
	return Response.json({ error: message }, { status: 400 });
}

/**
 * Wrap a route handler's catch block — logs the error and returns
 * a 500 JSON response. Keeps route handlers focused on happy path.
 */
export function serverError(e: unknown, context: string): Response {
	const msg = e instanceof Error ? e.message : String(e);
	logger.error(`${context} failed`, { error: msg });
	return Response.json({ error: msg }, { status: 500 });
}
