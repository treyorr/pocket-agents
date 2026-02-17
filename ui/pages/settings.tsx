import {
	DeleteOutlined,
	DownloadOutlined,
	InfoCircleOutlined,
	KeyOutlined,
	LockOutlined,
	PlusOutlined,
	RobotOutlined,
} from "@ant-design/icons";
import {
	App,
	Button,
	Descriptions,
	Form,
	Input,
	Modal,
	Popconfirm,
	Select,
	Skeleton,
	Space,
	Table,
	Tag,
	Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useState } from "react";
import type {
	ApiKeyPublic,
	CreateApiKeyInput,
	CreateModelInput,
	CreateProviderKeyInput,
	ModelRow,
	ProviderKeyRow,
} from "../../engine/shared/types";
import {
	useApiKeys,
	useCreateApiKey,
	useDeleteApiKey,
} from "../hooks/use-api-keys";
import { useInfo } from "../hooks/use-info";
import { useCreateModel, useDeleteModel, useModels } from "../hooks/use-models";
import {
	useCreateProviderKey,
	useDeleteProviderKey,
	useProviderKeys,
} from "../hooks/use-provider-keys";

const { Text, Title } = Typography;

// ── Provider Keys Section ───────────────────────────────────
function ProviderKeysSection() {
	const { message } = App.useApp();
	const { providerKeys, loading } = useProviderKeys();
	const { create, loading: creating } = useCreateProviderKey();
	const { remove } = useDeleteProviderKey();
	const [modalOpen, setModalOpen] = useState(false);
	const [form] = Form.useForm();

	async function handleSubmit() {
		try {
			const values = await form.validateFields();
			const input: CreateProviderKeyInput = {
				name: values.name,
				value: values.value,
				description: values.description,
			};
			await create(input);
			message.success("Provider key created");
			setModalOpen(false);
			form.resetFields();
		} catch (err) {
			if (err instanceof Error) {
				message.error(err.message);
			}
		}
	}

	async function handleDelete(id: string) {
		try {
			await remove(id);
			message.success("Provider key deleted");
		} catch (err) {
			message.error(
				err instanceof Error ? err.message : "Failed to delete key",
			);
		}
	}

	const columns: ColumnsType<ProviderKeyRow> = [
		{
			title: "Name",
			dataIndex: "name",
			render: (name: string) => <Text strong>{name}</Text>,
		},
		{
			title: "Description",
			dataIndex: "description",
			render: (d: string | null) => d || <Text type="secondary">—</Text>,
		},
		{
			title: "Created",
			dataIndex: "created_at",
			width: 140,
			render: (ts: number) => new Date(ts).toLocaleDateString(),
		},
		{
			title: "Actions",
			width: 60,
			render: (_, record) => (
				<Popconfirm
					title="Delete Provider Key?"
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
			),
		},
	];

	return (
		<div className="bordered-section" style={{ marginBottom: 16 }}>
			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "center",
					marginBottom: 8,
				}}
			>
				<Title level={5} style={{ margin: 0 }}>
					<LockOutlined /> Provider API Keys
				</Title>
				<Button
					size="small"
					icon={<PlusOutlined />}
					onClick={() => {
						form.resetFields();
						setModalOpen(true);
					}}
				>
					Add Provider Key
				</Button>
			</div>
			<Table
				dataSource={providerKeys}
				columns={columns}
				rowKey="id"
				size="small"
				bordered
				loading={loading}
				pagination={false}
			/>
			<Modal
				title="Add Provider API Key"
				open={modalOpen}
				onCancel={() => setModalOpen(false)}
				onOk={handleSubmit}
				confirmLoading={creating}
				okText="Create"
				width={420}
			>
				<Form form={form} layout="vertical" size="small">
					<Form.Item
						name="name"
						label="Name"
						rules={[{ required: true }]}
						tooltip="e.g. My OpenAI Key"
					>
						<Input />
					</Form.Item>
					<Form.Item
						name="value"
						label="API Key Value"
						rules={[{ required: true }]}
					>
						<Input.Password placeholder="sk-..." />
					</Form.Item>
					<Form.Item name="description" label="Description">
						<Input />
					</Form.Item>
				</Form>
			</Modal>
		</div>
	);
}

