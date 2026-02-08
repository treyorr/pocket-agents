/**
 * API routes for Bun.serve() — pure request/response handlers.
 *
 * Follows Bun fullstack docs: per-method handlers, :param routes,
 * Response.json() everywhere. Each route delegates to its service layer.
 *
 * Spread into Bun.serve({ routes: { "/": homepage, ...routes } })
 *
 * @module server/routes
 */

import { AgentService } from "../api/agents";
import * as chat from "../api/chat";
import { ModelService } from "../api/models";
import { SecretService } from "../api/secrets";
import { logger } from "../utils/logger";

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
    GET() {
      const models = ModelService.list();
      logger.debug("Listed models", { count: models.length });
      return Response.json(models);
    },

    async POST(req: Request) {
      const body = await req.json();

      if (!body.name || typeof body.name !== "string") {
        return Response.json({ error: "name is required" }, { status: 400 });
      }
      if (!body.provider || typeof body.provider !== "string") {
        return Response.json({ error: "provider is required" }, { status: 400 });
      }
      if (body.type !== "chat" && body.type !== "embedding") {
        return Response.json({ error: 'type must be "chat" or "embedding"' }, { status: 400 });
      }

      try {
        const model = ModelService.create({
          name: body.name,
          provider: body.provider,
          type: body.type,
          secret_id: body.secret_id,
          config: body.config,
        });
        logger.info("Model created", { id: model.id, name: model.name });
        return Response.json(model, { status: 201 });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        logger.error("Model creation failed", { error: msg });
        return Response.json({ error: msg }, { status: 500 });
      }
    },
  },

  "/api/models/:id": {
    DELETE(req: Request) {
      const { id } = (req as any).params;
      if (!ModelService.deleteById(id)) {
        return Response.json({ error: "Model not found" }, { status: 404 });
      }
      logger.info("Model deleted", { id });
      return Response.json({ ok: true });
    },
  },

  // ── Secrets ─────────────────────────────────────────────
  "/api/secrets": {
    GET() {
      const secrets = SecretService.list();
      logger.debug("Listed secrets", { count: secrets.length });
      return Response.json(secrets);
    },

    async POST(req: Request) {
      const body = await req.json();

      if (!body.name || typeof body.name !== "string") {
        return Response.json({ error: "name is required" }, { status: 400 });
      }
      if (!body.value || typeof body.value !== "string") {
        return Response.json({ error: "value is required" }, { status: 400 });
      }

      try {
        const secret = SecretService.create({
          name: body.name,
          value: body.value,
          description: body.description,
        });
        logger.info("Secret created", { id: secret.id, name: secret.name });
        return Response.json(secret, { status: 201 });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        logger.error("Secret creation failed", { error: msg });
        return Response.json({ error: msg }, { status: 500 });
      }
    },
  },

  "/api/secrets/:id": {
    DELETE(req: Request) {
      const { id } = (req as any).params;
      if (!SecretService.deleteById(id)) {
        return Response.json({ error: "Secret not found" }, { status: 404 });
      }
      logger.info("Secret deleted", { id });
      return Response.json({ ok: true });
    },
  },

  // ── Agents ──────────────────────────────────────────────
  "/api/agents": {
    GET() {
      const agents = AgentService.list();
      logger.debug("Listed agents", { count: agents.length });
      return Response.json(agents);
    },

    async POST(req: Request) {
      const body = await req.json();

      if (!body.name || typeof body.name !== "string") {
        return Response.json({ error: "name is required" }, { status: 400 });
      }
      if (!body.chat_model_id || typeof body.chat_model_id !== "string") {
        return Response.json({ error: "chat_model_id is required" }, { status: 400 });
      }

      const model = ModelService.getById(body.chat_model_id);
      if (!model) {
        return Response.json({ error: `Model not found: ${body.chat_model_id}` }, { status: 400 });
      }

      try {
        const agent = AgentService.create({
          name: body.name,
          description: body.description,
          chat_model_id: body.chat_model_id,
          knowledge_collection_id: body.knowledge_collection_id,
          config: body.config,
        });
        logger.info("Agent created", { id: agent.id, name: agent.name });
        return Response.json(agent, { status: 201 });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        logger.error("Agent creation failed", { error: msg });
        return Response.json({ error: msg }, { status: 500 });
      }
    },
  },

  "/api/agents/:id": {
    GET(req: Request) {
      const { id } = (req as any).params;
      const agent = AgentService.getById(id);
      if (!agent) {
        return Response.json({ error: "Agent not found" }, { status: 404 });
      }
      return Response.json(agent);
    },

    async PATCH(req: Request) {
      const { id } = (req as any).params;
      const body = await req.json();

      if (body.chat_model_id) {
        const model = ModelService.getById(body.chat_model_id);
        if (!model) {
          return Response.json({ error: `Model not found: ${body.chat_model_id}` }, { status: 400 });
        }
      }

      try {
        const agent = AgentService.update(id, {
          name: body.name,
          description: body.description,
          chat_model_id: body.chat_model_id,
          knowledge_collection_id: body.knowledge_collection_id,
          config: body.config,
        });
        if (!agent) {
          return Response.json({ error: "Agent not found" }, { status: 404 });
        }
        logger.info("Agent updated", { id: agent.id, name: agent.name });
        return Response.json(agent);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        logger.error("Agent update failed", { id, error: msg });
        return Response.json({ error: msg }, { status: 500 });
      }
    },

    DELETE(req: Request) {
      const { id } = (req as any).params;
      if (!AgentService.deleteById(id)) {
        return Response.json({ error: "Agent not found" }, { status: 404 });
      }
      logger.info("Agent deleted", { id });
      return Response.json({ ok: true });
    },
  },

  // ── Chat (ephemeral) ────────────────────────────────────
  "/api/agents/:id/chat": {
    POST(req: Request) {
      const { id } = (req as any).params;
      return chat.chat(req, { id });
    },
  },
} as const;
