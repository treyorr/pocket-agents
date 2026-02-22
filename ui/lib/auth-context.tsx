import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useState,
} from "react";
import { setApiAuthToken } from "./api";

const AUTH_STORAGE_KEY = "pa_admin_token";

interface AuthContextType {
	token: string | null;
	isLoading: boolean;
	login: (token: string) => Promise<void>;
	logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function verifyAdminKey(token: string): Promise<void> {
	const res = await fetch("/api/info", {
		headers: {
			Authorization: `Bearer ${token}`,
		},
	});
	if (!res.ok) {
		const errorBody = (await res.json().catch(() => ({}))) as {
			error?: string;
		};
		throw new Error(errorBody.error ?? "Invalid admin key");
	}
}

export function AuthProvider({ children }: { children: ReactNode }) {
	const [token, setToken] = useState<string | null>(() => {
		const stored = localStorage.getItem(AUTH_STORAGE_KEY);
		if (stored) {
			setApiAuthToken(stored);
		}
		return stored;
	});
	const [isLoading, setIsLoading] = useState<boolean>(() => {
		// Only need to verify if we have a stored token
		return localStorage.getItem(AUTH_STORAGE_KEY) !== null;
	});

	// On mount, verify any stored token is still valid against the server.
	// This catches the case where app data was wiped and a new admin token
	// was issued — the old token in localStorage would be silently rejected.
	useEffect(() => {
		// Read directly from localStorage to avoid a stale closure on `token`
		const stored = localStorage.getItem(AUTH_STORAGE_KEY);
		if (!stored) {
			setIsLoading(false);
			return;
		}
		verifyAdminKey(stored)
			.catch(() => {
				// Token rejected by server — clear it and force re-login
				localStorage.removeItem(AUTH_STORAGE_KEY);
				setToken(null);
			})
			.finally(() => {
				setIsLoading(false);
			});
	}, []); // Run once on mount only

	// Keep API wrapper in sync if token changes via setToken
	useEffect(() => {
		setApiAuthToken(token);
	}, [token]);

	const login = async (newToken: string) => {
		await verifyAdminKey(newToken);
		localStorage.setItem(AUTH_STORAGE_KEY, newToken);
		setToken(newToken);
	};

	const logout = () => {
		localStorage.removeItem(AUTH_STORAGE_KEY);
		setToken(null);
		window.location.href = "/";
	};

	return (
		<AuthContext.Provider
			value={{
				token,
				isLoading,
				login,
				logout,
			}}
		>
			{children}
		</AuthContext.Provider>
	);
}

export function useAuth() {
	const context = useContext(AuthContext);
	if (!context) {
		throw new Error("useAuth must be used within an AuthProvider");
	}
	return context;
}
