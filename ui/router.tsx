import {
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
} from "@tanstack/react-router";
import { Layout } from "./components/Layout";
import { AgentDetailPage } from "./pages/agent-detail";
import { AgentsPage } from "./pages/agents";
import { DashboardPage } from "./pages/dashboard";
import { KnowledgePage } from "./pages/knowledge";
import { KnowledgeDetailPage } from "./pages/knowledge-detail";
import { MonitoringPage } from "./pages/monitoring";
import { RunDetailPage } from "./pages/run-detail";
import { SettingsPage } from "./pages/settings";
import { ToolDetailPage } from "./pages/tool-detail";
import { ToolsPage } from "./pages/tools";

const rootRoute = createRootRoute({
	component: () => (
		<Layout>
			<Outlet />
		</Layout>
	),
});

const indexRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/",
	component: DashboardPage,
});

const agentsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/agents",
	component: AgentsPage,
});

const agentDetailRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/agents/$id",
	component: AgentDetailPage,
});

const toolsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/tools",
	component: ToolsPage,
});

const toolDetailRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/tools/$id",
	component: ToolDetailPage,
});

const knowledgeRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/knowledge",
	component: KnowledgePage,
});

const knowledgeDetailRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/knowledge/$id",
	component: KnowledgeDetailPage,
});

const monitoringRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/monitoring",
	component: MonitoringPage,
});

const runDetailRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/monitoring/$runId",
	component: RunDetailPage,
});

const settingsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/settings",
	component: SettingsPage,
});

const routeTree = rootRoute.addChildren([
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
]);

export const router = createRouter({
	routeTree,
	defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}
