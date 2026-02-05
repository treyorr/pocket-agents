import { ModelService } from "./service";

/** GET /api/models — list all registered models */
export async function handleModelList(): Promise<Response> {
	const models = await ModelService.list();
	return Response.json(models);
}

/** POST /api/models — register a new model */
export async function handleModelCreate(req: Request): Promise<Response> {
	const body = await req.json();

	// Basic validation
	if (!body.name || typeof body.name !== "string") {
		return Response.json(
			{ error: "name is required and must be a string" },
			{ status: 400 },
		);
	}
	if (!body.provider || typeof body.provider !== "string") {
		return Response.json(
			{ error: "provider is required and must be a string" },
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
			config: body.config,
		});
		return Response.json(model, { status: 201 });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return Response.json({ error: msg }, { status: 500 });
	}
}