// ── API Keys Section ───────────────────────────────────────
function ApiKeysSection() {
	const { message } = App.useApp();
	const { keys, loading } = useApiKeys();
	const { create, loading: creating } = useCreateApiKey();
	const { remove } = useDeleteApiKey();
	const [modalOpen, setModalOpen] = useState(false);
	const [createdKey, setCreatedKey] = useState<string | null>(null);
	const [form] = Form.useForm();

	const adminKeys = keys.filter((k) => k.scope === "admin");
	const clientKeys = keys.filter((k) => k.scope === "client");

	async function handleSubmit() {
		try {
			const values = await form.validateFields();
			const input: CreateApiKeyInput = {
				name: values.name,
				scope: values.scope,
			};
			const result = await create(input);
			if (result) {
				setCreatedKey(result.raw_key);
				message.success("API key created — copy it now!");
			}
			setModalOpen(false);
			form.resetFields();
		} catch (err) {
			if (err instanceof Error) {
				message.error(err.message);
			}
		}
	}

	async function handleRevoke(id: string) {
		try {
			await remove(id);
			message.success("Key revoked");
		} catch (err) {
			message.error(
				err instanceof Error ? err.message : "Failed to revoke key",
			);
		}
	}

	const keyColumns: ColumnsType<ApiKeyPublic> = [
		{
			title: "Prefix",
			dataIndex: "key_prefix",
			width: 120,
			render: (prefix: string) => <Text className="mono">{prefix}…</Text>,
		},
		{ title: "Name", dataIndex: "name" },
		{
			title: "Scope",
			dataIndex: "scope",
			width: 80,
			render: (scope: string) => (
				<Tag color={scope === "admin" ? "red" : "blue"}>{scope}</Tag>
			),
		},
		{
			title: "Last Used",
			dataIndex: "last_used_at",
			width: 140,
			render: (ts: number | null) =>
				ts ? (
					new Date(ts).toLocaleDateString()
				) : (
					<Text type="secondary">Never</Text>
				),
		},
		{
			title: "Actions",
			width: 60,
			render: (_, record) => (
				<Popconfirm
					title="Revoke API Key?"
					description="This key will no longer be valid."
					onConfirm={() => handleRevoke(record.id)}
					okText="Yes"
					cancelText="No"
					okButtonProps={{ danger: true }}
				>
					<Button size="small" danger icon={<DeleteOutlined />}>
						Revoke
					</Button>
				</Popconfirm>
			),
		},
	];

	return (
		<div className="bordered-section" style={{ marginBottom: 16 }}>
			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "center",
					marginBottom: 8,
				}}
			>
				<Title level={5} style={{ margin: 0 }}>
					<KeyOutlined /> PocketAgents API Keys
				</Title>
				<Button
					size="small"
					icon={<PlusOutlined />}
					onClick={() => {
						form.resetFields();
						setModalOpen(true);
					}}
				>
					Create Key
				</Button>
			</div>

			{createdKey && (
				<div
					style={{
						background: "#1a2e1a",
						border: "1px solid #52c41a",
						borderRadius: 4,
						padding: 8,
						marginBottom: 8,
					}}
				>
					<Text type="success">New key (copy now — shown only once):</Text>
					<div style={{ display: "flex", gap: 8, marginTop: 4 }}>
						<Text className="mono" copyable>
							{createdKey}
						</Text>
					</div>
				</div>
			)}

			<Title level={5} style={{ margin: "12px 0 4px 0", fontSize: 13 }}>
				Admin Keys
			</Title>
			<Table
				dataSource={adminKeys}
				columns={keyColumns}
				rowKey="id"
				size="small"
				bordered
				loading={loading}
				pagination={false}
				style={{ marginBottom: 12 }}
			/>

			<Title level={5} style={{ margin: "12px 0 4px 0", fontSize: 13 }}>
				Client Keys
			</Title>
			<Table
				dataSource={clientKeys}
				columns={keyColumns}
				rowKey="id"
				size="small"
				bordered
				loading={loading}
				pagination={false}
			/>

			<Modal
				title="Create API Key"
				open={modalOpen}
				onCancel={() => setModalOpen(false)}
				onOk={handleSubmit}
				confirmLoading={creating}
				okText="Create"
				width={400}
			>
				<Form form={form} layout="vertical" size="small">
					<Form.Item name="name" label="Name" rules={[{ required: true }]}>
						<Input />
					</Form.Item>
					<Form.Item name="scope" label="Scope" rules={[{ required: true }]}>
						<Select>
							<Select.Option value="admin">Admin</Select.Option>
							<Select.Option value="client">Client</Select.Option>
						</Select>
					</Form.Item>
				</Form>
			</Modal>
		</div>
	);
}

