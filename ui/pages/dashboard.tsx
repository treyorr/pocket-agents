import { Bot, Play, Wrench, Database } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { PageShell } from "../components/ui/page-shell";
import { StatCard } from "../components/ui/stat-card";

const QUICK_LINKS = [
	{ label: "Agents", path: "/agents", icon: Bot },
	{ label: "Runs", path: "/runs", icon: Play },
	{ label: "Tools", path: "/tools", icon: Wrench },
	{ label: "Memory", path: "/memory", icon: Database },
] as const;

export function DashboardPage() {
	return (
		<PageShell
			title="Dashboard"
			description="Overview of your agent runtime."
		>
			{/* Stats grid */}
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
				<StatCard
					label="Agents"
					value="--"
					icon={<Bot className="h-4 w-4" />}
				/>
				<StatCard
					label="Runs (24h)"
					value="--"
					icon={<Play className="h-4 w-4" />}
				/>
				<StatCard
					label="Tools"
					value="--"
					icon={<Wrench className="h-4 w-4" />}
				/>
				<StatCard
					label="Collections"
					value="--"
					icon={<Database className="h-4 w-4" />}
				/>
			</div>

			{/* Quick links */}
			<div className="flex flex-col gap-2">
				<h3 className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
					Quick Links
				</h3>
				<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
					{QUICK_LINKS.map((link) => (
						<Link
							key={link.path}
							to={link.path}
							className="flex items-center gap-2 border border-border bg-card px-4 py-3 text-sm text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
						>
							<link.icon className="h-4 w-4" />
							<span className="font-mono font-medium">{link.label}</span>
						</Link>
					))}
				</div>
			</div>

			{/* Recent runs placeholder */}
			<div className="flex flex-col gap-2">
				<h3 className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
					Recent Runs
				</h3>
				<div className="border border-dashed border-border bg-card px-6 py-12">
					<p className="text-center font-mono text-sm text-muted-foreground">
						No recent runs to display.
					</p>
				</div>
			</div>
		</PageShell>
	);
}
