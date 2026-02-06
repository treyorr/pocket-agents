import {
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
} from "@tanstack/react-router";
import { AppLayout } from "./components/layout/app-layout";
import { AgentDetailPage } from "./pages/agent-detail";
import { AgentsPage } from "./pages/agents";
import { ChatPage } from "./pages/chat";
import { DashboardPage } from "./pages/dashboard";
import { KnowledgePage } from "./pages/knowledge";
import { MemoryPage } from "./pages/memory";
import { MonitoringPage } from "./pages/monitoring";
import { SettingsPage } from "./pages/settings";
import { ToolsPage } from "./pages/tools";

// ── Root route with layout shell ────────────────────────────
const rootRoute = createRootRoute({
	component: () => (
		<AppLayout>
			<Outlet />
		</AppLayout>
	),
});

// ── Page routes ─────────────────────────────────────────────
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
	path: "/agents/$agentId",
	component: AgentDetailPage,
});

const chatRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/chat",
	component: ChatPage,
});

const memoryRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/memory",
	component: MemoryPage,
});

const knowledgeRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/knowledge",
	component: KnowledgePage,
});

const toolsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/tools",
	component: ToolsPage,
});

const monitoringRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/monitoring",
	component: MonitoringPage,
});

const settingsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/settings",
	component: SettingsPage,
});

// ── Route tree ──────────────────────────────────────────────
const routeTree = rootRoute.addChildren([
	indexRoute,
	agentsRoute,
	agentDetailRoute,
	chatRoute,
	memoryRoute,
	knowledgeRoute,
	toolsRoute,
	monitoringRoute,
	settingsRoute,
]);

// ── Router instance ─────────────────────────────────────────
export const router = createRouter({
	routeTree,
	defaultPreload: "intent",
});

// ── Type registration ───────────────────────────────────────
declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}
