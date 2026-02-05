import { t } from "elysia";

export namespace ModelModel {
	export const create = t.Object({
		name: t.String({ minLength: 1 }),
		provider: t.String({ minLength: 1 }),
		type: t.Union([t.Literal("chat"), t.Literal("embedding")]),
		config: t.Optional(t.Record(t.String(), t.Any())),
	});

	export type create = typeof create.static;

	export const listResponse = t.Array(
		t.Object({
			id: t.String(),
			name: t.String(),
			provider: t.String(),
			type: t.String(),
			config_json: t.Nullable(t.String()),
			created_at: t.Number(),
		}),
	);

	export type listResponse = typeof listResponse.static;
}
