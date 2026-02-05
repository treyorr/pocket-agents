import { Elysia } from "elysia";
import { ModelModel } from "./model";
import { ModelService } from "./service";

export const models = new Elysia({ prefix: "/models" })
	.get("/", () => ModelService.list(), {
		response: ModelModel.listResponse,
	})
	.post("/", ({ body }) => ModelService.create(body), {
		body: ModelModel.create,
	});
