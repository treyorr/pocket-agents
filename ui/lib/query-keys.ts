export const queryKeys = {
	agents: ["agents"] as const,
	agent: (id: string | undefined) =>
		id ? (["agents", id] as const) : (["agents", "unknown"] as const),
	models: ["models"] as const,
	secrets: ["secrets"] as const,
};
