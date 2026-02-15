import {
	CaretDownOutlined,
	CaretRightOutlined,
	CheckCircleOutlined,
	CheckOutlined,
	CloseOutlined,
	LoadingOutlined,
	WarningOutlined,
} from "@ant-design/icons";
import type { ToolInvocation } from "ai";
import { Button, Space } from "antd";
import { useState } from "react";
import { ToolCallArgs } from "./ToolCallArgs";

interface ToolCallCardProps {
	toolInvocation: ToolInvocation;
	expanded: boolean;
	onToggle: () => void;
	addToolResult: (result: { toolCallId: string; result: unknown }) => void;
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

export function ToolCallCard({
	toolInvocation,
	expanded,
	onToggle,
	addToolResult,
}: ToolCallCardProps) {
	const toolCallId = toolInvocation.toolCallId;
	const isResult = "result" in toolInvocation;

	// Determine status
	// Vercel SDK: if 'result' exists, it's done. If not, it's 'call' (running/pending).
	// We handle error if result contains 'error' property (our convention)
	let status: "running" | "success" | "error" = "running";
	if (isResult) {
		status = "success";
		const result = toolInvocation.result;
		if (result && typeof result === "object" && "error" in result) {
			status = "error";
		}
	} else {
		status = "running";
	}

	// HITL: If status is running (no result yet), and it's a client-side tool
	// (which Vercel SDK handles by sending 'tool-call' without result),
	// we assume it effectively "requires approval" or client intervention.
	// For "read-only" tools that just ran, Vercel might auto-execute if we configured it so?
	// But in our backend `tools.ts`, we explicitly omitted `execute` for requires_approval tools.
	// So if we see a tool invocation without result here, it IS waiting for us!
	const isWaitingForApproval = !isResult;

	const [isSubmitting, setIsSubmitting] = useState(false);

	const handleApproval = async (approved: boolean) => {
		setIsSubmitting(true);
		try {
			if (approved) {
				// Approved -> Execute the tool via our API
				const response = await fetch("/api/tools/execute", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						tool: toolInvocation.toolName,
						args: toolInvocation.args,
					}),
				});
				const data = await response.json();

				// Feed result back to chat
				addToolResult({
					toolCallId,
					result: data,
				});
			} else {
				// Denied -> Add "User denied" result
				addToolResult({
					toolCallId,
					result: { error: "User denied tool execution" },
				});
			}
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			addToolResult({
				toolCallId,
				result: { error: `Failed to execute tool: ${msg}` },
			});
		} finally {
			setIsSubmitting(false);
		}
	};

	const statusClass =
		status === "error"
			? "tool-card--error"
			: status === "success"
				? "tool-card--success"
				: "tool-card--running";

	// Force expansion if waiting for approval so user sees buttons
	const showBody = expanded || isWaitingForApproval;

	return (
		<div className={`tool-card ${statusClass}`}>
			{/* Header — clickable to expand */}
			<button
				type="button"
				className="tool-card-header"
				onClick={onToggle}
				aria-expanded={showBody}
			>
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

				<span className="tool-card-name">{toolInvocation.toolName}</span>

				{status === "running" && (
					<span className="tool-card-badge">running…</span>
				)}
				{status === "error" && (
					<span className="tool-card-badge tool-card-badge--error">FAILED</span>
				)}
			</button>

			{/* Body */}
			{showBody && (
				<div className="tool-card-body">
					<div className="tool-card-section">
						<div className="tool-card-section-label">Arguments</div>
						<ToolCallArgs args={toolInvocation.args} />
					</div>

					{isWaitingForApproval && (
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

					{isResult && (
						<div className="tool-card-section">
							<div
								className={`tool-card-section-label ${status === "error" ? "tool-card-section-label--error" : ""}`}
							>
								{status === "error" ? "Error" : "Result"}
							</div>
							<pre
								className={`tool-card-pre ${status === "error" ? "tool-card-pre--error" : ""}`}
							>
								{formatValue(toolInvocation.result)}
							</pre>
						</div>
					)}
				</div>
			)}
		</div>
	);
}