// ── Chat Models Section ────────────────────────────────────
function ChatModelsSection() {
	const { message } = App.useApp();
	const { models, loading } = useModels();
	const { create, loading: creating } = useCreateModel();
	const { remove } = useDeleteModel();
	const { providerKeys } = useProviderKeys();
	const [modalOpen, setModalOpen] = useState(false);
	const [form] = Form.useForm();

	// Filter for chat models
	const chatModels = models.filter((m) => m.type === "chat");

	async function handleSubmit() {
		try {
			const values = await form.validateFields();
			const input: CreateModelInput = {
				name: values.name,
				provider: values.provider,
				type: "chat",
				provider_key_id: values.provider_key_id || undefined,
				config: {
					...(values.base_url ? { base_url: values.base_url } : {}),
					...(values.httpReferer ? { httpReferer: values.httpReferer } : {}),
					...(values.xTitle ? { xTitle: values.xTitle } : {}),
				},
			};
			await create(input);
			message.success("Chat model added");
			setModalOpen(false);
			form.resetFields();
		} catch (err) {
			if (err instanceof Error) {
				message.error(err.message);
			}
		}
	}

	async function handleDelete(id: string) {
		try {
			await remove(id);
			message.success("Model deleted");
		} catch (err) {
			message.error(
				err instanceof Error ? err.message : "Failed to delete model",
			);
		}
	}

	const columns: ColumnsType<ModelRow> = [
		{
			title: "Name",
			dataIndex: "name",
			render: (name: string) => <Text strong>{name}</Text>,
		},
		{
			title: "Provider",
			dataIndex: "provider",
			width: 100,
			render: (p: string) => <Tag>{p}</Tag>,
		},
		{
			title: "Provider Key",
			dataIndex: "provider_key_id",
			width: 120,
			render: (id: string | null) => {
				if (!id) return <Text type="secondary">—</Text>;
				const s = providerKeys.find((s) => s.id === id);
				return <Text>{s?.name ?? "linked"}</Text>;
			},
		},
		{
			title: "Actions",
			width: 60,
			render: (_, record) => (
				<Popconfirm
					title="Delete Model?"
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
			),
		},
	];

	return (
		<div className="bordered-section" style={{ marginBottom: 16 }}>
			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "center",
					marginBottom: 8,
				}}
			>
				<Title level={5} style={{ margin: 0 }}>
					<RobotOutlined /> Chat Models
				</Title>
				<Button
					size="small"
					icon={<PlusOutlined />}
					onClick={() => {
						form.resetFields();
						setModalOpen(true);
					}}
				>
					Add Chat Model
				</Button>
			</div>
			<Table
				dataSource={chatModels}
				columns={columns}
				rowKey="id"
				size="small"
				bordered
				loading={loading}
				pagination={false}
			/>
			<Modal
				title="Add Chat Model"
				open={modalOpen}
				onCancel={() => setModalOpen(false)}
				onOk={handleSubmit}
				confirmLoading={creating}
				okText="Create"
				width={480}
			>
				<Form form={form} layout="vertical" size="small">
					<Form.Item name="name" label="Model ID" rules={[{ required: true }]}>
						<Input placeholder="gpt-4o" />
					</Form.Item>
					<Form.Item
						name="provider"
						label="Provider"
						rules={[{ required: true }]}
					>
						<Select placeholder="Select provider">
							{[
								"openai",
								"anthropic",
								"google",
								"ollama",
								"openrouter",
								"grok",
							].map((p) => (
								<Select.Option key={p} value={p}>
									{p}
								</Select.Option>
							))}
						</Select>
					</Form.Item>
					<Form.Item name="provider_key_id" label="Provider API Key">
						<Select placeholder="None" allowClear>
							{providerKeys.map((s) => (
								<Select.Option key={s.id} value={s.id}>
									{s.name}
								</Select.Option>
							))}
						</Select>
					</Form.Item>
					<Form.Item name="base_url" label="Base URL (optional)">
						<Input placeholder="https://api.openai.com/v1" />
					</Form.Item>
					<Form.Item
						noStyle
						shouldUpdate={(prev, curr) => prev.provider !== curr.provider}
					>
						{({ getFieldValue }) => {
							const provider = getFieldValue("provider");
							return provider === "openrouter" ? (
								<>
									<Form.Item
										name="httpReferer"
										label="Site URL (OpenRouter)"
										tooltip="For rankings"
									>
										<Input placeholder="https://your-site.com" />
									</Form.Item>
									<Form.Item
										name="xTitle"
										label="Site Name (OpenRouter)"
										tooltip="For rankings"
									>
										<Input placeholder="My App" />
									</Form.Item>
								</>
							) : null;
						}}
					</Form.Item>
				</Form>
			</Modal>
		</div>
	);
}

