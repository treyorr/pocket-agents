/**
 * AgentDetailPage — shows full details for a single agent.
 * Reached via /agents/:agentId.
 */

import { Link, useNavigate, useParams } from "@tanstack/react-router";
import {
	ArrowLeft,
	Bot,
	Clock,
	Cpu,
	MessageSquare,
	Pencil,
	Settings2,
	Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { AgentConfig } from "../../engine/shared/types";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../components/ui/card";
import { Separator } from "../components/ui/separator";
import { Skeleton } from "../components/ui/skeleton";
import { useAgent, useDeleteAgent } from "../hooks/use-agents";
import { useModels } from "../hooks/use-models";

/** Format a unix-ms timestamp to locale date string */
function formatDate(ms: number): string {
	return new Date(ms).toLocaleDateString(undefined, {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}

export function AgentDetailPage() {
	const { agentId } = useParams({ strict: false }) as { agentId: string };
	const { agent, loading, error } = useAgent(agentId);
	const { models } = useModels();
	const { remove, loading: deleting } = useDeleteAgent();
	const [confirmDelete, setConfirmDelete] = useState(false);

	// Resolve the agent's chat model
	const model = useMemo(
		() => models.find((m) => m.id === agent?.chat_model_id) ?? null,
		[models, agent],
	);

	// Parse agent config
	const config: AgentConfig = useMemo(() => {
		if (!agent?.config_json) return {};
		try {
			return JSON.parse(agent.config_json);
		} catch {
			return {};
		}
	}, [agent]);

	const navigate = useNavigate();

	const handleDelete = async () => {
		if (!agent) return;
		const ok = await remove(agent.id);
		if (ok) {
			// Navigate back to agents list
			await navigate({ to: "/agents" });
		}
	};

	if (loading) {
		return (
			<div className="flex flex-col gap-6">
				<Skeleton className="h-8 w-48" />
				<Skeleton className="h-64 rounded-xl" />
			</div>
		);
	}

	if (error || !agent) {
		return (
			<div className="flex flex-col items-center justify-center gap-4 py-16">
				<div className="text-center">
					<h2 className="text-lg font-semibold">Agent not found</h2>
					<p className="text-muted-foreground text-sm mt-1">
						{error || "The agent you're looking for doesn't exist."}
					</p>
				</div>
				<Button variant="outline" asChild>
					<Link to="/agents">
						<ArrowLeft className="size-4" />
						Back to Agents
					</Link>
				</Button>
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-6">
			{/* Back link + header */}
			<div className="flex items-start justify-between gap-4">
				<div className="flex items-start gap-4">
					<Button variant="ghost" size="icon" asChild>
						<Link to="/agents">
							<ArrowLeft className="size-4" />
						</Link>
					</Button>
					<div className="flex items-start gap-3">
						<div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
							<Bot className="size-6" />
						</div>
						<div>
							<h1 className="text-2xl font-bold tracking-tight">
								{agent.name}
							</h1>
							<p className="text-muted-foreground text-sm mt-0.5">
								{agent.description || "No description"}
							</p>
						</div>
					</div>
				</div>

				<div className="flex items-center gap-2">
					<Button variant="outline" size="sm" disabled>
						<Pencil className="size-3.5" />
						Edit
					</Button>
					{!confirmDelete ? (
						<Button
							variant="outline"
							size="sm"
							onClick={() => setConfirmDelete(true)}
						>
							<Trash2 className="size-3.5" />
							Delete
						</Button>
					) : (
						<Button
							variant="destructive"
							size="sm"
							onClick={handleDelete}
							disabled={deleting}
						>
							{deleting ? "Deleting…" : "Confirm Delete"}
						</Button>
					)}
				</div>
			</div>

			{/* Info cards */}
			<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
				{/* Model Card */}
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2 text-sm">
							<Cpu className="size-4" />
							Chat Model
						</CardTitle>
					</CardHeader>
					<CardContent>
						{model ? (
							<div className="flex flex-col gap-2">
								<p className="font-medium">{model.name}</p>
								<Badge variant="outline" className="w-fit capitalize">
									{model.provider}
								</Badge>
							</div>
						) : (
							<p className="text-sm text-muted-foreground">
								Model not found (may have been deleted)
							</p>
						)}
					</CardContent>
				</Card>

				{/* Config Card */}
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2 text-sm">
							<Settings2 className="size-4" />
							Configuration
						</CardTitle>
					</CardHeader>
					<CardContent>
						<div className="flex flex-col gap-2 text-sm">
							<div className="flex justify-between">
								<span className="text-muted-foreground">Temperature</span>
								<span className="font-mono">{config.temperature ?? 0.7}</span>
							</div>
							<div className="flex justify-between">
								<span className="text-muted-foreground">Max Tokens</span>
								<span className="font-mono">
									{config.max_tokens ?? "Default"}
								</span>
							</div>
							<div className="flex justify-between">
								<span className="text-muted-foreground">Top P</span>
								<span className="font-mono">{config.top_p ?? 1}</span>
							</div>
						</div>
					</CardContent>
				</Card>

				{/* Status Card */}
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2 text-sm">
							<MessageSquare className="size-4" />
							Activity
						</CardTitle>
					</CardHeader>
					<CardContent>
						<div className="flex flex-col gap-2 text-sm">
							<div className="flex items-center gap-2">
								<div className="size-2 rounded-full bg-emerald-500" />
								<span className="font-medium">Ready</span>
							</div>
							<p className="text-muted-foreground text-xs">
								Runs and event timeline coming soon.
							</p>
						</div>
					</CardContent>
				</Card>
			</div>

			{/* System Prompt */}
			{config.system_prompt && (
				<Card>
					<CardHeader>
						<CardTitle className="text-sm">System Prompt</CardTitle>
						<CardDescription>
							The master prompt defining this agent's personality
						</CardDescription>
					</CardHeader>
					<CardContent>
						<div className="rounded-md bg-muted/50 p-4">
							<pre className="whitespace-pre-wrap text-sm font-mono leading-relaxed">
								{config.system_prompt}
							</pre>
						</div>
					</CardContent>
				</Card>
			)}

			{/* Timestamps */}
			<Separator />
			<div className="flex items-center gap-6 text-xs text-muted-foreground">
				<div className="flex items-center gap-1.5">
					<Clock className="size-3" />
					Created {formatDate(agent.created_at)}
				</div>
				<div className="flex items-center gap-1.5">
					<Clock className="size-3" />
					Updated {formatDate(agent.updated_at)}
				</div>
				<div className="font-mono text-xs">{agent.id}</div>
			</div>
		</div>
	);
}
