import { t } from "elysia";

export namespace SecretModel {
	export const create = t.Object({
		name: t.String({ minLength: 1 }),
		value: t.String({ minLength: 1 }),
		description: t.Optional(t.String()),
	});

	export type create = typeof create.static;

	export const listResponse = t.Array(
		t.Object({
			id: t.String(),
			name: t.String(),
			description: t.Nullable(t.String()),
			created_at: t.Number(),
			// Value is omitted/masked in list by default in business logic,
			// but we define the schema for what we return.
		}),
	);

	export type listResponse = typeof listResponse.static;
}
