import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useState,
} from "react";

interface User {
	id: string;
	email: string;
	created_at: number;
}

interface AuthContextType {
	user: User | null;
	token: string | null;
	isLoading: boolean;
	initialized: boolean;
	login: (token: string, user: User) => void;
	logout: () => void;
	checkInit: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
	const [user, setUser] = useState<User | null>(null);
	const [token, setToken] = useState<string | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [initialized, setInitialized] = useState(true); // Assume true until checked

	useEffect(() => {
		async function init() {
			// Check if system is initialized
			try {
				const res = await fetch("/api/auth/init");
				if (res.ok) {
					const data = await res.json();
					setInitialized(data.initialized);
				}
			} catch (e) {
				console.error("Failed to check init status", e);
			}

			// Restore session
			const storedToken = localStorage.getItem("auth_token");
			const storedUser = localStorage.getItem("auth_user");
			if (storedToken && storedUser) {
				setToken(storedToken);
				setUser(JSON.parse(storedUser));
			}

			setIsLoading(false);
		}
		init();
	}, []);

	const checkInit = async () => {
		try {
			const res = await fetch("/api/auth/init");
			if (res.ok) {
				const data = await res.json();
				setInitialized(data.initialized);
			}
		} catch (e) {
			console.error("Failed to check init status", e);
		}
	};

	const login = (newToken: string, newUser: User) => {
		localStorage.setItem("auth_token", newToken);
		localStorage.setItem("auth_user", JSON.stringify(newUser));
		setToken(newToken);
		setUser(newUser);
	};

	const logout = () => {
		localStorage.removeItem("auth_token");
		localStorage.removeItem("auth_user");
		setToken(null);
		setUser(null);
		window.location.href = "/login";
	};

	return (
		<AuthContext.Provider
			value={{
				user,
				token,
				isLoading,
				initialized,
				login,
				logout,
				checkInit,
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
