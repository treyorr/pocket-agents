import {
	ClockCircleOutlined,
	DashboardOutlined,
	RobotOutlined,
	ThunderboltOutlined,
	WarningOutlined,
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Badge, Button, Empty, Statistic, Table, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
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

function formatTokenCount(count: number): string {
	if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
	if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
	return String(count);
}

export function DashboardPage() {
	const { agents } = useAgents();
	const { runs } = useRuns();

	const { data: stats } = useQuery({
		queryKey: ["platform-stats"],
		queryFn: () => apiGet<PlatformStats>("/stats"),
		refetchInterval: 10_000,
		retry: 2,
	});

	const recentRuns = [...runs]
		.sort((a, b) => b.created_at - a.created_at)
		.slice(0, 10);

	const agentColumns: ColumnsType<(typeof agents)[number]> = [
		{
			title: "",
			dataIndex: "id",
			width: 32,
			render: () => <Badge status="success" />,
		},
		{
			title: "Name",
			dataIndex: "name",
			render: (name: string, record) => (
				<Link to="/agents/$id" params={{ id: record.id }}>
					<Text strong>{name}</Text>
				</Link>
			),
		},
		{
			title: "Model",
			dataIndex: "chat_model_id",
			render: (id: string) => <Text className="mono">{id}</Text>,
		},
		{
			title: "",
			dataIndex: "id",
			width: 80,
			render: (_: string, record) => (
				<Link to="/agents/$id" params={{ id: record.id }}>
					<Button size="small">View</Button>
				</Link>
			),
		},
	];

	const runColumns: ColumnsType<(typeof runs)[number]> = [
		{
			title: "Run ID",
			dataIndex: "id",
			width: 180,
			render: (id: string) => (
				<Text className="mono" copyable={{ text: id }}>
					{id.slice(0, 12)}...
				</Text>
			),
		},
		{
			title: "Agent",
			dataIndex: "agent_id",
			render: (id: string) => {
				const agent = agents.find((a) => a.id === id);
				return <Text>{agent?.name ?? `${id.slice(0, 12)}...`}</Text>;
			},
		},
		{
			title: "Status",
			dataIndex: "status",
			width: 120,
			render: (status: string) => (
				<Badge
					status={
						status === "completed"
							? "success"
							: status === "failed"
								? "error"
								: status === "running"
									? "processing"
									: "default"
					}
					text={status}
				/>
			),
		},
		{
			title: "Tokens",
			dataIndex: "tokens_total",
			width: 90,
			render: (tokens: number) => (
				<Text className="mono">{tokens ? formatTokenCount(tokens) : "--"}</Text>
			),
		},
		{
			title: "Time",
			dataIndex: "created_at",
			width: 160,
			render: (ts: number) => new Date(ts).toLocaleTimeString(),
		},
	];

	const errorColumns: ColumnsType<PlatformStats["recent_errors"][number]> = [
		{
			title: "Run",
			dataIndex: "id",
			width: 140,
			render: (id: string) => (
				<Link to="/monitoring/$runId" params={{ runId: id }}>
					<Text className="mono">{id.slice(0, 12)}...</Text>
				</Link>
			),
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
			width: 140,
			render: (ts: number) => new Date(ts).toLocaleTimeString(),
		},
	];

	return (
		<div>
			<div className="stat-row">
				<div>
					<Statistic
						title="Agents"
						value={stats?.counts.agents ?? agents.length}
						prefix={<RobotOutlined />}
					/>
				</div>
				<div>
					<Statistic
						title="Runs Today"
						value={stats?.runs.today ?? 0}
						prefix={<ThunderboltOutlined />}
					/>
				</div>
				<div>
					<Statistic
						title="Completed"
						value={stats?.runs.completed ?? 0}
						prefix={<DashboardOutlined />}
					/>
				</div>
				<div>
					<Statistic
						title="Total Runs"
						value={stats?.runs.total ?? runs.length}
						prefix={<ClockCircleOutlined />}
					/>
				</div>
				<div>
					<Statistic
						title="Total Tokens"
						value={formatTokenCount(stats?.tokens.total ?? 0)}
						prefix={<ThunderboltOutlined />}
					/>
				</div>
				{(stats?.runs.failed ?? 0) > 0 && (
					<div>
						<Statistic
							title="Failed Runs"
							value={stats?.runs.failed ?? 0}
							prefix={<WarningOutlined />}
							styles={{ content: { color: "#cf1322" } }}
						/>
					</div>
				)}
			</div>

			{stats?.runs.avg_duration_ms != null && (
				<div style={{ marginBottom: 12 }}>
					<Text type="secondary">
						Avg run duration: {(stats.runs.avg_duration_ms / 1000).toFixed(1)}s
						{" | "}
						Prompt tokens: {formatTokenCount(stats.tokens.total_prompt)}
						{" | "}
						Completion tokens: {formatTokenCount(stats.tokens.total_completion)}
					</Text>
				</div>
			)}

			<div style={{ display: "flex", gap: 12, marginBottom: 16 }}>
				<Link to="/agents">
					<Button size="small" type="primary">
						+ New Agent
					</Button>
				</Link>
				<Link to="/knowledge">
					<Button size="small">+ Upload Docs</Button>
				</Link>
				<Link to="/monitoring">
					<Button size="small">View All Runs</Button>
				</Link>
			</div>

			<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
				<div className="bordered-section">
					<Typography.Title level={5} style={{ margin: "0 0 8px 0" }}>
						Active Agents
					</Typography.Title>
					<Table
						dataSource={agents}
						columns={agentColumns}
						rowKey="id"
						size="small"
						bordered
						pagination={false}
						locale={{
							emptyText: (
								<Empty
									description="No agents configured yet"
									image={Empty.PRESENTED_IMAGE_SIMPLE}
								/>
							),
						}}
					/>
				</div>
				<div className="bordered-section">
					<Typography.Title level={5} style={{ margin: "0 0 8px 0" }}>
						Recent Activity
					</Typography.Title>
					<Table
						dataSource={recentRuns}
						columns={runColumns}
						rowKey="id"
						size="small"
						bordered
						pagination={false}
						locale={{
							emptyText: (
								<Empty
									description="No runs yet"
									image={Empty.PRESENTED_IMAGE_SIMPLE}
								/>
							),
						}}
					/>
				</div>
			</div>

			{stats?.recent_errors && stats.recent_errors.length > 0 && (
				<div className="bordered-section" style={{ marginTop: 12 }}>
					<Typography.Title level={5} style={{ margin: "0 0 8px 0" }}>
						Recent Errors
					</Typography.Title>
					<Table
						dataSource={stats.recent_errors}
						columns={errorColumns}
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
