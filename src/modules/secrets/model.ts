/** Types for the secrets module — no framework dependencies */

export interface CreateSecretInput {
	name: string;
	value: string;
	description?: string;
}

export interface SecretRow {
	id: string;
	name: string;
	description: string | null;
	created_at: number;
}
