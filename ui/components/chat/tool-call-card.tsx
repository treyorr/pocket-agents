/**
 * ToolCallCard — state-aware tool call card.
 *
 * Renders a single ToolCallPart with visual state transitions:
 *   awaiting-input / input-streaming → spinner
 *   input-complete (no approval) → executing spinner
 *   approval-requested → approve / deny buttons
 *   approval-responded → executing or denied
 *   output available → collapsible result
 *   error → inline error display
 *
 * @module components/chat/tool-call-card
 */

import {
	AlertCircle,
	Check,
	ChevronDown,
	ChevronRight,
	Loader2,
	Wrench,
	X,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../ui/collapsible";

/** Structural match for TanStack AI ToolCallPart */
export interface ToolCallPartShape {
	type: "tool-call";
	id: string;
	name: string;
	arguments: string;
	state: string;
	approval?: { id: string; needsApproval: boolean; approved?: boolean };
	output?: unknown;
}

/** Structural match for TanStack AI ToolResultPart */
export interface ToolResultPartShape {
	type: "tool-result";
	toolCallId: string;
	content: string;
	state: string;
	error?: string;
}

interface ToolCallCardProps {
	part: ToolCallPartShape;
	result?: ToolResultPartShape;
	onApprove?: (approvalId: string) => void;
	onDeny?: (approvalId: string) => void;
}

export function ToolCallCard({
	part,
	result,
	onApprove,
	onDeny,
}: ToolCallCardProps) {
	const [argsOpen, setArgsOpen] = useState(false);
	const [resultOpen, setResultOpen] = useState(false);

	const needsApproval =
		part.state === "approval-requested" && part.approval?.needsApproval;
	const isDenied =
		part.state === "approval-responded" && part.approval?.approved === false;
	const outputObj =
		typeof part.output === "object" && part.output !== null
			? (part.output as Record<string, unknown>)
			: null;
	const hasOutput =
		part.output !== undefined ||
		(result !== undefined && result.state === "complete");
	const hasError =
		result?.state === "error" || (outputObj !== null && "error" in outputObj);
	const isExecuting =
		!hasOutput &&
		!needsApproval &&
		!isDenied &&
		(part.state === "input-complete" || part.state === "approval-responded");
	const isStreaming =
		part.state === "awaiting-input" || part.state === "input-streaming";

	let parsedArgs: Record<string, unknown> | null = null;
	try {
		if (part.arguments) parsedArgs = JSON.parse(part.arguments);
	} catch {
		/* partial args during streaming */
	}

	const outputText =
		result?.content ??
		(part.output !== undefined
			? typeof part.output === "string"
				? part.output
				: JSON.stringify(part.output, null, 2)
			: null);

	const errorText =
		result?.error ??
		(hasError && part.output ? String(outputObj?.error ?? part.output) : null);

	return (
		<div className="my-2 rounded-lg border bg-card text-card-foreground">
			<div className="py-2.5 px-3">
				{/* Header: tool name + status */}
				<div className="flex items-center gap-2">
					<Wrench className="size-3.5 text-muted-foreground shrink-0" />
					<span className="text-xs font-medium">{part.name}</span>
					<div className="flex items-center gap-1.5 ml-auto">
						{needsApproval && (
							<Badge variant="secondary" className="text-[10px] py-0">
								Approval required
							</Badge>
						)}
						{isDenied && (
							<Badge variant="destructive" className="text-[10px] py-0">
								Denied
							</Badge>
						)}
						{(isExecuting || isStreaming) && (
							<Loader2 className="size-3 animate-spin text-muted-foreground" />
						)}
						{hasOutput && !hasError && (
							<Badge variant="outline" className="text-[10px] py-0">
								Done
							</Badge>
						)}
						{hasError && (
							<Badge variant="destructive" className="text-[10px] py-0">
								Error
							</Badge>
						)}
					</div>
				</div>

				{/* Collapsible arguments */}
				{parsedArgs && Object.keys(parsedArgs).length > 0 && (
					<Collapsible
						open={argsOpen}
						onOpenChange={setArgsOpen}
						className="mt-2"
					>
						<CollapsibleTrigger className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors">
							{argsOpen ? (
								<ChevronDown className="size-3" />
							) : (
								<ChevronRight className="size-3" />
							)}
							Arguments
						</CollapsibleTrigger>
						<CollapsibleContent>
							<pre className="mt-1 rounded-md bg-muted/50 p-2 text-[11px] font-mono overflow-x-auto max-h-40 overflow-y-auto">
								{JSON.stringify(parsedArgs, null, 2)}
							</pre>
						</CollapsibleContent>
					</Collapsible>
				)}

				{/* Approve / Deny buttons */}
				{needsApproval && part.approval && (
					<div className="flex items-center gap-2 mt-2.5">
						<Button
							size="xs"
							onClick={() => onApprove?.(part.approval?.id ?? "")}
						>
							<Check className="size-3" />
							Approve
						</Button>
						<Button
							size="xs"
							variant="outline"
							onClick={() => onDeny?.(part.approval?.id ?? "")}
						>
							<X className="size-3" />
							Deny
						</Button>
					</div>
				)}

				{/* Collapsible result */}
				{hasOutput && !hasError && outputText && (
					<Collapsible
						open={resultOpen}
						onOpenChange={setResultOpen}
						className="mt-2"
					>
						<CollapsibleTrigger className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors">
							{resultOpen ? (
								<ChevronDown className="size-3" />
							) : (
								<ChevronRight className="size-3" />
							)}
							Result
						</CollapsibleTrigger>
						<CollapsibleContent>
							<pre className="mt-1 rounded-md bg-muted/50 p-2 text-[11px] font-mono overflow-x-auto max-h-40 overflow-y-auto">
								{outputText}
							</pre>
						</CollapsibleContent>
					</Collapsible>
				)}

				{/* Error display */}
				{hasError && errorText && (
					<div className="mt-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive flex items-start gap-1.5">
						<AlertCircle className="size-3 mt-0.5 shrink-0" />
						<span className="break-all">{errorText}</span>
					</div>
				)}
			</div>
		</div>
	);
}
