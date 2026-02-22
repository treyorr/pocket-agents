import {
	CaretDownOutlined,
	CaretRightOutlined,
	CheckCircleOutlined,
	CheckOutlined,
	CloseOutlined,
	LoadingOutlined,
	WarningOutlined,
} from "@ant-design/icons";
import type { DynamicToolUIPart, ToolUIPart } from "ai";
import { Button, Space } from "antd";
import { useState } from "react";
import { ToolCallArgs } from "./ToolCallArgs";

interface ToolCallCardProps {
	toolPart: ToolUIPart | DynamicToolUIPart;
	toolName: string;
	expanded: boolean;
	onToggle: () => void;
	addToolResult: <TOOL extends string>(result: {
		state?: "output-available";
		tool: TOOL;
		toolCallId: string;
		output: unknown;
		errorText?: never;
	}) => Promise<void>;
}

/** Try to parse and format values for display */
function formatValue(val: unknown): string {
	if (val === undefined || val === null) return "";
	if (typeof val === "string") {
		const trimmed = val.trim();
		if (!trimmed) return "";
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
	toolPart,
	toolName,
	expanded,
	onToggle,
	addToolResult,
}: ToolCallCardProps) {
	const toolCallId = toolPart.toolCallId;
	const [isSubmitting, setIsSubmitting] = useState(false);

	const isWaitingForApproval =
		toolPart.state === "approval-requested" ||
		toolPart.state === "approval-responded";
	const isResult =
		toolPart.state === "output-available" ||
		toolPart.state === "output-error" ||
		toolPart.state === "output-denied";

	let status: "running" | "success" | "error" = "running";
	if (toolPart.state === "output-error" || toolPart.state === "output-denied") {
		status = "error";
	} else if (toolPart.state === "output-available") {
		status = "success";
	}

	const handleApproval = async (approved: boolean) => {
		setIsSubmitting(true);
		try {
			if (approved) {
				const response = await fetch("/api/tools/execute", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						tool: toolName,
						args: toolPart.input,
					}),
				});
				const data = await response.json();
				await addToolResult({
					tool: toolName,
					toolCallId,
					output: data,
				});
			} else {
				await addToolResult({
					tool: toolName,
					toolCallId,
					output: { error: "User denied tool execution" },
				});
			}
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			await addToolResult({
				tool: toolName,
				toolCallId,
				output: { error: `Failed to execute tool: ${msg}` },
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

	const showBody = expanded || isWaitingForApproval;

	return (
		<div className={`tool-card ${statusClass}`}>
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
				<span className="tool-card-name">{toolName}</span>
				{status === "running" && (
					<span className="tool-card-badge">running…</span>
				)}
				{status === "error" && (
					<span className="tool-card-badge tool-card-badge--error">FAILED</span>
				)}
			</button>

			{showBody && (
				<div className="tool-card-body">
					<div className="tool-card-section">
						<div className="tool-card-section-label">Arguments</div>
						<ToolCallArgs args={toolPart.input} />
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
								{formatValue(
									toolPart.state === "output-error"
										? toolPart.errorText
										: toolPart.state === "output-denied"
											? { error: "Tool execution denied" }
											: toolPart.state === "output-available"
												? toolPart.output
												: undefined,
								)}
							</pre>
						</div>
					)}
				</div>
			)}
		</div>
	);
}
