import {
	ClockCircleOutlined,
	DashboardOutlined,
	RobotOutlined,
	ThunderboltOutlined,
} from "@ant-design/icons";
import { Link } from "@tanstack/react-router";
import { Badge, Button, Statistic, Table, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useAgents } from "../hooks/use-agents";
import { useRuns } from "../hooks/use-runs";

const { Text } = Typography;

export function DashboardPage() {
	const { agents } = useAgents();
	const { runs } = useRuns();

	const recentRuns = [...runs]
		.sort((a, b) => b.created_at - a.created_at)
		.slice(0, 10);
	const runsToday = runs.filter((r) => r.created_at > Date.now() - 86400000);
	const completedRuns = runs.filter((r) => r.status === "completed");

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
					{id.slice(0, 12)}…
				</Text>
			),
		},
		{
			title: "Agent",
			dataIndex: "agent_id",
			render: (id: string) => <Text className="mono">{id.slice(0, 12)}…</Text>,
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
			title: "Time",
			dataIndex: "created_at",
			width: 160,
			render: (ts: number) => new Date(ts).toLocaleTimeString(),
		},
	];

	return (
		<div>
			<div className="stat-row">
				<div>
					<Statistic
						title="Agents"
						value={agents.length}
						prefix={<RobotOutlined />}
					/>
				</div>
				<div>
					<Statistic
						title="Runs Today"
						value={runsToday.length}
						prefix={<ThunderboltOutlined />}
					/>
				</div>
				<div>
					<Statistic
						title="Completed"
						value={completedRuns.length}
						prefix={<DashboardOutlined />}
					/>
				</div>
				<div>
					<Statistic
						title="Total Runs"
						value={runs.length}
						prefix={<ClockCircleOutlined />}
					/>
				</div>
			</div>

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
					/>
				</div>
			</div>
		</div>
	);
}
