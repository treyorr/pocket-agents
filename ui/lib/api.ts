/**
 * Generic fetch wrapper for the PocketAgents API.
 * Provides typed GET / POST / PATCH / DELETE helpers with error handling.
 */

const API_BASE = "/api";
let authToken: string | null = null;

export class ApiError extends Error {
	constructor(
		public status: number,
		message: string,
	) {
		super(message);
		this.name = "ApiError";
	}
}

export function setApiAuthToken(token: string | null): void {
	authToken = token;
}

async function handleResponse<T>(res: Response): Promise<T> {
	if (!res.ok) {
		const body = await res.json().catch(() => ({ error: res.statusText }));
		throw new ApiError(res.status, body.error || res.statusText);
	}
	if (res.status === 204) return undefined as T;
	return res.json() as Promise<T>;
}

async function apiFetch<T>(
	path: string,
	options: RequestInit = {},
): Promise<T> {
	const headers = new Headers(options.headers);
	if (authToken) {
		headers.set("Authorization", `Bearer ${authToken}`);
	}

	try {
		const res = await fetch(`${API_BASE}${path}`, {
			...options,
			headers,
		});
		return handleResponse<T>(res);
	} catch (err) {
		if (err instanceof ApiError) throw err;
		// TypeError: Failed to fetch logic
		throw new ApiError(0, "Connection failed: PocketAgents server offline?");
	}
}

export async function apiGet<T>(path: string): Promise<T> {
	return apiFetch<T>(path);
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
	return apiFetch<T>(path, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: body ? JSON.stringify(body) : undefined,
	});
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
	return apiFetch<T>(path, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

export async function apiDelete<T = { ok: boolean }>(path: string): Promise<T> {
	return apiFetch<T>(path, { method: "DELETE" });
}

export async function apiUpload<T>(
	path: string,
	formData: FormData,
): Promise<T> {
	return apiFetch<T>(path, {
		method: "POST",
		body: formData,
	});
}
