import { Elysia } from "elysia";
import { SecretModel } from "./model";
import { SecretService } from "./service";

export const secrets = new Elysia({ prefix: "/secrets" })
	.get("/", () => SecretService.list(), {
		response: SecretModel.listResponse,
	})
	.post("/", ({ body }) => SecretService.create(body), {
		body: SecretModel.create,
	});
