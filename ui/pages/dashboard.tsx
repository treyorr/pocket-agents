/**
 * Dashboard page — summary cards, recent activity, quick links.
 * Uses existing hooks for agents, runs, models, secrets.
 */

import { Link } from "@tanstack/react-router";
import {
	Activity,
	AlertTriangle,
	ArrowRight,
	Bot,
	Clock,
	Cpu,
	KeyRound,
	Play,
	ShieldAlert,
	Wrench,
} from "lucide-react";
import { useMemo } from "react";
import type { RunRow } from "../../engine/shared/types";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { useAgents } from "../hooks/use-agents";
import { useModels } from "../hooks/use-models";
import { useRuns } from "../hooks/use-runs";
import { useSecrets } from "../hooks/use-secrets";
import { useTools } from "../hooks/use-tools";

function formatDate(ms: number): string {
	return new Date(ms).toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}

function _formatDuration(startMs: number, endMs: number): string {
	const diff = endMs - startMs;
	if (diff < 1000) return `${diff}ms`;
	if (diff < 60_000) return `${(diff / 1000).toFixed(1)}s`;
	return `${Math.floor(diff / 60_000)}m ${Math.floor((diff % 60_000) / 1000)}s`;
}

const STATUS_STYLES: Record<string, string> = {
	completed: "bg-emerald-500",
	running: "bg-blue-500 animate-pulse",
	pending: "bg-gray-400",
	awaiting_approval: "bg-amber-500",
	failed: "bg-red-500",
};

export function DashboardPage() {
	const { agents, loading: agentsLoading } = useAgents();
	const { runs, loading: runsLoading } = useRuns();
	const { models, loading: modelsLoading } = useModels();
	const { secrets, loading: secretsLoading } = useSecrets();
	const { tools, loading: toolsLoading } = useTools();

	const loading =
		agentsLoading ||
		runsLoading ||
		modelsLoading ||
		secretsLoading ||
		toolsLoading;

	// Compute stats
	const stats = useMemo(() => {
		const now = Date.now();
		const oneDayAgo = now - 24 * 60 * 60 * 1000;

		const runsLast24h = runs.filter((r) => r.created_at > oneDayAgo);
		const failures = runsLast24h.filter((r) => r.status === "failed");
		const awaitingApproval = runs.filter(
			(r) => r.status === "awaiting_approval",
		);
		const activeRuns = runs.filter(
			(r) => r.status === "running" || r.status === "pending",
		);

		return {
			totalAgents: agents.length,
			totalRuns24h: runsLast24h.length,
			failures24h: failures.length,
			awaitingApproval: awaitingApproval.length,
			activeRuns: activeRuns.length,
			totalModels: models.length,
			totalSecrets: secrets.length,
			totalTools: tools.length,
		};
	}, [agents, runs, models, secrets, tools]);

	// Recent runs (last 10)
	const recentRuns = useMemo(() => runs.slice(0, 10), [runs]);

	// Match agent names for display
	const agentMap = useMemo(() => {
		const map = new Map<string, string>();
		for (const a of agents) {
			map.set(a.id, a.name);
		}
		return map;
	}, [agents]);

	return (
		<div className="flex flex-col gap-6">
			<div>
				<h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
				<p className="text-muted-foreground text-sm mt-1">
					Overview of your PocketAgent runtime.
				</p>
			</div>

			{/* ── Summary Cards ───────────────────────────────── */}
			<div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
				<SummaryCard
					title="Agents"
					value={stats.totalAgents}
					icon={<Bot className="size-4" />}
					loading={loading}
					href="/agents"
				/>
				<SummaryCard
					title="Runs (24h)"
					value={stats.totalRuns24h}
					icon={<Play className="size-4" />}
					loading={loading}
					href="/monitoring"
				/>
				<SummaryCard
					title="Failures (24h)"
					value={stats.failures24h}
					icon={<AlertTriangle className="size-4" />}
					loading={loading}
					variant={stats.failures24h > 0 ? "destructive" : "default"}
				/>
				<SummaryCard
					title="Awaiting Approval"
					value={stats.awaitingApproval}
					icon={<ShieldAlert className="size-4" />}
					loading={loading}
					variant={stats.awaitingApproval > 0 ? "warning" : "default"}
					href="/monitoring"
				/>
			</div>

			{/* ── Secondary Stats ─────────────────────────────── */}
			<div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
				<SummaryCard
					title="Tools"
					value={stats.totalTools}
					icon={<Wrench className="size-4" />}
					loading={loading}
					href="/tools"
				/>
				<SummaryCard
					title="Models"
					value={stats.totalModels}
					icon={<Cpu className="size-4" />}
					loading={loading}
					href="/settings"
				/>
				<SummaryCard
					title="API Keys"
					value={stats.totalSecrets}
					icon={<KeyRound className="size-4" />}
					loading={loading}
					href="/settings"
				/>
				<SummaryCard
					title="Active Runs"
					value={stats.activeRuns}
					icon={<Activity className="size-4" />}
					loading={loading}
					variant={stats.activeRuns > 0 ? "info" : "default"}
				/>
			</div>

			{/* ── Quick Links ────────────────────────────────── */}
			<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				{[
					{ label: "Agents", to: "/agents", icon: <Bot className="size-4" /> },
					{
						label: "Monitoring",
						to: "/monitoring",
						icon: <Activity className="size-4" />,
					},
					{ label: "Tools", to: "/tools", icon: <Wrench className="size-4" /> },
					{
						label: "Settings",
						to: "/settings",
						icon: <KeyRound className="size-4" />,
					},
				].map((link) => (
					<Button
						key={link.to}
						variant="outline"
						className="justify-between"
						asChild
					>
						<Link to={link.to}>
							<span className="flex items-center gap-2">
								{link.icon}
								{link.label}
							</span>
							<ArrowRight className="size-3.5" />
						</Link>
					</Button>
				))}
			</div>

			{/* ── Recent Runs ────────────────────────────────── */}
			<Card>
				<CardHeader>
					<div className="flex items-center justify-between">
						<div>
							<CardTitle className="text-base">Recent Runs</CardTitle>
							<CardDescription>Latest agent execution activity</CardDescription>
						</div>
						<Button variant="outline" size="sm" asChild>
							<Link to="/monitoring">
								View All
								<ArrowRight className="size-3.5" />
							</Link>
						</Button>
					</div>
				</CardHeader>
				<CardContent>
					{loading ? (
						<div className="flex flex-col gap-3">
							{Array.from({ length: 5 }).map((_, i) => (
								<Skeleton
									key={`loading-skeleton-${i}`}
									className="h-12 rounded-lg"
								/>
							))}
						</div>
					) : recentRuns.length === 0 ? (
						<div className="flex flex-col items-center gap-3 py-8 text-center">
							<Play className="size-8 text-muted-foreground/50" />
							<div>
								<p className="font-medium text-muted-foreground">No runs yet</p>
								<p className="text-sm text-muted-foreground mt-1">
									Create an agent and trigger a run to see activity here.
								</p>
							</div>
						</div>
					) : (
						<div className="flex flex-col divide-y">
							{recentRuns.map((run) => (
								<RecentRunRow
									key={run.id}
									run={run}
									agentName={agentMap.get(run.agent_id) ?? "Unknown"}
								/>
							))}
						</div>
					)}
				</CardContent>
			</Card>
		</div>
	);
}

