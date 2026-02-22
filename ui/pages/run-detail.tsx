import {
	CheckCircleOutlined,
	ClockCircleOutlined,
	CloseCircleOutlined,
	CodeOutlined,
	MessageOutlined,
	ThunderboltOutlined,
	ToolOutlined,
} from "@ant-design/icons";
import { useParams } from "@tanstack/react-router";
import {
	Badge,
	Button,
	Descriptions,
	Modal,
	Tag,
	Timeline,
	Typography,
} from "antd";
import { useState } from "react";
import type { EventRow } from "../../engine/shared/types";
import { useAgents } from "../hooks/use-agents";
import { useRun, useRunEvents } from "../hooks/use-runs";

const { Text, Title } = Typography;

const statusColor: Record<
	string,
	"success" | "processing" | "error" | "warning" | "default"
> = {
	completed: "success",
	running: "processing",
	failed: "error",
	awaiting_approval: "warning",
	pending: "default",
};

function getEventIcon(type: string) {
	if (type.includes("TEXT_MESSAGE"))
		return <MessageOutlined style={{ color: "#1890ff" }} />;
	if (type.includes("TOOL_CALL"))
		return <ToolOutlined style={{ color: "#faad14" }} />;
	if (type.includes("RUN_STARTED"))
		return <ThunderboltOutlined style={{ color: "#52c41a" }} />;
	if (type.includes("RUN_FINISHED"))
		return <CheckCircleOutlined style={{ color: "#52c41a" }} />;
	if (type.includes("RUN_ERROR"))
		return <CloseCircleOutlined style={{ color: "#ff4d4f" }} />;
	if (type.includes("STEP"))
		return <ClockCircleOutlined style={{ color: "#8c8c8c" }} />;
	return <CodeOutlined style={{ color: "#8c8c8c" }} />;
}

function getEventLabel(event: EventRow): string {
	const payload = JSON.parse(event.payload_json);
	const data = payload.data || {};

	switch (event.type) {
		case "RUN_STARTED":
			return "Run started";
		case "RUN_FINISHED":
			return `Run finished — ${data.finishReason ?? "stop"}`;
		case "RUN_ERROR":
			return `Run error: ${data.error ?? "unknown"}`;
		case "TEXT_MESSAGE_START":
			return "Message started";
		case "TEXT_MESSAGE_CONTENT":
			return data.text ?? data.delta ?? "";
		case "TEXT_MESSAGE_END":
			return "Message ended";
		case "TOOL_CALL_START":
			return `Tool call: ${data.toolName ?? "unknown"}`;
		case "TOOL_CALL_ARGS":
			return `Args: ${data.delta ?? ""}`;
		case "TOOL_CALL_RESULT":
		case "TOOL_CALL_END":
			return `Tool result: ${data.toolName ?? "done"}`;
		case "STEP_STARTED":
			return "Thinking…";
		case "STEP_FINISHED":
			return "Thinking complete";
		default:
			return event.type;
	}
}

