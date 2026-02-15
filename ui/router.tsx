import {
	createRootRouteWithContext,
	createRoute,
	createRouter,
	Outlet,
	redirect,
} from "@tanstack/react-router";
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
import { SetupPage } from "./pages/setup";
import { ToolDetailPage } from "./pages/tool-detail";
import { ToolsPage } from "./pages/tools";

interface RouterContext {
	auth: ReturnType<typeof useAuth>;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
	component: () => <Outlet />,
});

// ── Public Routes ───────────────────────────────────────────

const loginRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/login",
	component: LoginPage,
	beforeLoad: ({ context }) => {
		if (context.auth.user) {
			throw redirect({ to: "/" });
		}
	},
});

const setupRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/setup",
	component: SetupPage,
	beforeLoad: ({ context }) => {
		if (context.auth.initialized) {
			throw redirect({ to: "/login" });
		}
	},
});

// ── Protected App Routes ────────────────────────────────────

const appRoute = createRoute({
	getParentRoute: () => rootRoute,
	id: "app",
	component: () => (
		<Layout>
			<Outlet />
		</Layout>
	),
	beforeLoad: ({ context }) => {
		if (!context.auth.initialized) {
			throw redirect({ to: "/setup" });
		}
		if (!context.auth.user) {
			throw redirect({ to: "/login" });
		}
	},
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
	loginRoute,
	setupRoute,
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
