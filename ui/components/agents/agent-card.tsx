/**
 * AgentCard — card displayed on the agents list page.
 * Shows name, description, model info, and activity status.
 */

import { Link } from "@tanstack/react-router";
import { Bot, Clock, Cpu } from "lucide-react";
import type { AgentRow, ModelRow } from "../../../engine/shared/types";
import { Badge } from "../ui/badge";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../ui/card";

interface AgentCardProps {
	agent: AgentRow;
	/** Resolved model for display — may be null if model was deleted */
	model?: ModelRow | null;
}

/** Format a unix-ms timestamp to a relative-ish human string */
function formatRelativeTime(ms: number): string {
	const diff = Date.now() - ms;
	const minutes = Math.floor(diff / 60_000);
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes}m ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours}h ago`;
	const days = Math.floor(hours / 24);
	return `${days}d ago`;
}

export function AgentCard({ agent, model }: AgentCardProps) {
	const config = agent.config_json ? JSON.parse(agent.config_json) : {};
	const hasSystemPrompt = Boolean(config.system_prompt);

	return (
		<Link
			to="/agents/$agentId"
			params={{ agentId: agent.id }}
			className="block"
		>
			<Card className="group cursor-pointer transition-colors hover:border-primary/30 hover:shadow-md">
				<CardHeader>
					<div className="flex items-start gap-3">
						<div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
							<Bot className="size-5" />
						</div>
						<div className="flex-1 min-w-0">
							<CardTitle className="text-base truncate group-hover:text-primary transition-colors">
								{agent.name}
							</CardTitle>
							<CardDescription className="line-clamp-2 mt-1">
								{agent.description || "No description"}
							</CardDescription>
						</div>
					</div>
				</CardHeader>

				<CardContent>
					<div className="flex flex-col gap-3">
						{/* Model info */}
						<div className="flex items-center gap-2 text-sm text-muted-foreground">
							<Cpu className="size-3.5 shrink-0" />
							<span className="truncate">
								{model ? model.name : "Unknown model"}
							</span>
							{model && (
								<Badge variant="outline" className="ml-auto text-xs">
									{model.provider}
								</Badge>
							)}
						</div>

						{/* Status badges */}
						<div className="flex items-center gap-2 flex-wrap">
							{hasSystemPrompt && (
								<Badge variant="secondary" className="text-xs">
									Prompted
								</Badge>
							)}
							<Badge variant="secondary" className="text-xs">
								<div className="size-1.5 rounded-full bg-emerald-500" />
								Ready
							</Badge>
						</div>

						{/* Timestamps */}
						<div className="flex items-center gap-1 text-xs text-muted-foreground">
							<Clock className="size-3" />
							<span>Updated {formatRelativeTime(agent.updated_at)}</span>
						</div>
					</div>
				</CardContent>
			</Card>
		</Link>
	);
}