// ── Embedding Models Section ───────────────────────────────
function EmbeddingModelsSection() {
	const { message } = App.useApp();
	const { models, loading } = useModels();
	const { create, loading: creating } = useCreateModel();
	const { remove } = useDeleteModel();
	const { providerKeys } = useProviderKeys();
	const [modalOpen, setModalOpen] = useState(false);
	const [form] = Form.useForm();

	// Filter for embedding models
	const embeddingModels = models.filter((m) => m.type === "embedding");

	async function handleSubmit() {
		try {
			const values = await form.validateFields();
			const input: CreateModelInput = {
				name: values.name,
				provider: values.provider,
				type: "embedding",
				provider_key_id: values.provider_key_id || undefined,
				config: {
					...(values.base_url ? { base_url: values.base_url } : {}),
					...(values.dimensions ? { dimensions: values.dimensions } : {}),
				},
			};
			await create(input);
			message.success("Embedding model added");
			setModalOpen(false);
			form.resetFields();
		} catch (err) {
			if (err instanceof Error) {
				message.error(err.message);
			}
		}
	}

	async function handleDelete(id: string) {
		try {
			await remove(id);
			message.success("Model deleted");
		} catch (err) {
			message.error(
				err instanceof Error ? err.message : "Failed to delete model",
			);
		}
	}

	const columns: ColumnsType<ModelRow> = [
		{
			title: "Name",
			dataIndex: "name",
			render: (name: string) => <Text strong>{name}</Text>,
		},
		{
			title: "Provider",
			dataIndex: "provider",
			width: 100,
			render: (p: string) => <Tag>{p}</Tag>,
		},
		{
			title: "Dimensions",
			dataIndex: "config_json",
			width: 120,
			render: (json: string) => {
				try {
					const config = JSON.parse(json);
					return config.dimensions ? (
						<Text>{config.dimensions}</Text>
					) : (
						<Text type="secondary">Auto</Text>
					);
				} catch {
					return <Text type="secondary">—</Text>;
				}
			},
		},
		{
			title: "Provider Key",
			dataIndex: "provider_key_id",
			width: 120,
			render: (id: string | null) => {
				if (!id) return <Text type="secondary">—</Text>;
				const s = providerKeys.find((s) => s.id === id);
				return <Text>{s?.name ?? "linked"}</Text>;
			},
		},
		{
			title: "Actions",
			width: 60,
			render: (_, record) => (
				<Popconfirm
					title="Delete Model?"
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
			),
		},
	];

	return (
		<div className="bordered-section" style={{ marginBottom: 16 }}>
			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "center",
					marginBottom: 8,
				}}
			>
				<Title level={5} style={{ margin: 0 }}>
					<InfoCircleOutlined /> Embedding Models
				</Title>
				<Button
					size="small"
					icon={<PlusOutlined />}
					onClick={() => {
						form.resetFields();
						setModalOpen(true);
					}}
				>
					Add Embedding Model
				</Button>
			</div>
			<Table
				dataSource={embeddingModels}
				columns={columns}
				rowKey="id"
				size="small"
				bordered
				loading={loading}
				pagination={false}
			/>
			<Modal
				title="Add Embedding Model"
				open={modalOpen}
				onCancel={() => setModalOpen(false)}
				onOk={handleSubmit}
				confirmLoading={creating}
				okText="Create"
				width={480}
			>
				<Form form={form} layout="vertical" size="small">
					<Form.Item name="name" label="Model ID" rules={[{ required: true }]}>
						<Input placeholder="text-embedding-3-small" />
					</Form.Item>
					<Form.Item
						name="provider"
						label="Provider"
						rules={[{ required: true }]}
					>
						<Select placeholder="Select provider">
							{["openai", "google", "ollama", "groq", "together"].map((p) => (
								<Select.Option key={p} value={p}>
									{p}
								</Select.Option>
							))}
						</Select>
					</Form.Item>
					<Form.Item name="dimensions" label="Dimensions (Optional)">
						<Input
							type="number"
							placeholder="e.g. 768 or 1536"
							step={1}
							min={1}
						/>
					</Form.Item>
					<Form.Item name="provider_key_id" label="Provider API Key">
						<Select placeholder="None" allowClear>
							{providerKeys.map((s) => (
								<Select.Option key={s.id} value={s.id}>
									{s.name}
								</Select.Option>
							))}
						</Select>
					</Form.Item>
					<Form.Item name="base_url" label="Base URL (optional)">
						<Input placeholder="https://api.openai.com/v1" />
					</Form.Item>
				</Form>
			</Modal>
		</div>
	);
}

