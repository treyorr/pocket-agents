import { Link, useRouterState } from "@tanstack/react-router";
import {
	LayoutDashboard,
	Bot,
	Cpu,
	Play,
	Wrench,
	Database,
	KeyRound,
	ChevronLeft,
	ChevronRight,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { useState } from "react";

interface NavItem {
	label: string;
	path: string;
	icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
	{ label: "Dashboard", path: "/", icon: LayoutDashboard },
	{ label: "Models & Secrets", path: "/models", icon: KeyRound },
	{ label: "Agents", path: "/agents", icon: Bot },
	{ label: "Runs", path: "/runs", icon: Play },
	{ label: "Tools", path: "/tools", icon: Wrench },
	{ label: "Memory", path: "/memory", icon: Database },
];

export function Sidebar() {
	const [collapsed, setCollapsed] = useState(false);
	const routerState = useRouterState();
	const currentPath = routerState.location.pathname;

	return (
		<aside
			className={cn(
				"flex flex-col border-r border-border bg-sidebar",
				"transition-all duration-200 ease-in-out",
				collapsed ? "w-16" : "w-60",
			)}
		>
			{/* Header */}
			<div className="flex items-center border-b border-border px-4 py-4">
				{!collapsed && (
					<div className="flex items-center gap-2">
						<Cpu className="h-5 w-5 text-accent" />
						<span className="font-mono text-sm font-bold uppercase tracking-widest text-foreground">
							PA
						</span>
					</div>
				)}
				{collapsed && <Cpu className="mx-auto h-5 w-5 text-accent" />}
			</div>

			{/* Navigation */}
			<nav className="flex flex-1 flex-col gap-1 px-2 py-3">
				{NAV_ITEMS.map((item) => {
					const isActive =
						item.path === "/"
							? currentPath === "/"
							: currentPath.startsWith(item.path);

					return (
						<Link
							key={item.path}
							to={item.path}
							className={cn(
								"group flex items-center gap-3 px-3 py-2 text-sm font-medium transition-colors",
								"border border-transparent",
								isActive
									? "border-border bg-active text-foreground"
									: "text-muted-foreground hover:bg-hover hover:text-foreground",
								collapsed && "justify-center px-0",
							)}
						>
							<item.icon
								className={cn(
									"h-4 w-4 shrink-0",
									isActive ? "text-accent" : "text-muted-foreground group-hover:text-foreground",
								)}
							/>
							{!collapsed && <span>{item.label}</span>}
						</Link>
					);
				})}
			</nav>

			{/* Collapse toggle */}
			<div className="border-t border-border px-2 py-3">
				<button
					type="button"
					onClick={() => setCollapsed(!collapsed)}
					className={cn(
						"flex w-full items-center gap-3 px-3 py-2 text-sm text-muted-foreground",
						"transition-colors hover:text-foreground",
						collapsed && "justify-center px-0",
					)}
				>
					{collapsed ? (
						<ChevronRight className="h-4 w-4" />
					) : (
						<>
							<ChevronLeft className="h-4 w-4" />
							<span>Collapse</span>
						</>
					)}
				</button>
			</div>
		</aside>
	);
}
