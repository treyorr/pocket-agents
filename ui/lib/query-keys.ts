export const queryKeys = {
	agents: ["agents"] as const,
	agent: (id: string | undefined) =>
		id ? (["agents", id] as const) : (["agents", "unknown"] as const),
	agentTools: (id: string | undefined) =>
		id
			? (["agents", id, "tools"] as const)
			: (["agents", "unknown", "tools"] as const),
	agentRuns: (id: string | undefined) =>
		id
			? (["agents", id, "runs"] as const)
			: (["agents", "unknown", "runs"] as const),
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
	tools: ["tools"] as const,
	tool: (id: string | undefined) =>
		id ? (["tools", id] as const) : (["tools", "unknown"] as const),
	runs: ["runs"] as const,
	run: (id: string | undefined) =>
		id ? (["runs", id] as const) : (["runs", "unknown"] as const),
	runEvents: (id: string | undefined) =>
		id
			? (["runs", id, "events"] as const)
			: (["runs", "unknown", "events"] as const),
	events: ["events"] as const,
	apiKeys: ["apiKeys"] as const,
	apiKey: (id: string | undefined) =>
		id ? (["apiKeys", id] as const) : (["apiKeys", "unknown"] as const),
};
