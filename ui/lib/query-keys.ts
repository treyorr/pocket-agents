export const queryKeys = {
	agents: ["agents"] as const,
	agent: (id: string | undefined) =>
		id ? (["agents", id] as const) : (["agents", "unknown"] as const),
	models: ["models"] as const,
	secrets: ["secrets"] as const,
	collections: ["collections"] as const,
	collection: (id: string | undefined) =>
		id
			? (["collections", id] as const)
			: (["collections", "unknown"] as const),
	collectionDocuments: (id: string | undefined) =>
		id
			? (["collections", id, "documents"] as const)
			: (["collections", "unknown", "documents"] as const),
};