// ── Summary Card Component ──────────────────────────────────

function SummaryCard({
	title,
	value,
	icon,
	loading,
	variant = "default",
	href,
}: {
	title: string;
	value: number;
	icon: React.ReactNode;
	loading: boolean;
	variant?: "default" | "destructive" | "warning" | "info";
	href?: string;
}) {
	const variantStyles = {
		default: "",
		destructive:
			value > 0
				? "border-red-200 bg-red-50/50 dark:border-red-900 dark:bg-red-950/20"
				: "",
		warning:
			value > 0
				? "border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/20"
				: "",
		info:
			value > 0
				? "border-blue-200 bg-blue-50/50 dark:border-blue-900 dark:bg-blue-950/20"
				: "",
	};

	const content = (
		<Card className={variantStyles[variant]}>
			<CardContent className="pt-4 pb-4">
				<div className="flex items-center justify-between">
					<div className="flex items-center gap-2 text-sm text-muted-foreground">
						{icon}
						{title}
					</div>
				</div>
				<div className="mt-2">
					{loading ? (
						<Skeleton className="h-8 w-16" />
					) : (
						<p className="text-2xl font-bold tabular-nums">{value}</p>
					)}
				</div>
			</CardContent>
		</Card>
	);

	if (href) {
		return <Link to={href}>{content}</Link>;
	}
	return content;
}

// ── Recent Run Row ──────────────────────────────────────────

function RecentRunRow({ run, agentName }: { run: RunRow; agentName: string }) {
	return (
		<div className="flex items-center justify-between py-3 gap-4">
			<div className="flex items-center gap-3 min-w-0">
				<div
					className={`size-2 rounded-full shrink-0 ${STATUS_STYLES[run.status] ?? "bg-gray-400"}`}
				/>
				<div className="min-w-0">
					<p className="text-sm font-medium truncate">{agentName}</p>
					<p className="text-xs text-muted-foreground font-mono truncate">
						{run.id}
					</p>
				</div>
			</div>
			<div className="flex items-center gap-3 shrink-0">
				<Badge
					variant={
						run.status === "failed"
							? "destructive"
							: run.status === "awaiting_approval"
								? "secondary"
								: run.status === "completed"
									? "default"
									: "outline"
					}
					className="text-xs capitalize"
				>
					{run.status.replace("_", " ")}
				</Badge>
				<span className="text-xs text-muted-foreground whitespace-nowrap">
					<Clock className="size-3 inline mr-1" />
					{formatDate(run.created_at)}
				</span>
			</div>
		</div>
	);
}
