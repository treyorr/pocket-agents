/**
 * API routes for Bun.serve() — pure request/response handlers.
 *
 * Follows Bun fullstack docs: per-method handlers, :param routes,
 * Response.json() everywhere. Each route delegates to its service layer.
 *
 * Auth rules:
 * - Bootstrap/session endpoints remain open: /api/auth/init, /api/auth/setup, /api/auth/login
 * - All other /api routes require auth and enforce scope (admin vs client-agent access).
 *
 * Spread into Bun.serve({ routes: { "/": homepage, ...routes } })
 *
 * @module server/routes
 */

import { AgentService } from "../api/agents";
import { AuthService } from "../api/auth";
import { handleChat } from "../api/chat";
import { CollectionService } from "../api/collections";
import { KeyService } from "../api/keys";
import { ModelService } from "../api/models";
import { ProviderKeyService } from "../api/provider-keys";
import { EventService, handleRun, RunService } from "../api/runs";
import { ToolService } from "../api/tools";
import { getAppInfo } from "../app-info";
import { getConfig } from "../config";
import { db } from "../db";
import { embed, getEmbeddingDimensions } from "../runtime/embeddings";
import { ingestFile } from "../runtime/ingestion";
import type { FileRow } from "../shared/types";
import { logger } from "../utils/logger";
import { requireAdmin, requireAgentAccess } from "./auth";
import { badRequest, getParams, notFound, serverError } from "./helpers";

