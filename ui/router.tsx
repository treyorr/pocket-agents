import {
	createRouter,
	createRoute,
	createRootRoute,
	Outlet,
} from "@tanstack/react-router";
import { AppLayout } from "./components/layout/app-layout";
import { DashboardPage } from "./pages/dashboard";
import { ModelsPage } from "./pages/models";
import { AgentsPage } from "./pages/agents";
import { RunsPage } from "./pages/runs";
import { ToolsPage } from "./pages/tools";
import { MemoryPage } from "./pages/memory";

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

const modelsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/models",
	component: ModelsPage,
});

const agentsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/agents",
	component: AgentsPage,
});

const runsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/runs",
	component: RunsPage,
});

const toolsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/tools",
	component: ToolsPage,
});

const memoryRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/memory",
	component: MemoryPage,
});

// ── Route tree ──────────────────────────────────────────────
const routeTree = rootRoute.addChildren([
	indexRoute,
	modelsRoute,
	agentsRoute,
	runsRoute,
	toolsRoute,
	memoryRoute,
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
