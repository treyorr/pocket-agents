import "./styles.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AuthProvider, useAuth } from "./lib/auth-context";
import { queryClient } from "./lib/query-client";
import { router } from "./router";

function InnerApp() {
	const auth = useAuth();
	if (auth.isLoading) {
		return <div className="loading-screen">Loading...</div>;
	}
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
