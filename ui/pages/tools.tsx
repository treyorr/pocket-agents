import {
	DeleteOutlined,
	PlusOutlined,
	SearchOutlined,
} from "@ant-design/icons";
import { Link } from "@tanstack/react-router";
import {
	App,
	Badge,
	Button,
	Checkbox,
	Form,
	Input,
	Modal,
	Popconfirm,
	Select,
	Space,
	Table,
	Tag,
	Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useState } from "react";
import type { CreateToolInput, ToolRow } from "../../engine/shared/types";
import { JsonEditor } from "../components/JsonEditor";
import { useCreateTool, useDeleteTool, useTools } from "../hooks/use-tools";

const { Text } = Typography;

export function ToolsPage() {
	const { message } = App.useApp();
	const { tools, loading } = useTools();
	const { create, loading: creating } = useCreateTool();
	const { remove } = useDeleteTool();
	const [modalOpen, setModalOpen] = useState(false);
	const [search, setSearch] = useState("");
	const [form] = Form.useForm();

	const filtered = tools.filter((t) =>
		t.name.toLowerCase().includes(search.toLowerCase()),
	);

	function openCreate() {
		form.resetFields();
		form.setFieldsValue({
			method: "POST",
			timeout_ms: 30000,
			requires_approval: false,
		});
		setModalOpen(true);
	}

	async function handleSubmit() {
		try {
			const values = await form.validateFields();
			const input: CreateToolInput = {
				name: values.name,
				description: values.description,
				parameters: JSON.parse(values.parameters_json || "{}"),
				type: "http",
				config: {
					url: values.url,
					method: values.method,
					headers: values.headers ? JSON.parse(values.headers) : undefined,
					timeout_ms: values.timeout_ms,
				},
				requires_approval: values.requires_approval,
			};
			await create(input);
			message.success("Tool created");
			setModalOpen(false);
		} catch (err) {
			if (err instanceof Error) {
				message.error(err.message);
			}
		}
	}

	async function handleDelete(id: string) {
		try {
			await remove(id);
			message.success("Tool deleted");
		} catch (err) {
			message.error(
				err instanceof Error ? err.message : "Failed to delete tool",
			);
		}
	}

	const columns: ColumnsType<ToolRow> = [
		{
			title: "Name",
			dataIndex: "name",
			sorter: (a, b) => a.name.localeCompare(b.name),
			render: (name: string, record) => (
				<Link to="/tools/$id" params={{ id: record.id }}>
					<Text strong>{name}</Text>
				</Link>
			),
		},
		{
			title: "Type",
			dataIndex: "type",
			width: 100,
			render: (type: string) => (
				<Tag color={type === "internal" ? "purple" : "blue"}>
					{type === "internal" ? "System" : "HTTP"}
				</Tag>
			),
		},
		{
			title: "Approval",
			dataIndex: "requires_approval",
			width: 90,
			render: (val: number) =>
				val ? (
					<Badge status="warning" text="HITL" />
				) : (
					<Text type="secondary">—</Text>
				),
		},
		{
			title: "Created",
			dataIndex: "created_at",
			width: 140,
			render: (ts: number) => new Date(ts).toLocaleDateString(),
		},
		{
			title: "Actions",
			width: 80,
			render: (_, record) =>
				record.type === "internal" ? (
					<Tag>None</Tag>
				) : (
					<Space size="small">
						<Popconfirm
							title="Delete Tool?"
							description="This action cannot be undone."
							onConfirm={() => handleDelete(record.id)}
							okText="Yes"
							cancelText="No"
							okButtonProps={{ danger: true }}
						>
							<Button size="small" danger icon={<DeleteOutlined />}>
								Delete
							</Button>
						</Popconfirm>
					</Space>
				),
		},
	];

	return (
		<div>
			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					marginBottom: 12,
				}}
			>
				<Input
					prefix={<SearchOutlined />}
					placeholder="Search tools…"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					style={{ width: 260 }}
				/>
				<Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
					New Tool
				</Button>
			</div>

			<Table
				dataSource={filtered}
				columns={columns}
				rowKey="id"
				size="small"
				bordered
				loading={loading}
				pagination={{ pageSize: 20, size: "small" }}
			/>

			<Modal
				title="New HTTP Tool"
				open={modalOpen}
				onCancel={() => setModalOpen(false)}
				onOk={handleSubmit}
				confirmLoading={creating}
				okText="Create"
				width={560}
			>
				<Form form={form} layout="vertical" size="small">
					<Form.Item name="name" label="Name" rules={[{ required: true }]}>
						<Input />
					</Form.Item>
					<Form.Item
						name="description"
						label="Description"
						rules={[{ required: true }]}
					>
						<Input.TextArea rows={2} />
					</Form.Item>
					<Form.Item
						name="url"
						label="Endpoint URL"
						rules={[{ required: true }]}
					>
						<Input placeholder="https://api.example.com/action" />
					</Form.Item>
					<Form.Item name="method" label="Method">
						<Select>
							{["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
								<Select.Option key={m} value={m}>
									{m}
								</Select.Option>
							))}
						</Select>
					</Form.Item>
					<Form.Item name="headers" label="Headers (JSON)">
						<JsonEditor style={{ height: 100 }} />
					</Form.Item>
					<Form.Item name="parameters_json" label="Parameters JSON Schema">
						<JsonEditor style={{ height: 200 }} />
					</Form.Item>
					<Form.Item name="timeout_ms" label="Timeout (ms)">
						<Input type="number" />
					</Form.Item>
					<Form.Item name="requires_approval" valuePropName="checked">
						<Checkbox>Require human approval (HITL)</Checkbox>
					</Form.Item>
				</Form>
			</Modal>
		</div>
	);
}
