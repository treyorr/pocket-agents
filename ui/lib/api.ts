/**
 * Generic fetch wrapper for the PocketAgents API.
 * Provides typed GET / POST / PATCH / DELETE helpers with error handling.
 */

const API_BASE = "/api";

export class ApiError extends Error {
	constructor(
		public status: number,
		message: string,
	) {
		super(message);
		this.name = "ApiError";
	}
}

async function handleResponse<T>(res: Response): Promise<T> {
	if (!res.ok) {
		const body = await res.json().catch(() => ({ error: res.statusText }));
		throw new ApiError(res.status, body.error || res.statusText);
	}
	if (res.status === 204) return undefined as T;
	return res.json() as Promise<T>;
}

export async function apiGet<T>(path: string): Promise<T> {
	const res = await fetch(`${API_BASE}${path}`);
	return handleResponse<T>(res);
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
	const res = await fetch(`${API_BASE}${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: body ? JSON.stringify(body) : undefined,
	});
	return handleResponse<T>(res);
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
	const res = await fetch(`${API_BASE}${path}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	return handleResponse<T>(res);
}

export async function apiDelete<T = { ok: boolean }>(path: string): Promise<T> {
	const res = await fetch(`${API_BASE}${path}`, { method: "DELETE" });
	return handleResponse<T>(res);
}

export async function apiUpload<T>(
	path: string,
	formData: FormData,
): Promise<T> {
	const res = await fetch(`${API_BASE}${path}`, {
		method: "POST",
		body: formData,
	});
	return handleResponse<T>(res);
}
