import {
	CheckCircleOutlined,
	ClockCircleOutlined,
	CloseCircleOutlined,
	SearchOutlined,
	SyncOutlined,
	ThunderboltOutlined,
	WarningOutlined,
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
	Badge,
	Button,
	Empty,
	Input,
	Select,
	Statistic,
	Table,
	Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useState } from "react";
import type { RunRow } from "../../engine/shared/types";
import { useAgents } from "../hooks/use-agents";
import { useRuns } from "../hooks/use-runs";
import { apiGet } from "../lib/api";

const { Text } = Typography;

interface PlatformStats {
	counts: {
		agents: number;
		models: number;
		collections: number;
		tools: number;
	};
	runs: {
		total: number;
		completed: number;
		failed: number;
		running: number;
		today: number;
		avg_duration_ms: number | null;
	};
	tokens: {
		total_prompt: number;
		total_completion: number;
		total: number;
	};
	recent_errors: Array<{
		id: string;
		agent_id: string;
		error: string;
		created_at: number;
	}>;
}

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

function formatTokenCount(count: number): string {
	if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
	if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
	return String(count);
}

function formatDuration(ms: number): string {
	if (ms < 1000) return `${ms}ms`;
	return `${(ms / 1000).toFixed(1)}s`;
}

export function MonitoringPage() {
	const { runs, loading, refetch } = useRuns();
	const { agents } = useAgents();
	const [search, setSearch] = useState("");
	const [agentFilter, setAgentFilter] = useState<string | undefined>();
	const [statusFilter, setStatusFilter] = useState<string | undefined>();

	const { data: stats } = useQuery({
		queryKey: ["platform-stats"],
		queryFn: () => apiGet<PlatformStats>("/stats"),
		refetchInterval: 10_000,
	});

	const filtered = runs
		.filter((r) => {
			if (search && !r.id.toLowerCase().includes(search.toLowerCase()))
				return false;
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
				<Link to="/monitoring/$runId" params={{ runId: id }}>
					<Text className="mono" style={{ color: "#1890ff" }}>
						{id.slice(0, 16)}...
					</Text>
				</Link>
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
					return (
						<Text type="secondary">
							<SyncOutlined spin /> active
						</Text>
					);
				const duration = record.updated_at - record.created_at;
				return (
					<Text className="mono">{formatDuration(duration)}</Text>
				);
			},
		},
		{
			title: "Tokens",
			dataIndex: "tokens_total",
			width: 90,
			render: (tokens: number) => {
				if (!tokens) return <Text type="secondary">--</Text>;
				return <Text className="mono">{formatTokenCount(tokens)}</Text>;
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
			{/* Stats overview row */}
			<div className="stat-row">
				<div>
					<Statistic
						title="Total Runs"
						value={stats?.runs.total ?? runs.length}
						prefix={<ThunderboltOutlined />}
					/>
				</div>
				<div>
					<Statistic
						title="Runs Today"
						value={stats?.runs.today ?? 0}
						prefix={<ClockCircleOutlined />}
					/>
				</div>
				<div>
					<Statistic
						title="Completed"
						value={stats?.runs.completed ?? 0}
						prefix={<CheckCircleOutlined />}
						valueStyle={{ color: "#52c41a" }}
					/>
				</div>
				<div>
					<Statistic
						title="Failed"
						value={stats?.runs.failed ?? 0}
						prefix={<CloseCircleOutlined />}
						valueStyle={
							(stats?.runs.failed ?? 0) > 0 ? { color: "#cf1322" } : undefined
						}
					/>
				</div>
				<div>
					<Statistic
						title="Total Tokens"
						value={formatTokenCount(stats?.tokens.total ?? 0)}
						prefix={<ThunderboltOutlined />}
					/>
				</div>
			</div>

			{/* Supplementary stats line */}
			{stats?.runs.avg_duration_ms != null && (
				<div style={{ marginBottom: 12 }}>
					<Text type="secondary" style={{ fontSize: 12 }}>
						{"Avg duration: "}
						{formatDuration(stats.runs.avg_duration_ms)}
						{stats.runs.running > 0 && (
							<>
								{" | "}
								<Badge status="processing" />
								{` ${stats.runs.running} running now`}
							</>
						)}
						{stats.tokens.total > 0 && (
							<>
								{" | Prompt: "}
								{formatTokenCount(stats.tokens.total_prompt)}
								{" | Completion: "}
								{formatTokenCount(stats.tokens.total_completion)}
							</>
						)}
					</Text>
				</div>
			)}

			{/* Filters */}
			<div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
				<Input
					prefix={<SearchOutlined />}
					placeholder="Search by run ID..."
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
				<Button
					icon={<SyncOutlined />}
					onClick={() => refetch()}
					size="small"
					style={{ marginLeft: "auto" }}
				>
					Refresh
				</Button>
			</div>

			{/* Runs table */}
			<Table
				dataSource={filtered}
				columns={columns}
				rowKey="id"
				size="small"
				bordered
				loading={loading}
				pagination={{ pageSize: 30, size: "small" }}
				locale={{
					emptyText: (
						<Empty
							description="No runs yet. Start a run from an agent's chat panel or via the API."
							image={Empty.PRESENTED_IMAGE_SIMPLE}
						/>
					),
				}}
			/>

			{/* Recent errors section */}
			{stats?.recent_errors && stats.recent_errors.length > 0 && (
				<div className="bordered-section" style={{ marginTop: 12 }}>
					<Typography.Title level={5} style={{ margin: "0 0 8px 0" }}>
						<WarningOutlined style={{ color: "#cf1322", marginRight: 8 }} />
						Recent Errors
					</Typography.Title>
					<Table
						dataSource={stats.recent_errors}
						columns={[
							{
								title: "Run",
								dataIndex: "id",
								width: 160,
								render: (id: string) => (
									<Link to="/monitoring/$runId" params={{ runId: id }}>
										<Text className="mono" style={{ color: "#1890ff" }}>
											{id.slice(0, 16)}...
										</Text>
									</Link>
								),
							},
							{
								title: "Agent",
								dataIndex: "agent_id",
								width: 140,
								render: (agentId: string) => {
									const agent = agents.find((a) => a.id === agentId);
									return (
										<Text>{agent?.name ?? agentId.slice(0, 12)}</Text>
									);
								},
							},
							{
								title: "Error",
								dataIndex: "error",
								render: (error: string) => (
									<Text type="danger" ellipsis>
										{error}
									</Text>
								),
							},
							{
								title: "Time",
								dataIndex: "created_at",
								width: 160,
								render: (ts: number) => new Date(ts).toLocaleString(),
							},
						]}
						rowKey="id"
						size="small"
						bordered
						pagination={false}
					/>
				</div>
			)}
		</div>
	);
}
