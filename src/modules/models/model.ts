/** Types for the models module — no framework dependencies */

export interface CreateModelInput {
	name: string;
	provider: string;
	type: "chat" | "embedding";
	config?: Record<string, unknown>;
}

export interface ModelRow {
	id: string;
	name: string;
	provider: string;
	type: string;
	config_json: string | null;
	created_at: number;
}
