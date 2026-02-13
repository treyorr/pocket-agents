import {
	DeleteOutlined,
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
	Table,
	Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useState } from "react";
import type {
	CollectionRow,
	CreateCollectionInput,
} from "../../engine/shared/types";
import {
	useCollections,
	useCreateCollection,
	useDeleteCollection,
} from "../hooks/use-collections";
import { useModels } from "../hooks/use-models";

const { Text } = Typography;

export function KnowledgePage() {
	const { message } = App.useApp();
	const { collections, loading } = useCollections();
	const { create, loading: creating } = useCreateCollection();
	const { remove } = useDeleteCollection();
	const { models } = useModels();
	const [modalOpen, setModalOpen] = useState(false);
	const [search, setSearch] = useState("");
	const [form] = Form.useForm();
	console.log(models);
	const embeddingModels = models.filter((m) => m.type === "embedding");

	const filtered = collections.filter((c) =>
		c.name.toLowerCase().includes(search.toLowerCase()),
	);

	async function handleSubmit() {
		try {
			const values = await form.validateFields();
			const input: CreateCollectionInput = {
				name: values.name,
				description: values.description,
				embedding_model_id: values.embedding_model_id,
			};
			await create(input);
			message.success("Collection created");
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
			message.success("Collection deleted");
		} catch (err) {
			message.error(
				err instanceof Error ? err.message : "Failed to delete collection",
			);
		}
	}

	const columns: ColumnsType<CollectionRow> = [
		{
			title: "Name",
			dataIndex: "name",
			sorter: (a, b) => a.name.localeCompare(b.name),
			render: (name: string, record) => (
				<Link to="/knowledge/$id" params={{ id: record.id }}>
					<Text strong>{name}</Text>
				</Link>
			),
		},
		{
			title: "Items",
			dataIndex: "item_count",
			width: 80,
			sorter: (a, b) => a.item_count - b.item_count,
		},
		{
			title: "Dimensions",
			dataIndex: "embedding_dimensions",
			width: 100,
			render: (d: number) => <Text className="mono">{d}</Text>,
		},
		{
			title: "Model",
			dataIndex: "embedding_model_id",
			render: (id: string) => {
				const model = models.find((m) => m.id === id);
				return <Text className="mono">{model?.name ?? id.slice(0, 12)}</Text>;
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
			width: 80,
			render: (_, record) => (
				<Popconfirm
					title="Delete Collection?"
					description="All documents and embeddings will be deleted."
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
					placeholder="Search collections…"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					style={{ width: 260 }}
				/>
				<Button
					type="primary"
					icon={<PlusOutlined />}
					onClick={() => {
						form.resetFields();
						setModalOpen(true);
					}}
				>
					New Collection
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
				title="New Collection"
				open={modalOpen}
				onCancel={() => setModalOpen(false)}
				onOk={handleSubmit}
				confirmLoading={creating}
				okText="Create"
				width={480}
			>
				<Form form={form} layout="vertical" size="small">
					<Form.Item name="name" label="Name" rules={[{ required: true }]}>
						<Input />
					</Form.Item>
					<Form.Item name="description" label="Description">
						<Input.TextArea rows={2} />
					</Form.Item>
					<Form.Item
						name="embedding_model_id"
						label="Embedding Model"
						rules={[{ required: true }]}
					>
						<Select placeholder="Select embedding model">
							{embeddingModels.map((m) => (
								<Select.Option key={m.id} value={m.id}>
									{m.name} ({m.provider})
								</Select.Option>
							))}
						</Select>
					</Form.Item>
				</Form>
			</Modal>
		</div>
	);
}
