import {
	CaretDownOutlined,
	CaretRightOutlined,
	CheckCircleOutlined,
	LoadingOutlined,
	WarningOutlined,
	CheckOutlined,
	CloseOutlined,
} from "@ant-design/icons";
import { Button, Space, Tooltip } from "antd";
import { useState, useRef } from "react";
import type { ToolCallPart, ToolResultPart, UIMessage } from "@tanstack/ai";
import { ToolCallArgs } from "./ToolCallArgs";

interface ToolCallCardProps {
	part: ToolCallPart;
	messages: UIMessage[];
	expanded: boolean;
	onToggle: () => void;
	addToolApprovalResponse?: (response: {
		id: string;
		approved: boolean;
	}) => void | Promise<void>;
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

/**
 * Derive display status from ToolCallPart + optional ToolResultPart.
 *
 * For server tools the result arrives as a separate ToolResultPart whose
 * `toolCallId` matches `part.id`.  ToolCallPart.state only tracks the
 * *input* lifecycle (awaiting-input → input-complete → approval-*), NOT
 * whether the tool has produced output.
 */
function deriveStatus(part: ToolCallPart, result?: ToolResultPart): Status {
	// 1. A ToolResultPart with an explicit state is the most authoritative signal
	if (result) {
		if (result.state === "error" || result.error) return "error";
		if (result.state === "complete" || result.content != null) return "success";
		// result exists but still streaming
		return "running";
	}

	// 2. Check explicit state from TanStack AI (casting to string as types might be outdated)
	if ((part.state as string) === "output-available") return "success";
	if ((part.state as string) === "output-error") return "error";

	// 3. Client tools / approved tools may populate output directly on the part
	if (
		part.output !== undefined ||
		(part as any).result !== undefined || // Some implementations use result
		(part as any).payload?.result !== undefined
	) {
		return "success";
	}

	// 4. No result yet — still running
	return "running";
}

export function ToolCallCard({
	part,
	messages,
	expanded,
	onToggle,
	addToolApprovalResponse,
}: ToolCallCardProps) {
	const result = findResult(part.id, messages);
	const status = deriveStatus(part, result);
	const parsedArgsRef = useRef(null);



	const statusClass =
		status === "error"
			? "tool-card--error"
			: status === "success"
				? "tool-card--success"
				: "tool-card--running";

	// Approval handling
	const isApprovalRequested = part.state === "approval-requested";
	// Wait, part.approval is only present if we are in approval-requested state usually
	// But let's check state directly.

	const [isSubmitting, setIsSubmitting] = useState(false);

	const handleApproval = async (approved: boolean) => {
		if (!addToolApprovalResponse || !part.approval) return;
		setIsSubmitting(true);
		try {
			await addToolApprovalResponse({
				id: part.approval.id,
				approved,
			});
		} finally {
			setIsSubmitting(false);
		}
	};

	// Force expansion if approval is requested so the user sees the buttons
	const showBody = expanded || isApprovalRequested;

	// Enhanced argument parsing to handle various formats from different AI SDK versions
	// and potential payload locations
	const rawArgs =
		(part as any).args ??
		(part as any).arguments ??
		(part as any).parameters ??
		(part as any).input ??
		(part as any).payload?.input ?? // Sometimes nested in payload
		(part as any).payload?.args ??
		null;

	// Debug logging to help identify why args might be missing
	if (process.env.NODE_ENV !== "production" && !rawArgs && !parsedArgsRef.current) {
		console.debug("[ToolCallCard] Missing arguments for part:", part);
	}

	// Parse arguments if they are a string (common with TanStack AI tool calls)
	let parsedArgs = rawArgs;



	if (typeof rawArgs === "string") {
		try {
			// If it looks like JSON, parse it
			if (rawArgs.trim().startsWith("{") || rawArgs.trim().startsWith("[")) {
				parsedArgs = JSON.parse(rawArgs);
			}
		} catch (e) {
			console.warn("[ToolCallCard] Failed to parse args:", rawArgs, e);
		}
	}

	// If we still have no args, but we have an approval request with input in the payload/data
	if (!parsedArgs && isApprovalRequested && (part as any).approval?.input) {
		parsedArgs = (part as any).approval.input;
	}

	const argsDisplay = formatValue(parsedArgs);

	return (
		<div className={`tool-card ${statusClass}`}>
			{/* Header — clickable to expand */}
			<div className="tool-card-header" onClick={onToggle}>
				<span className="tool-card-chevron">
					{showBody ? <CaretDownOutlined /> : <CaretRightOutlined />}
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

			{/* Body — arguments + result + approval */}
			{showBody && (
				<div className="tool-card-body">
					<div className="tool-card-section">
						<div className="tool-card-section-label">Arguments</div>
						<ToolCallArgs args={parsedArgs} />
					</div>

					{isApprovalRequested && addToolApprovalResponse && part.approval && (
						<div className="tool-card-section tool-card-approval">
							<div className="tool-card-section-label tool-card-section-label--approval">
								Review Request
							</div>
							<div className="tool-card-approval-text">
								This tool requires your approval to proceed.
							</div>
							<Space style={{ marginTop: 8 }}>
								<Button
									type="primary"
									size="small"
									icon={<CheckOutlined />}
									onClick={() => handleApproval(true)}
									loading={isSubmitting}
									disabled={isSubmitting}
								>
									Approve
								</Button>
								<Button
									type="default"
									danger
									size="small"
									icon={<CloseOutlined />}
									onClick={() => handleApproval(false)}
									loading={isSubmitting}
									disabled={isSubmitting}
								>
									Deny
								</Button>
							</Space>
						</div>
					)}

					{(result?.content != null ||
						result?.error ||
						part.output != null ||
						(part as any).result != null) && (
							<div className="tool-card-section">
								<div
									className={`tool-card-section-label ${status === "error" ? "tool-card-section-label--error" : ""}`}
								>
									{status === "error" ? "Error" : "Result"}
								</div>
								<pre
									className={`tool-card-pre ${status === "error" ? "tool-card-pre--error" : ""}`}
								>
									{formatValue(
										result?.error ??
										result?.content ??
										part.output ??
										(part as any).result ??
										(part as any).payload?.result,
									)}
								</pre>
							</div>
						)}

					{/* Debug info for troubleshooting args/state */}
					{process.env.NODE_ENV !== "production" && (
						<div className="tool-card-section">
							<details>
								<summary className="text-xs text-gray-400 cursor-pointer">
									Debug: Raw Part Data
								</summary>
								<pre className="text-xs bg-gray-100 p-2 overflow-auto mt-1">
									{JSON.stringify(part, null, 2)}
								</pre>
							</details>
						</div>
					)}
				</div>
			)}
		</div>
	);
}