export function RunDetailPage() {
	const { runId } = useParams({ strict: false }) as { runId: string };
	const { run, loading } = useRun(runId);
	const { events } = useRunEvents(runId);
	const { agents } = useAgents();
	const [jsonModalOpen, setJsonModalOpen] = useState(false);

	if (loading || !run) {
		return <div style={{ padding: 40, textAlign: "center" }}>Loading…</div>;
	}

	const agent = agents.find((a) => a.id === run.agent_id);
	const duration = run.updated_at - run.created_at;

	// Collapse TEXT_MESSAGE_CONTENT events into accumulated text
	const timelineEvents = events.filter(
		(e) => !["TEXT_MESSAGE_CONTENT"].includes(e.type),
	);

	return (
		<div>
			<div className="bordered-section" style={{ marginBottom: 16 }}>
				<Title level={5} style={{ margin: "0 0 12px 0" }}>
					Run Metadata
				</Title>
				<Descriptions column={3} size="small" bordered>
					<Descriptions.Item label="Run ID">
						<Text className="mono" copyable>
							{run.id}
						</Text>
					</Descriptions.Item>
					<Descriptions.Item label="Agent">
						<Text>{agent?.name ?? run.agent_id}</Text>
					</Descriptions.Item>
					<Descriptions.Item label="Status">
						<Badge
							status={statusColor[run.status] ?? "default"}
							text={run.status}
						/>
					</Descriptions.Item>
					<Descriptions.Item label="Started">
						{new Date(run.created_at).toLocaleString()}
					</Descriptions.Item>
					<Descriptions.Item label="Duration">
						<Text className="mono">{(duration / 1000).toFixed(1)}s</Text>
					</Descriptions.Item>
					<Descriptions.Item label="Events">{events.length}</Descriptions.Item>
					{run.tokens_total > 0 && (
						<Descriptions.Item label="Tokens">
							<Text className="mono">
								{run.tokens_total.toLocaleString()} total (
								{run.tokens_prompt.toLocaleString()} prompt,{" "}
								{run.tokens_completion.toLocaleString()} completion)
							</Text>
						</Descriptions.Item>
					)}
				</Descriptions>
			</div>

			<div
				style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 12 }}
			>
				<div className="bordered-section">
					<div
						style={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "center",
							marginBottom: 12,
						}}
					>
						<Title level={5} style={{ margin: 0 }}>
							Timeline
						</Title>
						<Button
							size="small"
							icon={<CodeOutlined />}
							onClick={() => setJsonModalOpen(true)}
						>
							View JSON
						</Button>
					</div>
					<Timeline
						items={timelineEvents.map((event) => ({
							dot: getEventIcon(event.type),
							children: (
								<div>
									<div
										style={{ display: "flex", justifyContent: "space-between" }}
									>
										<Tag style={{ fontSize: 11 }}>{event.type}</Tag>
										<Text type="secondary" style={{ fontSize: 11 }}>
											{new Date(event.created_at).toLocaleTimeString()}
										</Text>
									</div>
									<Text style={{ fontSize: 12 }}>{getEventLabel(event)}</Text>
								</div>
							),
						}))}
					/>
				</div>

				<div className="bordered-section">
					<Title level={5} style={{ margin: "0 0 12px 0" }}>
						Input / Output
					</Title>
					<div style={{ marginBottom: 12 }}>
						<Text type="secondary" style={{ fontSize: 11 }}>
							Input
						</Text>
						<pre
							style={{
								fontSize: 11,
								fontFamily: "monospace",
								background: "#0a0a0a",
								padding: 8,
								borderRadius: 4,
								overflow: "auto",
								maxHeight: 200,
							}}
						>
							{JSON.stringify(JSON.parse(run.input_json), null, 2)}
						</pre>
					</div>
					{run.output_json && (
						<div>
							<Text type="secondary" style={{ fontSize: 11 }}>
								Output
							</Text>
							<pre
								style={{
									fontSize: 11,
									fontFamily: "monospace",
									background: "#0a0a0a",
									padding: 8,
									borderRadius: 4,
									overflow: "auto",
									maxHeight: 300,
								}}
							>
								{JSON.stringify(JSON.parse(run.output_json), null, 2)}
							</pre>
						</div>
					)}
				</div>
			</div>

			<Modal
				title="Raw Events JSON"
				open={jsonModalOpen}
				onCancel={() => setJsonModalOpen(false)}
				footer={null}
				width={700}
			>
				<pre
					style={{
						fontSize: 11,
						fontFamily: "monospace",
						maxHeight: 500,
						overflow: "auto",
						whiteSpace: "pre-wrap",
					}}
				>
					{JSON.stringify(
						events.map((e) => ({
							type: e.type,
							...JSON.parse(e.payload_json),
						})),
						null,
						2,
					)}
				</pre>
			</Modal>
		</div>
	);
}