export const routes = {
	"/health": () => Response.json({ status: "ok" }),
	"/ready": () => Response.json({ status: "ready" }),

	"/api/info": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;
			return Response.json(getAppInfo());
		},
	},

	// ── Auth (Superuser) ────────────────────────────────────
	"/api/auth/init": {
		async GET() {
			try {
				const initialized = await AuthService.isInitialized();
				return Response.json({ initialized });
			} catch (e) {
				return serverError(e, "Auth check");
			}
		},
	},

	"/api/auth/setup": {
		async POST(req: Request) {
			const body = await req.json();
			if (!body.email || !body.password) {
				return badRequest("email and password are required");
			}

			try {
				const user = await AuthService.setup(body.email, body.password);
				// Auto-login after setup
				const { token } = await AuthService.login(body.email, body.password);
				return Response.json({ user, token }, { status: 201 });
			} catch (e) {
				const msg = e instanceof Error ? e.message : String(e);
				if (msg.includes("already initialized")) {
					return Response.json({ error: msg }, { status: 403 });
				}
				return serverError(e, "Auth setup");
			}
		},
	},

	"/api/auth/login": {
		async POST(req: Request) {
			const body = await req.json();
			if (!body.email || !body.password) {
				return badRequest("email and password are required");
			}

			try {
				const { token, user } = await AuthService.login(
					body.email,
					body.password,
				);
				return Response.json({ token, user });
			} catch (_e) {
				return Response.json(
					{ error: "Invalid email or password" },
					{ status: 401 },
				);
			}
		},
	},

	"/api/auth/me": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;
			// If we get here, auth is valid (identity attached if we needed it)
			// For now just return "ok" or user info if we attached it to the request?
			// Middleware returns AuthIdentity. If it's admin-bootstrap or admin-key, we confirm access.
			// But for superuser JWT, we need to extract user from token in middleware.
			// Currently requireAdmin checks API keys or CLI flag.
			// We need to UPDATE requireAdmin to check JWT too.
			return Response.json({
				id: typeof auth === "object" ? auth.keyId : "bootstrap",
				type: typeof auth === "object" ? auth.type : "unknown",
			});
		},
	},

	// ── Models ──────────────────────────────────────────────
	"/api/models": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const models = await ModelService.list();
			logger.debug("Listed models", { count: models.length });
			return Response.json(models);
		},

		async POST(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const body = await req.json();

			if (!body.name || typeof body.name !== "string") {
				return Response.json({ error: "name is required" }, { status: 400 });
			}
			if (!body.provider || typeof body.provider !== "string") {
				return Response.json(
					{ error: "provider is required" },
					{ status: 400 },
				);
			}
			if (body.type !== "chat" && body.type !== "embedding") {
				return Response.json(
					{ error: 'type must be "chat" or "embedding"' },
					{ status: 400 },
				);
			}

			try {
				const model = await ModelService.create({
					name: body.name,
					provider: body.provider,
					type: body.type,
					provider_key_id: body.provider_key_id,
					config: body.config,
				});
				logger.info("Model created", { id: model.id, name: model.name });
				return Response.json(model, { status: 201 });
			} catch (e) {
				return serverError(e, "Model creation");
			}
		},
	},

	"/api/models/:id": {
		async DELETE(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);

			// Check for usage before deleting
			const usage = await ModelService.getUsage(id);
			if (usage.agents.length > 0 || usage.collections.length > 0) {
				return Response.json(
					{
						error: "Model is in use and cannot be deleted",
						usage,
					},
					{ status: 409 },
				);
			}

			if (!(await ModelService.deleteById(id))) {
				return notFound("Model");
			}
			logger.info("Model deleted", { id });
			return Response.json({ ok: true });
		},
	},

	// ── Provider Keys ──────────────────────────────────────
	"/api/provider-keys": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const keys = await ProviderKeyService.list();
			logger.debug("Listed provider keys", { count: keys.length });
			return Response.json(keys);
		},

		async POST(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const body = await req.json();

			if (!body.name || typeof body.name !== "string") {
				return Response.json({ error: "name is required" }, { status: 400 });
			}
			if (!body.value || typeof body.value !== "string") {
				return Response.json({ error: "value is required" }, { status: 400 });
			}

			try {
				const key = await ProviderKeyService.create({
					name: body.name,
					value: body.value,
					description: body.description,
				});
				logger.info("Provider key created", { id: key.id, name: key.name });
				return Response.json(key, { status: 201 });
			} catch (e) {
				return serverError(e, "Provider key creation");
			}
		},
	},

	"/api/provider-keys/:id": {
		async DELETE(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);

			// Check if any models reference this key
			const linkedModels = await ProviderKeyService.getLinkedModels(id);
			if (linkedModels.length > 0) {
				return Response.json(
					{
						error: "Key is in use by models and cannot be deleted",
						models: linkedModels,
					},
					{ status: 409 },
				);
			}

			if (!(await ProviderKeyService.deleteById(id))) {
				return notFound("Provider Key");
			}
			logger.info("Provider key deleted", { id });
			return Response.json({ ok: true });
		},
	},

	// ── Agents ──────────────────────────────────────────────
	"/api/agents": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const agents = await AgentService.list();
			logger.debug("Listed agents", { count: agents.length });
			return Response.json(agents);
		},

		async POST(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const body = await req.json();

			if (!body.name || typeof body.name !== "string") {
				return Response.json({ error: "name is required" }, { status: 400 });
			}
			if (!body.chat_model_id || typeof body.chat_model_id !== "string") {
				return Response.json(
					{ error: "chat_model_id is required" },
					{ status: 400 },
				);
			}

			const model = await ModelService.getById(body.chat_model_id);
			if (!model) {
				return Response.json(
					{ error: `Model not found: ${body.chat_model_id}` },
					{ status: 400 },
				);
			}

			try {
				const agent = await AgentService.create({
					name: body.name,
					description: body.description,
					chat_model_id: body.chat_model_id,
					knowledge_collection_id: body.knowledge_collection_id,
					config: body.config,
				});
				logger.info("Agent created", { id: agent.id, name: agent.name });
				return Response.json(agent, { status: 201 });
			} catch (e) {
				return serverError(e, "Agent creation");
			}
		},
	},

	"/api/agents/:id": {
		async GET(req: Request) {
			const { id } = getParams<{ id: string }>(req);
			// Allow admin OR client key with scope for this agent logic
			const auth = await requireAgentAccess(req, id);
			if (auth instanceof Response) return auth;

			const agent = await AgentService.getById(id);
			if (!agent) {
				return notFound("Agent");
			}
			return Response.json(agent);
		},

		async PATCH(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const body = await req.json();

			if (body.chat_model_id) {
				const model = await ModelService.getById(body.chat_model_id);
				if (!model) {
					return Response.json(
						{ error: `Model not found: ${body.chat_model_id}` },
						{ status: 400 },
					);
				}
			}

			try {
				const agent = await AgentService.update(id, {
					name: body.name,
					description: body.description,
					chat_model_id: body.chat_model_id,
					knowledge_collection_id: body.knowledge_collection_id,
					config: body.config,
				});
				if (!agent) {
					return notFound("Agent");
				}
				logger.info("Agent updated", { id: agent.id, name: agent.name });
				return Response.json(agent);
			} catch (e) {
				return serverError(e, "Agent update");
			}
		},

		async DELETE(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			if (!(await AgentService.deleteById(id))) {
				return notFound("Agent");
			}
			logger.info("Agent deleted", { id });
			return Response.json({ ok: true });
		},
	},

	// ── Chat (streaming, ephemeral) ────────────────────────
	"/api/agents/:id/chat": {
		async POST(req: Request) {
			const { id } = getParams<{ id: string }>(req);
			const auth = await requireAgentAccess(req, id);
			if (auth instanceof Response) return auth;

			return handleChat(req, { id });
		},
	},

	// ── API Key Management (admin-only) ─────────────────────
	"/api/admin/api-keys": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const keys = await KeyService.list();
			logger.debug("Listed API keys", { count: keys.length });
			return Response.json(keys);
		},

		async POST(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const body = await req.json();

			if (!body.name || typeof body.name !== "string") {
				return Response.json({ error: "name is required" }, { status: 400 });
			}
			if (body.scope !== "admin" && body.scope !== "client") {
				return Response.json(
					{ error: 'scope must be "admin" or "client"' },
					{ status: 400 },
				);
			}
			if (body.scope === "client" && body.agent_ids) {
				if (
					!Array.isArray(body.agent_ids) ||
					!body.agent_ids.every((id: unknown) => typeof id === "string")
				) {
					return Response.json(
						{ error: "agent_ids must be an array of strings" },
						{ status: 400 },
					);
				}
			}

			try {
				const key = await KeyService.create({
					name: body.name,
					scope: body.scope,
					agent_ids: body.agent_ids,
				});
				logger.info("API key created", {
					id: key.id,
					scope: key.scope,
					name: key.name,
				});
				return Response.json(key, { status: 201 });
			} catch (e) {
				return serverError(e, "API key creation");
			}
		},
	},

	"/api/admin/api-keys/:id": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const key = await KeyService.getById(id);
			if (!key) {
				return notFound("API key");
			}
			return Response.json(key);
		},

		async DELETE(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			if (!(await KeyService.revoke(id))) {
				return notFound("API key");
			}
			logger.info("API key revoked", { id });
			return Response.json({ ok: true });
		},
	},

	// ── Collections (Knowledge Bases) ─────────────────────────
	"/api/collections": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const collections = await CollectionService.list();
			logger.debug("Listed collections", { count: collections.length });
			return Response.json(collections);
		},

		async POST(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const body = await req.json();

			if (!body.name || typeof body.name !== "string") {
				return Response.json({ error: "name is required" }, { status: 400 });
			}
			if (
				!body.embedding_model_id ||
				typeof body.embedding_model_id !== "string"
			) {
				return Response.json(
					{ error: "embedding_model_id is required" },
					{ status: 400 },
				);
			}

			const model = await ModelService.getById(body.embedding_model_id);
			if (!model) {
				return Response.json(
					{ error: `Embedding model not found: ${body.embedding_model_id}` },
					{ status: 400 },
				);
			}
			if (model.type !== "embedding") {
				return Response.json(
					{
						error: `Model "${model.name}" is type "${model.type}", expected "embedding"`,
					},
					{ status: 400 },
				);
			}

			try {
				const dimensions = getEmbeddingDimensions(model.name);
				const collection = await CollectionService.create(
					{
						name: body.name,
						description: body.description,
						embedding_model_id: body.embedding_model_id,
					},
					dimensions,
				);
				logger.info("Collection created", {
					id: collection.id,
					name: collection.name,
				});
				return Response.json(collection, { status: 201 });
			} catch (e) {
				return serverError(e, "Collection creation");
			}
		},
	},

	"/api/collections/:id": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const collection = await CollectionService.getById(id);
			if (!collection) {
				return notFound("Collection");
			}
			return Response.json(collection);
		},

		async PATCH(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const body = await req.json();

			try {
				const collection = await CollectionService.update(id, {
					name: body.name,
					description: body.description,
				});
				if (!collection) {
					return notFound("Collection");
				}
				logger.info("Collection updated", {
					id: collection.id,
					name: collection.name,
				});
				return Response.json(collection);
			} catch (e) {
				return serverError(e, "Collection update");
			}
		},

		async DELETE(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			if (!(await CollectionService.deleteById(id))) {
				return notFound("Collection");
			}
			logger.info("Collection deleted", { id });
			return Response.json({ ok: true });
		},
	},

	// ── Collection Documents ──────────────────────────────────
	"/api/collections/:id/documents": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const collection = await CollectionService.getById(id);
			if (!collection) {
				return notFound("Collection");
			}

			const files = await CollectionService.listFiles(id);
			const items = await CollectionService.listItems(id);
			return Response.json({ files, items });
		},
	},

	// ── Collection Search (RAG Tester) ────────────────────────
	"/api/collections/:id/search": {
		async POST(req: Request) {
			// Search could be allowed for agents... but for now restrict to admin/UI usage?
			// Or check agent access if we link collections to agents.
			// For now, let's keep it Admin-only as it's a "Tester" feature in UI.
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const collection = await CollectionService.getById(id);
			if (!collection) {
				return notFound("Collection");
			}

			const body = await req.json();
			if (!body.query || typeof body.query !== "string") {
				return badRequest("query is required");
			}

			const k = typeof body.k === "number" && body.k > 0 ? body.k : 5;

			try {
				// Embed the query using the collection's embedding model
				const embedResult = await embed(collection.embedding_model_id, [
					body.query,
				]);
				const queryEmbedding = embedResult.embeddings[0];
				if (!queryEmbedding) {
					return Response.json(
						{ error: "Failed to generate query embedding" },
						{ status: 500 },
					);
				}

				// Vector similarity search
				const results = await CollectionService.search(id, queryEmbedding, k);
				return Response.json({ results });
			} catch (e) {
				return serverError(e, "Collection search");
			}
		},
	},

	// ── File Upload ───────────────────────────────────────────
	"/api/files": {
		async POST(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const formData = await req.formData();
			const file = formData.get("file") as File | null;
			const collectionId = formData.get("collection_id") as string | null;

			if (!file || !(file instanceof File)) {
				return Response.json(
					{ error: "file is required (multipart form)" },
					{ status: 400 },
				);
			}
			if (!collectionId) {
				return Response.json(
					{ error: "collection_id is required" },
					{ status: 400 },
				);
			}

			const collection = await CollectionService.getById(collectionId);
			if (!collection) {
				return Response.json(
					{ error: `Collection not found: ${collectionId}` },
					{ status: 400 },
				);
			}

			try {
				const config = getConfig();
				const fileId = `file_${crypto.randomUUID()}`;
				const storagePath = `${config.dataDir}/files/${fileId}`;

				// Ensure files directory exists and write file
				const filesDir = `${config.dataDir}/files`;
				await Bun.write(`${filesDir}/.keep`, ""); // ensures dir exists
				await Bun.write(storagePath, file);

				// Insert file record
				await db.execute({
					sql: `INSERT INTO files (id, filename, mime_type, collection_id, storage_path, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
					args: [
						fileId,
						file.name,
						file.type || "application/octet-stream",
						collectionId,
						storagePath,
						Date.now(),
					],
				});

				logger.info("File uploaded", {
					fileId,
					filename: file.name,
					collectionId,
				});

				// Start ingestion (async — don't block the response)
				ingestFile(fileId, collection.embedding_model_id).catch((e) => {
					logger.error("Background ingestion failed", {
						fileId,
						error: e instanceof Error ? e.message : String(e),
					});
				});

				const fileResult = await db.execute({
					sql: "SELECT * FROM files WHERE id = ?",
					args: [fileId],
				});
				const fileRow = fileResult.rows[0] as unknown as FileRow;
				return Response.json(fileRow, { status: 201 });
			} catch (e) {
				return serverError(e, "File upload");
			}
		},
	},

	"/api/files/:id": {
		async DELETE(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			if (!(await CollectionService.deleteFile(id))) {
				return notFound("File");
			}
			logger.info("File deleted", { id });
			return Response.json({ ok: true });
		},
	},

	"/api/files/:id/retry": {
		async POST(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const file = await CollectionService.resetFileForRetry(id);
			if (!file) {
				return Response.json(
					{ error: "File not found or not in failed state" },
					{ status: 400 },
				);
			}

			// Look up the collection's embedding model
			const collection = await CollectionService.getById(file.collection_id);
			if (!collection) {
				return Response.json(
					{ error: "Collection not found" },
					{ status: 500 },
				);
			}

			// Re-trigger ingestion
			ingestFile(id, collection.embedding_model_id).catch((e) => {
				logger.error("Retry ingestion failed", {
					fileId: id,
					error: e instanceof Error ? e.message : String(e),
				});
			});

			logger.info("File retry triggered", { id });
			return Response.json(file);
		},
	},

	// ── Tools ────────────────────────────────────────────────
	"/api/tools": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const tools = await ToolService.list();
			logger.debug("Listed tools", { count: tools.length });
			return Response.json(tools);
		},

		async POST(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const body = await req.json();

			if (!body.name || typeof body.name !== "string") {
				return Response.json({ error: "name is required" }, { status: 400 });
			}
			if (!body.description || typeof body.description !== "string") {
				return Response.json(
					{ error: "description is required" },
					{ status: 400 },
				);
			}
			if (!body.parameters || typeof body.parameters !== "object") {
				return Response.json(
					{ error: "parameters (JSON Schema object) is required" },
					{ status: 400 },
				);
			}
			if (body.type !== "http") {
				return Response.json({ error: 'type must be "http"' }, { status: 400 });
			}
			if (!body.config || typeof body.config !== "object") {
				return Response.json({ error: "config is required" }, { status: 400 });
			}
			if (body.type === "http" && (!body.config.url || !body.config.method)) {
				return Response.json(
					{ error: "http tools require config.url and config.method" },
					{ status: 400 },
				);
			}

			try {
				const tool = await ToolService.create({
					name: body.name,
					description: body.description,
					parameters: body.parameters,
					type: body.type,
					config: body.config,
					requires_approval: body.requires_approval ?? false,
				});
				logger.info("Tool created", { id: tool.id, name: tool.name });
				return Response.json(tool, { status: 201 });
			} catch (e) {
				return serverError(e, "Tool creation");
			}
		},
	},

	"/api/tools/:id": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const tool = await ToolService.getById(id);
			if (!tool) {
				return notFound("Tool");
			}
			return Response.json(tool);
		},

		async PATCH(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const body = await req.json();

			try {
				const tool = await ToolService.update(id, {
					description: body.description,
					parameters: body.parameters,
					config: body.config,
					requires_approval: body.requires_approval,
				});
				if (!tool) {
					return notFound("Tool");
				}
				logger.info("Tool updated", { id: tool.id, name: tool.name });
				return Response.json(tool);
			} catch (e) {
				return serverError(e, "Tool update");
			}
		},

		async DELETE(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const result = await ToolService.deleteById(id);
			if (result.error) {
				return Response.json({ error: result.error }, { status: 403 });
			}
			if (!result.deleted) {
				return notFound("Tool");
			}
			logger.info("Tool deleted", { id });
			return Response.json({ ok: true });
		},
	},

	"/api/tools/:id/test": {
		async POST(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const tool = await ToolService.getById(id);
			if (!tool) {
				return notFound("Tool");
			}

			const body = await req.json();
			const parameters =
				body && typeof body.parameters === "object" && body.parameters !== null
					? (body.parameters as Record<string, unknown>)
					: null;
			if (!parameters) {
				return badRequest("parameters object is required");
			}

			try {
				const result = await ToolService.test(tool, { parameters });
				return Response.json(result);
			} catch (e) {
				return serverError(e, "Tool test");
			}
		},
	},

	// ── Tool Execution (Client-Side Trigger) ─────────────────
	"/api/tools/execute": {
		async POST(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const body = await req.json();

			if (!body.tool || typeof body.tool !== "string") {
				return badRequest("tool name is required");
			}

			const tools = await ToolService.list();
			const toolRow = tools.find((t) => t.name === body.tool);

			if (!toolRow) {
				return notFound(`Tool ${body.tool}`);
			}

			try {
				const { executeTool } = await import("../runtime/tools");
				const result = await executeTool(toolRow, body.args || {});

				return Response.json(result);
			} catch (e) {
				return serverError(e, "Tool execution");
			}
		},
	},

	// ── Agent Tools (attach/detach/list) ─────────────────────
	"/api/agents/:id/tools": {
		async GET(req: Request) {
			const { id } = getParams<{ id: string }>(req);
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const agent = await AgentService.getById(id);
			if (!agent) {
				return notFound("Agent");
			}
			const tools = await ToolService.listForAgent(id);
			return Response.json(tools);
		},

		async POST(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const body = await req.json();

			if (!body.tool_id || typeof body.tool_id !== "string") {
				return badRequest("tool_id is required");
			}

			const agent = await AgentService.getById(id);
			if (!agent) {
				return notFound("Agent");
			}

			const tool = await ToolService.getById(body.tool_id);
			if (!tool) {
				return notFound("Tool");
			}

			try {
				await ToolService.attachToAgent(id, body.tool_id);
				logger.info("Tool attached to agent", {
					agentId: id,
					toolId: body.tool_id,
				});
				return Response.json({ ok: true }, { status: 201 });
			} catch (e) {
				return serverError(e, "Tool attach");
			}
		},
	},

	"/api/agents/:id/tools/:toolId": {
		async DELETE(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id, toolId } = getParams<{ id: string; toolId: string }>(req);
			const result = await ToolService.detachFromAgent(id, toolId);
			if (result.blocked) {
				return Response.json({ error: result.reason }, { status: 409 });
			}
			logger.info("Tool detached from agent", { agentId: id, toolId });
			return Response.json({ ok: true });
		},
	},

	// ── Runs (durable agent execution) ──────────────────────
	"/api/runs": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const runs = await RunService.list();
			logger.debug("Listed runs", { count: runs.length });
			return Response.json(runs);
		},
	},

	"/api/runs/:id": {
		async GET(req: Request) {
			const { id } = getParams<{ id: string }>(req);
			const run = await RunService.getById(id);
			if (!run) {
				return notFound("Run");
			}
			const auth = await requireAgentAccess(req, run.agent_id);
			if (auth instanceof Response) return auth;
			return Response.json(run);
		},

		async DELETE(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			if (!(await RunService.deleteById(id))) {
				return notFound("Run");
			}
			logger.info("Run deleted", { id });
			return Response.json({ ok: true });
		},
	},

	"/api/runs/:id/events": {
		async GET(req: Request) {
			const { id } = getParams<{ id: string }>(req);
			const run = await RunService.getById(id);
			if (!run) {
				return notFound("Run");
			}
			const auth = await requireAgentAccess(req, run.agent_id);
			if (auth instanceof Response) return auth;
			const events = await EventService.listForRun(id);
			return Response.json(events);
		},
	},

	// ── HITL: Approve / Reject pending tool calls ───────────
	"/api/runs/:id/approve": {
		async POST(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const run = await RunService.getById(id);
			if (!run) {
				return notFound("Run");
			}
			if (run.status !== "awaiting_approval") {
				return Response.json(
					{ error: `Run is "${run.status}", not "awaiting_approval"` },
					{ status: 409 },
				);
			}

			const body = await req.json().catch(() => ({}));

			// Allow payload override for admin to fix agent hallucinations
			let pendingCall = run.pending_tool_call_json
				? JSON.parse(run.pending_tool_call_json)
				: null;
			if (body.payload_json && pendingCall) {
				pendingCall = { ...pendingCall, arguments: body.payload_json };
			}

			await EventService.log(id, "CUSTOM", {
				subtype: "approval_approved",
				original_call: run.pending_tool_call_json
					? JSON.parse(run.pending_tool_call_json)
					: null,
				overridden: Boolean(body.payload_json),
				approved_call: pendingCall,
			});

			// Transition back to running
			const updated = await RunService.updateStatus(id, "running", {
				pending_tool_call_json: pendingCall
					? JSON.stringify(pendingCall)
					: null,
			});
			logger.info("Run approved", { runId: id });

			return Response.json(updated);
		},
	},

	"/api/runs/:id/reject": {
		async POST(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			const run = await RunService.getById(id);
			if (!run) {
				return notFound("Run");
			}
			if (run.status !== "awaiting_approval") {
				return Response.json(
					{ error: `Run is "${run.status}", not "awaiting_approval"` },
					{ status: 409 },
				);
			}

			const body = await req.json().catch(() => ({}));
			const reason = body.reason || "Rejected by admin";

			await EventService.log(id, "CUSTOM", {
				subtype: "approval_rejected",
				pending_call: run.pending_tool_call_json
					? JSON.parse(run.pending_tool_call_json)
					: null,
				reason,
			});

			const updated = await RunService.updateStatus(id, "failed", {
				output_json: JSON.stringify({ error: "Tool call rejected", reason }),
				pending_tool_call_json: null,
			});
			logger.info("Run rejected", { runId: id, reason });
			return Response.json(updated);
		},
	},

	// ── Platform Stats (dashboard analytics) ───────────────
	"/api/stats": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			try {
				// Core counts — these tables always exist
				const [agentCount, modelCount, collectionCount, toolCount] =
					await Promise.all([
						db
							.execute("SELECT COUNT(*) as count FROM agents")
							.then((r) => Number(r.rows[0]?.count ?? 0)),
						db
							.execute("SELECT COUNT(*) as count FROM models")
							.then((r) => Number(r.rows[0]?.count ?? 0)),
						db
							.execute("SELECT COUNT(*) as count FROM collections")
							.then((r) => Number(r.rows[0]?.count ?? 0)),
						db
							.execute("SELECT COUNT(*) as count FROM tools")
							.then((r) => Number(r.rows[0]?.count ?? 0)),
					]);

				// Run aggregation — doesn't depend on token columns
				const [runStats, runsToday, recentErrors] = await Promise.all([
					db.execute(
						`SELECT
              COUNT(*) as total,
              SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
              SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
              SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END) as running,
              AVG(CASE WHEN status IN ('completed', 'failed') THEN updated_at - created_at ELSE NULL END) as avg_duration_ms
            FROM runs`,
					),
					db
						.execute({
							sql: "SELECT COUNT(*) as count FROM runs WHERE created_at > ?",
							args: [Date.now() - 86400000],
						})
						.then((r) => Number(r.rows[0]?.count ?? 0)),
					db.execute(
						`SELECT id, agent_id, status, output_json, created_at
            FROM runs WHERE status = 'failed'
            ORDER BY created_at DESC LIMIT 10`,
					),
				]);

				// Token aggregation — uses columns added by migration, so fail gracefully
				let tokenRow: Record<string, unknown> = {
					total_prompt: 0,
					total_completion: 0,
					total_tokens: 0,
				};
				try {
					const tokenUsage = await db.execute(
						`SELECT
              COALESCE(SUM(tokens_prompt), 0) as total_prompt,
              COALESCE(SUM(tokens_completion), 0) as total_completion,
              COALESCE(SUM(tokens_total), 0) as total_tokens
            FROM runs WHERE status = 'completed'`,
					);
					if (tokenUsage.rows[0]) {
						tokenRow = tokenUsage.rows[0] as Record<string, unknown>;
					}
				} catch (tokenErr) {
					logger.warn(
						"Token aggregation query failed (columns may not exist yet)",
						{
							error:
								tokenErr instanceof Error ? tokenErr.message : String(tokenErr),
						},
					);
				}

				const runRow = runStats.rows[0] as Record<string, unknown> | undefined;

				return Response.json({
					counts: {
						agents: agentCount,
						models: modelCount,
						collections: collectionCount,
						tools: toolCount,
					},
					runs: {
						total: Number(runRow?.total ?? 0),
						completed: Number(runRow?.completed ?? 0),
						failed: Number(runRow?.failed ?? 0),
						running: Number(runRow?.running ?? 0),
						today: runsToday,
						avg_duration_ms: runRow?.avg_duration_ms
							? Math.round(Number(runRow.avg_duration_ms))
							: null,
					},
					tokens: {
						total_prompt: Number(tokenRow.total_prompt ?? 0),
						total_completion: Number(tokenRow.total_completion ?? 0),
						total: Number(tokenRow.total_tokens ?? 0),
					},
					recent_errors: recentErrors.rows.map((row) => {
						const r = row as unknown as {
							id: string;
							agent_id: string;
							output_json: string | null;
							created_at: number;
						};
						return {
							id: r.id,
							agent_id: r.agent_id,
							error: r.output_json
								? (() => {
										try {
											return JSON.parse(r.output_json)?.error;
										} catch {
											return "Unknown error";
										}
									})()
								: "Unknown error",
							created_at: r.created_at,
						};
					}),
				});
			} catch (e) {
				return serverError(e, "Stats aggregation");
			}
		},
	},

	// ── Agent Runs (streaming, durable) ────────────────────
	"/api/agents/:id/runs": {
		async GET(req: Request) {
			const { id } = getParams<{ id: string }>(req);
			const auth = await requireAgentAccess(req, id);
			if (auth instanceof Response) return auth;

			const agent = await AgentService.getById(id);
			if (!agent) {
				return notFound("Agent");
			}
			const runs = await RunService.listForAgent(id);
			return Response.json(runs);
		},

		async POST(req: Request) {
			const { id } = getParams<{ id: string }>(req);
			const auth = await requireAgentAccess(req, id);
			if (auth instanceof Response) return auth;

			return handleRun(req, { id });
		},
	},

	// ── Events ──────────────────────────────────────────────
	"/api/events": {
		async GET(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const events = await EventService.listRecent();
			return Response.json(events);
		},
	},
} as const;
