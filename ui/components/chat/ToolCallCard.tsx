import {
	CaretDownOutlined,
	CaretRightOutlined,
	CheckCircleOutlined,
	LoadingOutlined,
	WarningOutlined,
} from "@ant-design/icons";
import type { ToolCallPart, ToolResultPart, UIMessage } from "@tanstack/ai";

interface ToolCallCardProps {
	part: ToolCallPart;
	messages: UIMessage[];
	expanded: boolean;
	onToggle: () => void;
}

/** Try to parse and format values for display */
function formatValue(val: unknown): string {
	if (val === undefined || val === null) return "";
	if (typeof val === "string") {
		const trimmed = val.trim();
		if (!trimmed) return "";
		// If it looks like JSON, try to parse and pretty-print
		if (
			(trimmed.startsWith("{") && trimmed.endsWith("}")) ||
			(trimmed.startsWith("[") && trimmed.endsWith("]"))
		) {
			try {
				const parsed = JSON.parse(trimmed);
				return JSON.stringify(parsed, null, 2);
			} catch {
				return trimmed;
			}
		}
		return trimmed;
	}
	return JSON.stringify(val, null, 2);
}

/** Find the matching ToolResultPart across all messages */
function findResult(
	toolCallId: string,
	messages: UIMessage[],
): ToolResultPart | undefined {
	for (const msg of messages) {
		for (const p of msg.parts) {
			if (p.type === "tool-result" && p.toolCallId === toolCallId) {
				return p;
			}
		}
	}
	return undefined;
}

type Status = "running" | "success" | "error";

function deriveStatus(part: ToolCallPart, result?: ToolResultPart): Status {
	if (result?.state === "error" || result?.error) return "error";
	if (result?.state === "complete") return "success";
	// ToolCallPart state transitions: awaiting-input → input-streaming → input-complete → approval-*
	if (part.state === "approval-responded" || part.state === "input-complete") {
		// Input is done; if no result yet, still running
		return result ? "success" : "running";
	}
	return "running";
}

export function ToolCallCard({
	part,
	messages,
	expanded,
	onToggle,
}: ToolCallCardProps) {
	const result = findResult(part.id, messages);
	const status = deriveStatus(part, result);

	// Try multiple sources for arguments; TanStack AI versions vary
	const rawArgs =
		(part as any).args ??
		(part as any).parameters ??
		(part as any).input ??
		part.arguments;

	const argsDisplay = formatValue(rawArgs);

	const statusClass =
		status === "error"
			? "tool-card--error"
			: status === "success"
				? "tool-card--success"
				: "tool-card--running";

	return (
		<div className={`tool-card ${statusClass}`}>
			{/* Header — clickable to expand */}
			<div className="tool-card-header" onClick={onToggle}>
				<span className="tool-card-chevron">
					{expanded ? <CaretDownOutlined /> : <CaretRightOutlined />}
				</span>

				<span className="tool-card-icon">
					{status === "error" ? (
						<WarningOutlined />
					) : status === "success" ? (
						<CheckCircleOutlined />
					) : (
						<LoadingOutlined spin />
					)}
				</span>

				<span className="tool-card-name">{part.name}</span>

				{status === "running" && (
					<span className="tool-card-badge">running…</span>
				)}
				{status === "error" && (
					<span className="tool-card-badge tool-card-badge--error">FAILED</span>
				)}
			</div>

			{/* Body — arguments + result */}
			{expanded && (
				<div className="tool-card-body">
					<div className="tool-card-section">
						<div className="tool-card-section-label">Arguments</div>
						<pre className="tool-card-pre">{argsDisplay || "{}"}</pre>
					</div>

					{result && (
						<div className="tool-card-section">
							<div
								className={`tool-card-section-label ${status === "error" ? "tool-card-section-label--error" : ""}`}
							>
								{result.error ? "Error" : "Result"}
							</div>
							<pre
								className={`tool-card-pre ${status === "error" ? "tool-card-pre--error" : ""}`}
							>
								{formatValue(result.error ?? result.content)}
							</pre>
						</div>
					)}
				</div>
			)}
		</div>
	);
}
