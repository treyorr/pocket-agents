import {
	DeleteOutlined,
	InfoCircleOutlined,
	SearchOutlined,
	UploadOutlined,
} from "@ant-design/icons";
import { useParams } from "@tanstack/react-router";
import {
	App,
	Badge,
	Button,
	Descriptions,
	Input,
	Popconfirm,
	Space,
	Table,
	Tag,
	Tooltip,
	Typography,
	Upload,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useEffect, useState } from "react";
import type { FileRow } from "../../engine/shared/types";
import {
	useCollection,
	useCollectionDocuments,
	useDeleteDocument,
	useSearchCollection,
	useUploadDocument,
} from "../hooks/use-collections";
import { useModels } from "../hooks/use-models";

const { Text, Title } = Typography;

export function KnowledgeDetailPage() {
	const { message } = App.useApp();
	const { id } = useParams({ strict: false }) as { id: string };
	const { collection, loading } = useCollection(id);
	const { documents, refetch: refetchDocs } = useCollectionDocuments(id);
	const { search, results, loading: searching } = useSearchCollection();
	const { remove: removeDoc } = useDeleteDocument();
	const { models } = useModels();
	const [searchQuery, setSearchQuery] = useState("");

	const { upload, loading: uploading } = useUploadDocument();

	// Poll for updates if any document is processing
	// biome-ignore lint/correctness/useExhaustiveDependencies: refetchDocs is stable
	useEffect(() => {
		const interval = setInterval(() => {
			const hasProcessing = documents.some(
				(d) => d.ingestion_status === "processing",
			);
			if (hasProcessing) {
				refetchDocs();
			}
		}, 3000);
		return () => clearInterval(interval);
	}, [documents, refetchDocs]);

	async function handleDeleteDoc(fileId: string) {
		try {
			await removeDoc(fileId);
			refetchDocs();
			message.success("Document deleted");
		} catch (err) {
			message.error(
				err instanceof Error ? err.message : "Failed to delete document",
			);
		}
	}

	async function handleSearch() {
		if (!searchQuery.trim()) return;
		await search(id, searchQuery, 5);
	}

	if (loading || !collection) {
		return <div style={{ padding: 40, textAlign: "center" }}>Loading…</div>;
	}

	const embeddingModel = models.find(
		(m) => m.id === collection.embedding_model_id,
	);

	const docColumns: ColumnsType<FileRow> = [
		{
			title: "Filename",
			dataIndex: "filename",
			render: (name: string) => <Text>{name}</Text>,
		},
		{
			title: "Chunks",
			dataIndex: "chunk_count",
			width: 70,
		},
		{
			title: "Status",
			dataIndex: "ingestion_status",
			width: 110,
			render: (status: string) => {
				const color =
					status === "completed"
						? "success"
						: status === "failed"
							? "error"
							: status === "processing"
								? "processing"
								: "default";
				return <Badge status={color} text={status} />;
			},
		},
		{
			title: "Actions",
			width: 40,
			render: (_, record) => (
				<Popconfirm
					title="Delete Document?"
					description="This action cannot be undone."
					onConfirm={() => handleDeleteDoc(record.id)}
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
		<div className="detail-columns">
			{/* Column 1: Details */}
			<div>
				<Title level={5} style={{ margin: "0 0 12px 0" }}>
					{collection.name}
				</Title>
				<Descriptions column={1} size="small" bordered>
					<Descriptions.Item label="ID">
						<Text className="mono" copyable>
							{collection.id}
						</Text>
					</Descriptions.Item>
					<Descriptions.Item label="Items">
						{collection.item_count}
					</Descriptions.Item>
					<Descriptions.Item label="Dimensions">
						<Text className="mono">{collection.embedding_dimensions}</Text>
					</Descriptions.Item>
					<Descriptions.Item label="Embedding Model">
						<Text className="mono">
							{embeddingModel?.name ?? collection.embedding_model_id}
						</Text>
					</Descriptions.Item>
					<Descriptions.Item label="Created">
						{new Date(collection.created_at).toLocaleString()}
					</Descriptions.Item>
				</Descriptions>
				{collection.description && (
					<div style={{ marginTop: 16 }}>
						<Title level={5} style={{ margin: "0 0 8px 0" }}>
							Description
						</Title>
						<Text>{collection.description}</Text>
					</div>
				)}
			</div>

			{/* Column 2: Documents */}
			<div>
				<div
					style={{
						display: "flex",
						justifyContent: "space-between",
						alignItems: "center",
						marginBottom: 12,
					}}
				>
					<Title level={5} style={{ margin: 0 }}>
						Documents ({documents.length})
					</Title>
					<div>
						<Space>
							<Tooltip
								title={
									<div style={{ fontSize: 12 }}>
										Supported formats: PDF, Word (DOCX), Excel (XLSX),
										PowerPoint (PPTX), Text (TXT, MD), CSV, JSON, HTML, Images
										(PNG, JPG).
									</div>
								}
							>
								<InfoCircleOutlined style={{ color: "#d7d7d7ff" }} />
							</Tooltip>
							<Upload
								accept=".pdf,.docx,.txt,.md,.xlsx,.csv,.json,.html,.png,.jpg,.jpeg,.pptx"
								customRequest={async ({ file, onSuccess, onError }) => {
									try {
										await upload(id, file as File);
										refetchDocs();
										message.success("File uploaded");
										onSuccess?.("ok");
									} catch (err) {
										const msg =
											err instanceof Error
												? err.message
												: "Failed to upload file";
										message.error(msg);
										onError?.(err as Error);
									}
								}}
								showUploadList={false}
							>
								<Button
									size="small"
									icon={<UploadOutlined />}
									loading={uploading}
								>
									Upload
								</Button>
							</Upload>
						</Space>
					</div>
				</div>
				<Table
					dataSource={documents}
					columns={docColumns}
					rowKey="id"
					size="small"
					bordered
					pagination={false}
				/>
			</div>

			{/* Column 3: RAG Search Tester */}
			<div style={{ display: "flex", flexDirection: "column" }}>
				<Title level={5} style={{ margin: "0 0 12px 0" }}>
					Search Tester
				</Title>
				<Space.Compact style={{ marginBottom: 12 }}>
					<Input
						prefix={<SearchOutlined />}
						placeholder="Search query…"
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.target.value)}
						onPressEnter={handleSearch}
					/>
					<Button type="primary" onClick={handleSearch} loading={searching}>
						Search
					</Button>
				</Space.Compact>

				<div style={{ flex: 1, overflowY: "auto" }}>
					{results.length === 0 && !searching && (
						<Text type="secondary">Enter a query to test RAG search</Text>
					)}
					{results.map((r, i) => (
						<div
							// biome-ignore lint/suspicious/noArrayIndexKey: order is stable for search results
							key={i}
							style={{
								border: "1px solid #303030",
								borderRadius: 4,
								padding: 8,
								marginBottom: 8,
								background: "#0a0a0a",
							}}
						>
							<div
								style={{
									display: "flex",
									justifyContent: "space-between",
									marginBottom: 4,
								}}
							>
								<Tag color="blue">Score: {r.score.toFixed(4)}</Tag>
								<Text className="mono" type="secondary">
									item #{r.memory_item_id}
								</Text>
							</div>
							<Text style={{ fontSize: 12 }}>
								{r.content.length > 300
									? `${r.content.slice(0, 300)}…`
									: r.content}
							</Text>
							{r.metadata && Object.keys(r.metadata).length > 0 && (
								<div style={{ marginTop: 4 }}>
									{Object.entries(r.metadata).map(([k, v]) => (
										<Tag key={k} style={{ fontSize: 11 }}>
											{k}: {String(v)}
										</Tag>
									))}
								</div>
							)}
						</div>
					))}
				</div>
			</div>
		</div>
	);
}
