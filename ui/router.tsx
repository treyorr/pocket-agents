import {
	createRootRouteWithContext,
	createRoute,
	createRouter,
	Outlet,
} from "@tanstack/react-router";
import { Spin } from "antd";
import { Layout } from "./components/Layout";
import type { useAuth } from "./lib/auth-context";
import { AgentDetailPage } from "./pages/agent-detail";
import { AgentsPage } from "./pages/agents";
import { DashboardPage } from "./pages/dashboard";
import { KnowledgePage } from "./pages/knowledge";
import { KnowledgeDetailPage } from "./pages/knowledge-detail";
import { LoginPage } from "./pages/login";
import { MonitoringPage } from "./pages/monitoring";
import { RunDetailPage } from "./pages/run-detail";
import { SettingsPage } from "./pages/settings";
import { ToolDetailPage } from "./pages/tool-detail";
import { ToolsPage } from "./pages/tools";

interface RouterContext {
	auth: ReturnType<typeof useAuth>;
}

// Root route: if unauthenticated, show login instead of the normal route tree.
// This avoids any server-side /login route dependency — everything lives at "/".
const rootRoute = createRootRouteWithContext<RouterContext>()({
	component: function RootComponent() {
		const { auth } = rootRoute.useRouteContext();
		if (auth.isLoading) {
			// Verifying a stored token — show spinner to prevent black screen
			return (
				<div
					style={{
						display: "flex",
						minHeight: "100vh",
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					<Spin size="large" />
				</div>
			);
		}
		if (!auth.token) {
			return <LoginPage />;
		}
		return <Outlet />;
	},
});

// ── App Routes (all protected by root-level auth gate) ──────

const appRoute = createRoute({
	getParentRoute: () => rootRoute,
	id: "app",
	component: () => (
		<Layout>
			<Outlet />
		</Layout>
	),
});

const indexRoute = createRoute({
	getParentRoute: () => appRoute,
	path: "/",
	component: DashboardPage,
});

const agentsRoute = createRoute({
	getParentRoute: () => appRoute,
	path: "/agents",
	component: AgentsPage,
});

const agentDetailRoute = createRoute({
	getParentRoute: () => appRoute,
	path: "/agents/$id",
	component: AgentDetailPage,
});

const toolsRoute = createRoute({
	getParentRoute: () => appRoute,
	path: "/tools",
	component: ToolsPage,
});

const toolDetailRoute = createRoute({
	getParentRoute: () => appRoute,
	path: "/tools/$id",
	component: ToolDetailPage,
});

const knowledgeRoute = createRoute({
	getParentRoute: () => appRoute,
	path: "/knowledge",
	component: KnowledgePage,
});

const knowledgeDetailRoute = createRoute({
	getParentRoute: () => appRoute,
	path: "/knowledge/$id",
	component: KnowledgeDetailPage,
});

const monitoringRoute = createRoute({
	getParentRoute: () => appRoute,
	path: "/monitoring",
	component: MonitoringPage,
});

const runDetailRoute = createRoute({
	getParentRoute: () => appRoute,
	path: "/monitoring/$runId",
	component: RunDetailPage,
});

const settingsRoute = createRoute({
	getParentRoute: () => appRoute,
	path: "/settings",
	component: SettingsPage,
});

const routeTree = rootRoute.addChildren([
	appRoute.addChildren([
		indexRoute,
		agentsRoute,
		agentDetailRoute,
		toolsRoute,
		toolDetailRoute,
		knowledgeRoute,
		knowledgeDetailRoute,
		monitoringRoute,
		runDetailRoute,
		settingsRoute,
	]),
]);

const emptyAuthContext = undefined as unknown as ReturnType<typeof useAuth>;

export const router = createRouter({
	routeTree,
	defaultPreload: "intent",
	context: {
		auth: emptyAuthContext, // Passed in RouterProvider
	},
});

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}
