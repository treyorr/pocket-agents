/**
 * API routes for Bun.serve() — pure request/response handlers.
 *
 * Follows Bun fullstack docs: per-method handlers, :param routes,
 * Response.json() everywhere. Each route delegates to its service layer.
 *
 * Auth rules (PocketBase-style):
 * - Dev mode (no --admin-key): all routes open, no auth checks.
 * - Prod mode: mutating routes require admin key; chat requires admin or scoped client key.
 *
 * Spread into Bun.serve({ routes: { "/": homepage, ...routes } })
 *
 * @module server/routes
 */

import { AgentService } from "../api/agents";
import * as chat from "../api/chat";
import { CollectionService } from "../api/collections";
import { KeyService } from "../api/keys";
import { ModelService } from "../api/models";
import { EventService, RunService } from "../api/runs";
import { SecretService } from "../api/secrets";
import { ToolService } from "../api/tools";
import { getConfig } from "../config";
import { db } from "../db";
import { embed, getEmbeddingDimensions } from "../runtime/embeddings";
import { executeRun, resumeRunAfterApproval } from "../runtime/executor";
import { ingestFile } from "../runtime/ingestion";
import type { FileRow } from "../shared/types";
import { logger } from "../utils/logger";
import { validateToolArgs } from "../utils/validation";
import { requireAdmin, requireAgentAccess } from "./auth";
import { badRequest, getParams, notFound, serverError } from "./helpers";

export const routes = {
	"/health": () => Response.json({ status: "ok" }),
	"/ready": () => Response.json({ status: "ready" }),

	"/api/info": () =>
		Response.json({
			service: "pocket-agents",
			version: "0.1.0",
			status: "running",
		}),

	// ── Models ──────────────────────────────────────────────
	"/api/models": {
		async GET() {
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
					secret_id: body.secret_id,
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
			if (!(await ModelService.deleteById(id))) {
				return notFound("Model");
			}
			logger.info("Model deleted", { id });
			return Response.json({ ok: true });
		},
	},

	// ── Secrets ─────────────────────────────────────────────
	"/api/secrets": {
		async GET() {
			const secrets = await SecretService.list();
			logger.debug("Listed secrets", { count: secrets.length });
			return Response.json(secrets);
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
				const secret = await SecretService.create({
					name: body.name,
					value: body.value,
					description: body.description,
				});
				logger.info("Secret created", { id: secret.id, name: secret.name });
				return Response.json(secret, { status: 201 });
			} catch (e) {
				return serverError(e, "Secret creation");
			}
		},
	},

	"/api/secrets/:id": {
		async DELETE(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);

			// Check if any models reference this secret
			const linkedModels = await SecretService.getLinkedModels(id);
			if (linkedModels.length > 0) {
				return Response.json(
					{
						error: "Secret is in use by models and cannot be deleted",
						models: linkedModels,
					},
					{ status: 409 },
				);
			}

			if (!(await SecretService.deleteById(id))) {
				return notFound("Secret");
			}
			logger.info("Secret deleted", { id });
			return Response.json({ ok: true });
		},
	},

	// ── Agents ──────────────────────────────────────────────
	"/api/agents": {
		async GET() {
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

	// ── Chat (ephemeral) ────────────────────────────────────
	"/api/agents/:id/chat": {
		async POST(req: Request) {
			const { id } = getParams<{ id: string }>(req);
			const auth = await requireAgentAccess(req, id);
			if (auth instanceof Response) return auth;

			return chat.chat(req, { id });
		},
	},

	// ── API Key Management (admin-only) ─────────────────────
	"/api/admin/keys": {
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

	"/api/admin/keys/:id": {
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
		async GET() {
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
		async GET() {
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
			if (body.type !== "http" && body.type !== "internal") {
				return Response.json(
					{ error: 'type must be "http" or "internal"' },
					{ status: 400 },
				);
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
			const { id } = getParams<{ id: string }>(req);
			const tool = await ToolService.getById(id);
			if (!tool) {
				return notFound("Tool");
			}
			return Response.json(tool);
		},

		async DELETE(req: Request) {
			const auth = await requireAdmin(req);
			if (auth instanceof Response) return auth;

			const { id } = getParams<{ id: string }>(req);
			if (!(await ToolService.deleteById(id))) {
				return notFound("Tool");
			}
			logger.info("Tool deleted", { id });
			return Response.json({ ok: true });
		},
	},

	// ── Tool Playground (test in isolation) ──────────────────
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
			if (!body.parameters || typeof body.parameters !== "object") {
				return Response.json(
					{ error: "parameters object is required" },
					{ status: 400 },
				);
			}

			// Validate input against the tool's JSON Schema
			const schema = JSON.parse(tool.parameters_json);
			const validationError = validateToolArgs(body.parameters, schema);
			if (validationError) {
				return Response.json(
					{ error: `Schema validation failed: ${validationError}` },
					{ status: 400 },
				);
			}

			try {
				const result = await ToolService.test(tool, {
					parameters: body.parameters,
				});
				return Response.json(result);
			} catch (e) {
				return serverError(e, "Tool test");
			}
		},
	},

	// ── Agent Tools (attach/detach/list) ─────────────────────
	"/api/agents/:id/tools": {
		async GET(req: Request) {
			const { id } = getParams<{ id: string }>(req);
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
				return Response.json(
					{ error: result.reason },
					{ status: 409 },
				);
			}
			logger.info("Tool detached from agent", { agentId: id, toolId });
			return Response.json({ ok: true });
		},
	},

	// ── Runs (durable agent execution) ──────────────────────
	"/api/runs": {
		async GET() {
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

			await EventService.log(id, "approval_approved", {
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

			// Resume execution asynchronously
			resumeRunAfterApproval(id).catch((e) => {
				logger.error("Background resume after approval failed", {
					runId: id,
					error: e instanceof Error ? e.message : String(e),
				});
			});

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

			await EventService.log(id, "approval_rejected", {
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

	// ── Agent Runs ──────────────────────────────────────────
	"/api/agents/:id/runs": {
		async GET(req: Request) {
			const { id } = getParams<{ id: string }>(req);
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

			const agent = await AgentService.getById(id);
			if (!agent) {
				return notFound("Agent");
			}

			const body = await req.json();
			if (!body.input || typeof body.input !== "object") {
				return Response.json(
					{ error: "input object is required" },
					{ status: 400 },
				);
			}

			try {
				const run = await RunService.create({
					agent_id: id,
					input: body.input,
					callback_url: body.callback_url,
				});

				// Store callback if provided
				if (body.callback_url && typeof body.callback_url === "string") {
					await db.execute({
						sql: `INSERT INTO run_callbacks (id, run_id, callback_url, include_full_timeline, created_at)
             VALUES (?, ?, ?, ?, ?)`,
						args: [
							crypto.randomUUID(),
							run.id,
							body.callback_url,
							body.include_full_timeline ? 1 : 0,
							Date.now(),
						],
					});
				}

				logger.info("Run created", { runId: run.id, agentId: id });

				// Fire the executor asynchronously — don't block the response
				executeRun(run.id).catch((e) => {
					logger.error("Background run execution failed", {
						runId: run.id,
						error: e instanceof Error ? e.message : String(e),
					});
				});

				return Response.json(run, { status: 201 });
			} catch (e) {
				return serverError(e, "Run creation");
			}
		},
	},

	// ── Events ──────────────────────────────────────────────
	"/api/events": {
		async GET() {
			const events = await EventService.listRecent();
			return Response.json(events);
		},
	},
} as const;
