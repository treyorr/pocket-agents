import {
	DeleteOutlined,
	EditOutlined,
	PlusOutlined,
	SearchOutlined,
} from "@ant-design/icons";
import { Link } from "@tanstack/react-router";
import {
	App,
	Button,
	Form,
	Input,
	Modal,
	Popconfirm,
	Select,
	Slider,
	Space,
	Table,
	Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useState } from "react";
import type { AgentConfig, CreateAgentInput } from "../../engine/shared/types";
import {
	useAgents,
	useCreateAgent,
	useDeleteAgent,
	useUpdateAgent,
} from "../hooks/use-agents";
import { useCollections } from "../hooks/use-collections";
import { useModels } from "../hooks/use-models";

const { Text } = Typography;

export function AgentsPage() {
	const { message } = App.useApp();
	const { agents, loading } = useAgents();
	const { models } = useModels();
	const { collections } = useCollections();
	const { create, loading: creating } = useCreateAgent();
	const { update, loading: updating } = useUpdateAgent();
	const { remove } = useDeleteAgent();
	const [modalOpen, setModalOpen] = useState(false);
	const [editId, setEditId] = useState<string | null>(null);
	const [search, setSearch] = useState("");
	const [form] = Form.useForm();

	const chatModels = models.filter((m) => m.type === "chat");

	const filtered = agents.filter((a) =>
		a.name.toLowerCase().includes(search.toLowerCase()),
	);

	function openCreate() {
		setEditId(null);
		form.resetFields();
		form.setFieldsValue({
			temperature: 0.7,
			max_tokens: 4096,
			top_p: 1,
			top_k: 40,
		});
		setModalOpen(true);
	}

	function openEdit(id: string) {
		const agent = agents.find((a) => a.id === id);
		if (!agent) return;
		const config: AgentConfig = agent.config_json
			? JSON.parse(agent.config_json)
			: {};
		setEditId(id);
		form.setFieldsValue({
			name: agent.name,
			chat_model_id: agent.chat_model_id,
			knowledge_collection_id: agent.knowledge_collection_id || undefined,
			temperature: config.temperature ?? 0.7,
			max_tokens: config.max_tokens ?? 4096,
			top_p: config.top_p ?? 1,
			top_k: config.top_k ?? 40,
			system_prompt: config.system_prompt ?? "",
		});
		setModalOpen(true);
	}

	async function handleSubmit() {
		try {
			const values = await form.validateFields();
			const config: AgentConfig = {
				temperature: values.temperature,
				max_tokens: values.max_tokens,
				top_p: values.top_p,
				top_k: values.top_k,
				system_prompt: values.system_prompt,
			};
			if (editId) {
				await update(editId, {
					name: values.name,
					chat_model_id: values.chat_model_id,
					knowledge_collection_id: values.knowledge_collection_id || null,
					config,
				});
				message.success("Agent updated");
			} else {
				const input: CreateAgentInput = {
					name: values.name,
					chat_model_id: values.chat_model_id,
					knowledge_collection_id: values.knowledge_collection_id,
					config,
				};
				await create(input);
				message.success("Agent created");
			}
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
			message.success("Agent deleted");
		} catch (err) {
			message.error(
				err instanceof Error ? err.message : "Failed to delete agent",
			);
		}
	}

	const columns: ColumnsType<(typeof agents)[number]> = [
		{
			title: "Name",
			dataIndex: "name",
			sorter: (a, b) => a.name.localeCompare(b.name),
			render: (name: string, record) => (
				<Link to="/agents/$id" params={{ id: record.id }}>
					<Text strong>{name}</Text>
				</Link>
			),
		},
		{
			title: "Model",
			dataIndex: "chat_model_id",
			render: (id: string) => {
				const model = models.find((m) => m.id === id);
				return <Text className="mono">{model?.name ?? id.slice(0, 12)}</Text>;
			},
		},
		{
			title: "Collection",
			dataIndex: "knowledge_collection_id",
			render: (id: string | null) => {
				if (!id) return <Text type="secondary">—</Text>;
				const col = collections.find((c) => c.id === id);
				return <Text>{col?.name ?? id.slice(0, 12)}</Text>;
			},
		},
		{
			title: "Created",
			dataIndex: "created_at",
			width: 140,
			render: (ts: number) => new Date(ts).toLocaleDateString(),
		},
		{
			title: "Actions",
			width: 120,
			render: (_, record) => (
				<Space size="small">
					<Button
						size="small"
						icon={<EditOutlined />}
						onClick={() => openEdit(record.id)}
					>
						Edit
					</Button>
					<Popconfirm
						title="Delete Agent?"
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
					placeholder="Search agents…"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					style={{ width: 260 }}
				/>
				<Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
					New Agent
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
				title={editId ? "Edit Agent" : "New Agent"}
				open={modalOpen}
				onCancel={() => setModalOpen(false)}
				onOk={handleSubmit}
				confirmLoading={creating || updating}
				okText={editId ? "Save" : "Create"}
				width={520}
			>
				<Form form={form} layout="vertical" size="small">
					<Form.Item name="name" label="Name" rules={[{ required: true }]}>
						<Input />
					</Form.Item>
					<Form.Item
						name="chat_model_id"
						label="Model"
						rules={[{ required: true }]}
					>
						<Select placeholder="Select model">
							{chatModels.map((m) => (
								<Select.Option key={m.id} value={m.id}>
									{m.name} ({m.provider})
								</Select.Option>
							))}
						</Select>
					</Form.Item>
					<Form.Item name="system_prompt" label="System Prompt">
						<Input.TextArea rows={4} />
					</Form.Item>
					<Form.Item
						name="knowledge_collection_id"
						label="Knowledge Collection"
					>
						<Select placeholder="None" allowClear>
							{collections.map((c) => (
								<Select.Option key={c.id} value={c.id}>
									{c.name} ({c.item_count} items)
								</Select.Option>
							))}
						</Select>
					</Form.Item>

					<Form.Item
						noStyle
						shouldUpdate={(prev, curr) =>
							prev.chat_model_id !== curr.chat_model_id
						}
					>
						{({ getFieldValue }) => {
							const modelId = getFieldValue("chat_model_id");
							const model = models.find((m) => m.id === modelId);
							const provider = model?.provider;
							const supportsTopK =
								provider === "anthropic" ||
								provider === "google" ||
								provider === "ollama" ||
								provider === "openrouter" ||
								provider === "grok";

							return (
								<>
									<Form.Item name="temperature" label="Temperature">
										<Slider min={0} max={2} step={0.1} />
									</Form.Item>

									{supportsTopK && (
										<Form.Item name="top_k" label="Top K">
											<Slider min={0} max={100} step={1} />
										</Form.Item>
									)}

									<Form.Item name="top_p" label="Top P">
										<Slider min={0} max={1} step={0.01} />
									</Form.Item>

									<Form.Item name="max_tokens" label="Max Tokens">
										<Input type="number" />
									</Form.Item>
								</>
							);
						}}
					</Form.Item>
				</Form>
			</Modal>
		</div>
	);
}
