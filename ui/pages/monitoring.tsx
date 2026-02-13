import { SearchOutlined } from "@ant-design/icons";
import { Link } from "@tanstack/react-router";
import { Badge, Button, Input, Select, Table, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useState } from "react";
import type { RunRow } from "../../engine/shared/types";
import { useAgents } from "../hooks/use-agents";
import { useRuns } from "../hooks/use-runs";

const { Text } = Typography;

const statusColor: Record<
	string,
	"success" | "processing" | "error" | "warning" | "default"
> = {
	completed: "success",
	running: "processing",
	failed: "error",
	awaiting_approval: "warning",
	pending: "default",
	waiting: "default",
};

export function MonitoringPage() {
	const { runs, loading } = useRuns();
	const { agents } = useAgents();
	const [search, setSearch] = useState("");
	const [agentFilter, setAgentFilter] = useState<string | undefined>();
	const [statusFilter, setStatusFilter] = useState<string | undefined>();

	const filtered = runs
		.filter((r) => {
			if (search && !r.id.includes(search)) return false;
			if (agentFilter && r.agent_id !== agentFilter) return false;
			if (statusFilter && r.status !== statusFilter) return false;
			return true;
		})
		.sort((a, b) => b.created_at - a.created_at);

	const columns: ColumnsType<RunRow> = [
		{
			title: "Run ID",
			dataIndex: "id",
			width: 200,
			render: (id: string) => (
				<Text className="mono" copyable={{ text: id }}>
					{id.slice(0, 16)}…
				</Text>
			),
		},
		{
			title: "Agent",
			dataIndex: "agent_id",
			render: (agentId: string) => {
				const agent = agents.find((a) => a.id === agentId);
				return <Text>{agent?.name ?? agentId.slice(0, 12)}</Text>;
			},
		},
		{
			title: "Status",
			dataIndex: "status",
			width: 140,
			render: (status: string) => (
				<Badge status={statusColor[status] ?? "default"} text={status} />
			),
		},
		{
			title: "Started",
			dataIndex: "created_at",
			width: 180,
			render: (ts: number) => new Date(ts).toLocaleString(),
		},
		{
			title: "Duration",
			width: 100,
			render: (_, record) => {
				if (record.status === "running" || record.status === "pending")
					return <Text type="secondary">--</Text>;
				const duration = record.updated_at - record.created_at;
				return <Text className="mono">{(duration / 1000).toFixed(1)}s</Text>;
			},
		},
		{
			title: "Tokens",
			dataIndex: "tokens_total",
			width: 90,
			render: (tokens: number) => {
				if (!tokens) return <Text type="secondary">--</Text>;
				if (tokens >= 1_000_000)
					return (
						<Text className="mono">
							{(tokens / 1_000_000).toFixed(1)}M
						</Text>
					);
				if (tokens >= 1_000)
					return (
						<Text className="mono">{(tokens / 1_000).toFixed(1)}K</Text>
					);
				return <Text className="mono">{tokens}</Text>;
			},
		},
		{
			title: "",
			width: 80,
			render: (_, record) => (
				<Link to="/monitoring/$runId" params={{ runId: record.id }}>
					<Button size="small">Details</Button>
				</Link>
			),
		},
	];

	return (
		<div>
			<div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
				<Input
					prefix={<SearchOutlined />}
					placeholder="Search by run ID…"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					style={{ width: 240 }}
				/>
				<Select
					placeholder="All Agents"
					allowClear
					value={agentFilter}
					onChange={setAgentFilter}
					style={{ width: 180 }}
				>
					{agents.map((a) => (
						<Select.Option key={a.id} value={a.id}>
							{a.name}
						</Select.Option>
					))}
				</Select>
				<Select
					placeholder="All Statuses"
					allowClear
					value={statusFilter}
					onChange={setStatusFilter}
					style={{ width: 160 }}
				>
					{[
						"pending",
						"running",
						"completed",
						"failed",
						"awaiting_approval",
					].map((s) => (
						<Select.Option key={s} value={s}>
							{s}
						</Select.Option>
					))}
				</Select>
			</div>

			<Table
				dataSource={filtered}
				columns={columns}
				rowKey="id"
				size="small"
				bordered
				loading={loading}
				pagination={{ pageSize: 30, size: "small" }}
			/>
		</div>
	);
}
