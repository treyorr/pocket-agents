import { useRouterState } from "@tanstack/react-router";

const PAGE_TITLES: Record<string, string> = {
	"/": "Dashboard",
	"/models": "Models & Secrets",
	"/agents": "Agents",
	"/runs": "Runs",
	"/tools": "Tools",
	"/memory": "Memory",
};

export function Header() {
	const routerState = useRouterState();
	const currentPath = routerState.location.pathname;
	const title = PAGE_TITLES[currentPath] ?? "Pocket Agents";

	return (
		<header className="flex items-center justify-between border-b border-border bg-card px-6 py-4">
			<h1 className="font-mono text-lg font-bold uppercase tracking-wider text-foreground">
				{title}
			</h1>
			<div className="flex items-center gap-3">
				<span className="border border-border bg-background px-2 py-1 font-mono text-xs text-muted-foreground">
					v0.1.0
				</span>
				<div className="flex items-center gap-1.5">
					<span className="h-2 w-2 bg-accent" />
					<span className="font-mono text-xs text-muted-foreground">
						running
					</span>
				</div>
			</div>
		</header>
	);
}
