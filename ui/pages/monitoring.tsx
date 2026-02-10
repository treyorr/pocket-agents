/**
 * MonitoringPage — runs list, run detail, event timeline, HITL approval queue.
 * Shows all runs with status badges, click to view timeline + approve/reject.
 */

import {
	ArrowLeft,
	Brain,
	Camera,
	CheckCircle2,
	Clock,
	Code,
	Cpu,
	KeyRound,
	Loader2,
	MessageSquare,
	Monitor,
	Play,
	PlayCircle,
	RefreshCw,
	ShieldAlert,
	ShieldCheck,
	Trash2,
	Type,
	Wrench,
	XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { EventRow, RunStatus } from "../../engine/shared/types";
import { ReplayPanel } from "../components/chat/replay-panel";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "../components/ui/dialog";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "../components/ui/tabs";
import { Textarea } from "../components/ui/textarea";
import { useAgents } from "../hooks/use-agents";
import { useModels } from "../hooks/use-models";
import {
	useApproveRun,
	useDeleteRun,
	useRejectRun,
	useRunEvents,
	useRuns,
} from "../hooks/use-runs";
import { useSecrets } from "../hooks/use-secrets";

/** Map run status → visual style */
function statusBadge(status: RunStatus) {
	switch (status) {
		case "pending":
			return (
				<Badge variant="outline">
					<Clock className="size-3 mr-1" />
					Pending
				</Badge>
			);
		case "running":
			return (
				<Badge variant="secondary">
					<Loader2 className="size-3 mr-1 animate-spin" />
					Running
				</Badge>
			);
		case "awaiting_approval":
			return (
				<Badge className="bg-amber-500/15 text-amber-700 border-amber-300">
					<ShieldAlert className="size-3 mr-1" />
					Awaiting Approval
				</Badge>
			);
		case "completed":
			return (
				<Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-300">
					<CheckCircle2 className="size-3 mr-1" />
					Completed
				</Badge>
			);
		case "failed":
			return (
				<Badge variant="destructive">
					<XCircle className="size-3 mr-1" />
					Failed
				</Badge>
			);
		default:
			return <Badge variant="outline">{status}</Badge>;
	}
}

function formatTime(ms: number): string {
	return new Date(ms).toLocaleString(undefined, {
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
	});
}

export function MonitoringPage() {
	const { runs, loading: runsLoading } = useRuns();
	const { agents } = useAgents();
	const { models, loading: modelsLoading } = useModels();
	const { secrets, loading: secretsLoading } = useSecrets();
	const { remove: deleteRun } = useDeleteRun();

	const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

	const agentMap = useMemo(() => {
		const m = new Map<string, string>();
		for (const a of agents) m.set(a.id, a.name);
		return m;
	}, [agents]);

	const providers = useMemo(() => {
		const set = new Set(models.map((m) => m.provider));
		return Array.from(set).sort();
	}, [models]);

	const awaitingApproval = runs.filter((r) => r.status === "awaiting_approval");

	// ── Run Detail View ───────────────────────────────────
	if (selectedRunId) {
		return (
			<RunDetailView
				runId={selectedRunId}
				agentMap={agentMap}
				onBack={() => setSelectedRunId(null)}
			/>
		);
	}

	// ── Main View ─────────────────────────────────────────
	return (
		<div className="flex flex-col gap-6">
			<div>
				<h1 className="text-2xl font-bold tracking-tight">Monitoring</h1>
				<p className="text-muted-foreground text-sm mt-1">
					Runs, event timelines, and HITL approval queue.
				</p>
			</div>

			{/* Summary cards */}
			<div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
				<Card>
					<CardHeader className="pb-3">
						<CardTitle className="text-sm font-medium flex items-center gap-2">
							<Play className="size-4 text-primary" />
							Total Runs
						</CardTitle>
					</CardHeader>
					<CardContent>
						<div className="text-2xl font-semibold">
							{runsLoading ? "—" : runs.length}
						</div>
					</CardContent>
				</Card>

				<Card>
					<CardHeader className="pb-3">
						<CardTitle className="text-sm font-medium flex items-center gap-2">
							<ShieldAlert className="size-4 text-amber-600" />
							Awaiting Approval
						</CardTitle>
					</CardHeader>
					<CardContent>
						<div className="text-2xl font-semibold text-amber-600">
							{awaitingApproval.length}
						</div>
					</CardContent>
				</Card>

				<Card>
					<CardHeader className="pb-3">
						<CardTitle className="text-sm font-medium flex items-center gap-2">
							<Cpu className="size-4 text-primary" />
							Models
						</CardTitle>
					</CardHeader>
					<CardContent>
						<div className="text-2xl font-semibold">
							{modelsLoading ? "—" : models.length}
						</div>
					</CardContent>
				</Card>

				<Card>
					<CardHeader className="pb-3">
						<CardTitle className="text-sm font-medium flex items-center gap-2">
							<KeyRound className="size-4 text-primary" />
							Secrets
						</CardTitle>
					</CardHeader>
					<CardContent>
						<div className="text-2xl font-semibold">
							{secretsLoading ? "—" : secrets.length}
						</div>
					</CardContent>
				</Card>
			</div>

			{/* HITL Approval Queue */}
			{awaitingApproval.length > 0 && (
				<Card className="border-amber-300 bg-amber-50/30">
					<CardHeader>
						<CardTitle className="text-sm flex items-center gap-2">
							<ShieldAlert className="size-4 text-amber-600" />
							Approval Queue ({awaitingApproval.length})
						</CardTitle>
						<CardDescription>
							These runs are paused, waiting for human approval before executing
							a tool call.
						</CardDescription>
					</CardHeader>
					<CardContent className="flex flex-col gap-2">
						{awaitingApproval.map((run) => (
							<button
								key={run.id}
								type="button"
								className="flex items-center justify-between rounded-md border bg-background p-3 cursor-pointer hover:bg-muted/50"
								onClick={() => setSelectedRunId(run.id)}
								onKeyDown={(e) => {
									if (e.key === "Enter") setSelectedRunId(run.id);
								}}
							>
								<div>
									<p className="text-sm font-medium">
										{agentMap.get(run.agent_id) ?? run.agent_id}
									</p>
									<p className="text-xs text-muted-foreground font-mono">
										{run.id}
									</p>
								</div>
								{statusBadge(run.status as RunStatus)}
							</button>
						))}
					</CardContent>
				</Card>
			)}

			{/* Runs list */}
			<Card>
				<CardHeader>
					<CardTitle className="text-base flex items-center gap-2">
						<Monitor className="size-4 text-primary" />
						Recent Runs
					</CardTitle>
				</CardHeader>
				<CardContent>
					{runsLoading ? (
						<div className="flex items-center justify-center py-8">
							<Loader2 className="size-5 animate-spin text-muted-foreground" />
						</div>
					) : runs.length === 0 ? (
						<p className="text-sm text-muted-foreground text-center py-8">
							No runs yet. Create a run via POST /api/agents/:id/runs.
						</p>
					) : (
						<div className="flex flex-col gap-2">
							{runs.map((run) => (
								<button
									key={run.id}
									type="button"
									className="flex items-center justify-between rounded-md border p-3 cursor-pointer hover:bg-muted/50 transition-colors"
									onClick={() => setSelectedRunId(run.id)}
									onKeyDown={(e) => {
										if (e.key === "Enter") setSelectedRunId(run.id);
									}}
								>
									<div className="flex items-center gap-4">
										<div>
											<p className="text-sm font-medium">
												{agentMap.get(run.agent_id) ?? run.agent_id}
											</p>
											<p className="text-xs text-muted-foreground font-mono">
												{run.id}
											</p>
										</div>
									</div>
									<div className="flex items-center gap-3">
										{statusBadge(run.status as RunStatus)}
										<span className="text-xs text-muted-foreground">
											{formatTime(run.created_at)}
										</span>
										<Button
											variant="ghost"
											size="icon"
											className="size-7"
											onClick={(e) => {
												e.stopPropagation();
												deleteRun(run.id);
											}}
										>
											<Trash2 className="size-3.5" />
										</Button>
									</div>
								</button>
							))}
						</div>
					)}
				</CardContent>
			</Card>

			{/* Provider info */}
			<Card>
				<CardHeader>
					<CardTitle className="text-base flex items-center gap-2">
						<ShieldCheck className="size-4 text-primary" />
						LLM Providers
					</CardTitle>
				</CardHeader>
				<CardContent className="flex flex-wrap gap-2">
					{providers.length === 0 ? (
						<span className="text-xs text-muted-foreground">
							No providers configured yet.
						</span>
					) : (
						providers.map((provider) => (
							<Badge key={provider} variant="outline" className="capitalize">
								{provider}
							</Badge>
						))
					)}
				</CardContent>
			</Card>
		</div>
	);
}

// ── Run Detail View ─────────────────────────────────────────

function RunDetailView({
	runId,
	agentMap,
	onBack,
}: {
	runId: string;
	agentMap: Map<string, string>;
	onBack: () => void;
}) {
	const { runs } = useRuns();
	const run = runs.find((r) => r.id === runId) ?? null;
	const { events, loading: eventsLoading } = useRunEvents(runId);
	const { approve, loading: approving } = useApproveRun();
	const { reject, loading: rejecting } = useRejectRun();

	const [payloadEdit, setPayloadEdit] = useState("");
	const [rejectReason, setRejectReason] = useState("");
	const [replayOpen, setReplayOpen] = useState(false);

	const canReplay = run?.status === "completed" || run?.status === "failed";

	if (!run) {
		return (
			<div className="text-center py-20">
				<p className="text-muted-foreground">Run not found.</p>
				<Button variant="link" onClick={onBack}>
					Back to monitoring
				</Button>
			</div>
		);
	}

	const isAwaiting = run.status === "awaiting_approval";
	const pendingCall = run.pending_tool_call_json
		? JSON.parse(run.pending_tool_call_json)
		: null;

	const handleApprove = async () => {
		let payload: Record<string, unknown> | undefined;
		if (payloadEdit.trim()) {
			try {
				payload = JSON.parse(payloadEdit);
			} catch {
				return;
			}
		}
		await approve(runId, payload);
	};

	return (
		<div className="flex flex-col gap-6">
			{/* Header */}
			<div className="flex items-center gap-3">
				<Button variant="ghost" size="icon" onClick={onBack}>
					<ArrowLeft className="size-4" />
				</Button>
				<div className="flex-1">
					<h1 className="text-xl font-bold">
						{agentMap.get(run.agent_id) ?? "Run"} — {run.id}
					</h1>
					<div className="flex items-center gap-2 mt-1">
						{statusBadge(run.status as RunStatus)}
						<span className="text-xs text-muted-foreground">
							Created {formatTime(run.created_at)}
						</span>
					</div>
				</div>
				{canReplay && (
					<Button
						variant="outline"
						size="sm"
						onClick={() => setReplayOpen(true)}
						className="shrink-0"
					>
						<PlayCircle className="size-4 mr-1.5" />
						Replay
					</Button>
				)}
			</div>

			{/* Replay dialog */}
			<Dialog open={replayOpen} onOpenChange={setReplayOpen}>
				<DialogContent className="sm:max-w-3xl max-h-[85vh] p-0 gap-0 overflow-hidden">
					<DialogHeader className="px-6 pt-6 pb-0">
						<DialogTitle className="flex items-center gap-2">
							<PlayCircle className="size-5 text-primary" />
							Run Replay
						</DialogTitle>
					</DialogHeader>
					{replayOpen && <ReplayPanel runId={runId} />}
				</DialogContent>
			</Dialog>

			<Tabs defaultValue={isAwaiting ? "approval" : "timeline"}>
				<TabsList>
					{isAwaiting && (
						<TabsTrigger value="approval">
							<ShieldAlert className="size-3.5 mr-1.5" />
							Approval
						</TabsTrigger>
					)}
					<TabsTrigger value="timeline">
						<Clock className="size-3.5 mr-1.5" />
						Timeline
					</TabsTrigger>
					<TabsTrigger value="details">
						<Cpu className="size-3.5 mr-1.5" />
						Details
					</TabsTrigger>
				</TabsList>

				{/* Approval tab */}
				{isAwaiting && (
					<TabsContent value="approval" className="mt-4">
						<Card className="border-amber-300">
							<CardHeader>
								<CardTitle className="text-sm flex items-center gap-2">
									<ShieldAlert className="size-4 text-amber-600" />
									Pending Tool Call
								</CardTitle>
								<CardDescription>
									Review and approve/reject this tool call. You can edit the
									payload to fix hallucinations.
								</CardDescription>
							</CardHeader>
							<CardContent className="flex flex-col gap-4">
								{pendingCall && (
									<div>
										<p className="text-sm font-medium mb-1">
											Tool: {pendingCall.name ?? "unknown"}
										</p>
										<pre className="text-xs font-mono bg-muted p-3 rounded-md overflow-auto max-h-48">
											{JSON.stringify(
												pendingCall.arguments ?? pendingCall,
												null,
												2,
											)}
										</pre>
									</div>
								)}

								<div className="flex flex-col gap-2">
									<label className="text-sm font-medium" htmlFor="payload-edit">
										Override Payload (optional JSON)
									</label>
									<Textarea
										id="payload-edit"
										className="font-mono text-xs min-h-20"
										value={payloadEdit}
										onChange={(e) => setPayloadEdit(e.target.value)}
										placeholder='{"key": "fixed_value"}'
										spellCheck={false}
									/>
								</div>

								<div className="flex flex-col gap-2">
									<label
										className="text-sm font-medium"
										htmlFor="reject-reason"
									>
										Rejection Reason (optional)
									</label>
									<Textarea
										id="reject-reason"
										className="text-sm min-h-12"
										value={rejectReason}
										onChange={(e) => setRejectReason(e.target.value)}
										placeholder="Reason for rejection"
									/>
								</div>

								<div className="flex gap-3">
									<Button
										onClick={handleApprove}
										disabled={approving || rejecting}
										className="bg-emerald-600 hover:bg-emerald-700"
									>
										{approving ? (
											<Loader2 className="size-4 animate-spin" />
										) : (
											<CheckCircle2 className="size-4" />
										)}
										Approve
									</Button>
									<Button
										variant="destructive"
										onClick={() => reject(runId, rejectReason || undefined)}
										disabled={approving || rejecting}
									>
										{rejecting ? (
											<Loader2 className="size-4 animate-spin" />
										) : (
											<XCircle className="size-4" />
										)}
										Reject
									</Button>
								</div>
							</CardContent>
						</Card>
					</TabsContent>
				)}

				{/* Timeline tab */}
				<TabsContent value="timeline" className="mt-4">
					<Card>
						<CardHeader>
							<CardTitle className="text-sm">Event Timeline</CardTitle>
						</CardHeader>
						<CardContent>
							{eventsLoading ? (
								<div className="flex items-center justify-center py-8">
									<Loader2 className="size-5 animate-spin text-muted-foreground" />
								</div>
							) : events.length === 0 ? (
								<p className="text-sm text-muted-foreground text-center py-8">
									No events recorded for this run.
								</p>
							) : (
								<div className="flex flex-col gap-3">
									{events.map((event) => (
										<EventEntry key={event.id} event={event} />
									))}
								</div>
							)}
						</CardContent>
					</Card>
				</TabsContent>

				{/* Details tab */}
				<TabsContent value="details" className="mt-4">
					<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
						<Card>
							<CardHeader>
								<CardTitle className="text-sm">Input</CardTitle>
							</CardHeader>
							<CardContent>
								<pre className="text-xs font-mono bg-muted p-3 rounded-md overflow-auto max-h-64">
									{run.input_json
										? JSON.stringify(JSON.parse(run.input_json), null, 2)
										: "null"}
								</pre>
							</CardContent>
						</Card>

						<Card>
							<CardHeader>
								<CardTitle className="text-sm">Output</CardTitle>
							</CardHeader>
							<CardContent>
								<pre className="text-xs font-mono bg-muted p-3 rounded-md overflow-auto max-h-64">
									{run.output_json
										? JSON.stringify(JSON.parse(run.output_json), null, 2)
										: "null"}
								</pre>
							</CardContent>
						</Card>
					</div>
				</TabsContent>
			</Tabs>
		</div>
	);
}

// ── Event Entry ─────────────────────────────────────────────

/** AG-UI event type → icon + color */
function eventIcon(type: string): React.ReactNode {
	switch (type) {
		case "RUN_STARTED":
			return <Play className="size-3.5 text-blue-500" />;
		case "TEXT_MESSAGE_START":
			return <MessageSquare className="size-3.5 text-blue-500" />;
		case "TEXT_MESSAGE_CONTENT":
			return <Type className="size-3.5 text-slate-500" />;
		case "TEXT_MESSAGE_END":
			return <MessageSquare className="size-3.5 text-blue-500" />;
		case "TOOL_CALL_START":
			return <Wrench className="size-3.5 text-purple-500" />;
		case "TOOL_CALL_ARGS":
			return <Code className="size-3.5 text-purple-500" />;
		case "TOOL_CALL_END":
			return <CheckCircle2 className="size-3.5 text-emerald-500" />;
		case "STEP_STARTED":
			return <Brain className="size-3.5 text-cyan-500" />;
		case "STEP_FINISHED":
			return <Brain className="size-3.5 text-cyan-500" />;
		case "RUN_FINISHED":
			return <CheckCircle2 className="size-3.5 text-emerald-500" />;
		case "RUN_ERROR":
			return <XCircle className="size-3.5 text-red-500" />;
		case "STATE_SNAPSHOT":
			return <Camera className="size-3.5 text-slate-500" />;
		case "STATE_DELTA":
			return <RefreshCw className="size-3.5 text-slate-500" />;
		default:
			return <Clock className="size-3.5 text-muted-foreground" />;
	}
}

/** Convert AG-UI event type to a readable label */
function eventLabel(type: string): string {
	switch (type) {
		case "RUN_STARTED":
			return "Run Started";
		case "TEXT_MESSAGE_START":
			return "Message Start";
		case "TEXT_MESSAGE_CONTENT":
			return "Text Content";
		case "TEXT_MESSAGE_END":
			return "Message Complete";
		case "TOOL_CALL_START":
			return "Tool Call Start";
		case "TOOL_CALL_ARGS":
			return "Tool Call Args";
		case "TOOL_CALL_END":
			return "Tool Call End";
		case "STEP_STARTED":
			return "Step Started";
		case "STEP_FINISHED":
			return "Step Finished";
		case "RUN_FINISHED":
			return "Run Finished";
		case "RUN_ERROR":
			return "Run Error";
		case "STATE_SNAPSHOT":
			return "State Snapshot";
		case "STATE_DELTA":
			return "State Update";
		default:
			return type;
	}
}

/** Extract a short summary from the AG-UI event payload */
function eventSummary(
	type: string,
	payload: Record<string, unknown> | null,
): string | null {
	if (!payload) return null;

	switch (type) {
		case "RUN_STARTED":
			return "Run started";
		case "TEXT_MESSAGE_START":
			return "Message started";
		case "TEXT_MESSAGE_CONTENT": {
			const text = (payload.delta ?? payload.content ?? "") as string;
			return text.length > 80 ? `${text.slice(0, 80)}…` : text;
		}
		case "TEXT_MESSAGE_END":
			return "Message complete";
		case "TOOL_CALL_START": {
			const name = (payload.toolName ?? "unknown") as string;
			return `Tool: ${name}`;
		}
		case "TOOL_CALL_ARGS": {
			const args = (payload.delta ?? payload.args ?? "") as string;
			return args.length > 60 ? `${args.slice(0, 60)}…` : args;
		}
		case "TOOL_CALL_END": {
			const toolName = (payload.toolName ?? "") as string;
			const result = payload.result
				? JSON.stringify(payload.result).slice(0, 60)
				: "";
			return toolName
				? `Tool: ${toolName}${result ? ` — ${result}` : ""}`
				: result || "Tool result";
		}
		case "STEP_STARTED":
			return "Thinking…";
		case "STEP_FINISHED": {
			const content = (payload.content ?? "") as string;
			return content.length > 80 ? `${content.slice(0, 80)}…` : content;
		}
		case "RUN_FINISHED": {
			const reason = (payload.finishReason ?? "stop") as string;
			const usage = payload.usage as
				| { promptTokens?: number; completionTokens?: number }
				| undefined;
			if (usage?.promptTokens != null) {
				return `Completed (${reason}) — ${usage.promptTokens}p + ${usage.completionTokens ?? 0}c tokens`;
			}
			return `Completed (${reason})`;
		}
		case "RUN_ERROR": {
			const err =
				typeof payload.error === "string"
					? payload.error
					: ((payload.message as string) ?? "Unknown error");
			return err.length > 100 ? `${err.slice(0, 100)}…` : err;
		}
		case "STATE_SNAPSHOT":
			return "State snapshot";
		case "STATE_DELTA":
			return "State update";
		default:
			return null;
	}
}

/** Color accent for the event type badge */
function eventBadgeClass(type: string): string {
	if (type.startsWith("TEXT_MESSAGE"))
		return "bg-blue-500/10 text-blue-700 border-blue-200";
	if (type.startsWith("TOOL_CALL"))
		return "bg-purple-500/10 text-purple-700 border-purple-200";
	if (type.startsWith("STEP_"))
		return "bg-cyan-500/10 text-cyan-700 border-cyan-200";
	if (type === "RUN_FINISHED")
		return "bg-emerald-500/10 text-emerald-700 border-emerald-200";
	if (type === "RUN_ERROR") return "bg-red-500/10 text-red-700 border-red-200";
	if (type === "RUN_STARTED")
		return "bg-blue-500/10 text-blue-700 border-blue-200";
	return "bg-slate-500/10 text-slate-700 border-slate-200";
}

function EventEntry({ event }: { event: EventRow }) {
	const [expanded, setExpanded] = useState(false);
	const payload = event.payload_json ? JSON.parse(event.payload_json) : null;
	const summary = eventSummary(event.type, payload);

	return (
		<button
			type="button"
			className="flex gap-3 rounded-md border p-3 cursor-pointer hover:bg-muted/50 transition-colors text-left"
			onClick={() => setExpanded(!expanded)}
			onKeyDown={(e) => {
				if (e.key === "Enter") setExpanded(!expanded);
			}}
		>
			<div className="mt-0.5">{eventIcon(event.type)}</div>
			<div className="flex-1 min-w-0">
				<div className="flex items-center justify-between gap-2">
					<div className="flex items-center gap-2 min-w-0">
						<Badge
							variant="outline"
							className={`text-[10px] shrink-0 ${eventBadgeClass(event.type)}`}
						>
							{eventLabel(event.type)}
						</Badge>
						{summary && (
							<span className="text-xs text-muted-foreground truncate">
								{summary}
							</span>
						)}
					</div>
					<span className="text-xs text-muted-foreground shrink-0">
						{formatTime(event.created_at)}
					</span>
				</div>
				{expanded && payload && (
					<pre className="text-xs font-mono bg-muted p-2 rounded mt-2 overflow-auto max-h-48">
						{JSON.stringify(payload, null, 2)}
					</pre>
				)}
			</div>
		</button>
	);
}
