import { SecretService } from "./service";

/** GET /api/secrets — list all secrets (values omitted) */
export async function handleSecretList(): Promise<Response> {
	const secrets = await SecretService.list();
	return Response.json(secrets);
}

/** POST /api/secrets — create a new encrypted secret */
export async function handleSecretCreate(req: Request): Promise<Response> {
	const body = await req.json();

	if (!body.name || typeof body.name !== "string") {
		return Response.json(
			{ error: "name is required and must be a string" },
			{ status: 400 },
		);
	}
	if (!body.value || typeof body.value !== "string") {
		return Response.json(
			{ error: "value is required and must be a string" },
			{ status: 400 },
		);
	}

	try {
		const secret = await SecretService.create({
			name: body.name,
			value: body.value,
			description: body.description,
		});
		return Response.json(secret, { status: 201 });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return Response.json({ error: msg }, { status: 500 });
	}
}
