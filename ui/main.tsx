import "./styles.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { AuthProvider, useAuth } from "./lib/auth-context";
import { queryClient } from "./lib/query-client";
import { router } from "./router";

function InnerApp() {
	const auth = useAuth();

	// TanStack Router doesn't automatically propagate React state changes into
	// route components via the context prop. We must call router.invalidate()
	// whenever auth changes so the root route re-evaluates auth.token/isLoading.
	// biome-ignore lint/correctness/useExhaustiveDependencies: intentional reactive trigger
	useEffect(() => {
		router.invalidate();
	}, [auth.token, auth.isLoading]);

	return <RouterProvider router={router} context={{ auth }} />;
}

const container = document.getElementById("root");
if (!container) throw new Error("Root element not found");

const root = createRoot(container);
root.render(
	<StrictMode>
		<QueryClientProvider client={queryClient}>
			<AuthProvider>
				<InnerApp />
			</AuthProvider>
		</QueryClientProvider>
	</StrictMode>,
);