// ── System Info Section ────────────────────────────────────
function SystemInfoSection() {
	const { info, loading, error } = useInfo();

	if (loading) {
		return (
			<div className="bordered-section" style={{ marginBottom: 16 }}>
				<Title level={5} style={{ margin: "0 0 8px 0" }}>
					<InfoCircleOutlined /> System Info
				</Title>
				<Skeleton active paragraph={{ rows: 2 }} />
			</div>
		);
	}

	return (
		<div className="bordered-section" style={{ marginBottom: 16 }}>
			<Title level={5} style={{ margin: "0 0 8px 0" }}>
				<InfoCircleOutlined /> System Info
			</Title>
			<Descriptions column={2} size="small" bordered>
				<Descriptions.Item label="Service">
					{info?.service ?? "pocket-agents"}
				</Descriptions.Item>
				<Descriptions.Item label="Status">
					{info?.status ?? "unknown"}
				</Descriptions.Item>
				<Descriptions.Item label="Version">
					{info?.version ?? "unknown"}
				</Descriptions.Item>
				<Descriptions.Item label="Runtime">
					{info?.runtime ?? "unknown"}
				</Descriptions.Item>
				<Descriptions.Item label="Database">
					{info?.database ?? "unknown"}
				</Descriptions.Item>
				<Descriptions.Item label="Port">
					{info?.port ?? "unknown"}
				</Descriptions.Item>
			</Descriptions>
			{error ? (
				<div style={{ marginTop: 8 }}>
					<Text type="danger">{error}</Text>
				</div>
			) : null}
			<div style={{ marginTop: 8 }}>
				<Space>
					<Button
						size="small"
						icon={<DownloadOutlined />}
						onClick={() => window.open("/api/admin/backup")}
					>
						Download Backup
					</Button>
				</Space>
			</div>
		</div>
	);
}

// ── Main Settings Page ─────────────────────────────────────
export function SettingsPage() {
	return (
		<div>
			<ProviderKeysSection />
			<ChatModelsSection />
			<EmbeddingModelsSection />
			<ApiKeysSection />
			<SystemInfoSection />
		</div>
	);
}
