import {
	DeleteOutlined,
	SearchOutlined,
	UploadOutlined,
} from "@ant-design/icons";
import { useParams } from "@tanstack/react-router";
import {
	Badge,
	Button,
	Descriptions,
	Input,
	message,
	Popconfirm,
	Space,
	Table,
	Tag,
	Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRef, useState } from "react";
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
	const { id } = useParams({ from: "/knowledge/$id" });
	const { collection, loading } = useCollection(id);
	const { documents, refetch: refetchDocs } = useCollectionDocuments(id);
	const { upload, loading: uploading } = useUploadDocument();
	const { remove: removeDoc } = useDeleteDocument();
	const { search, results, loading: searching } = useSearchCollection();
	const { models } = useModels();
	const fileRef = useRef<HTMLInputElement>(null);
	const [searchQuery, setSearchQuery] = useState("");

	async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
		const file = e.target.files?.[0];
		if (!file) return;
		try {
			await upload(id, file);
			refetchDocs();
			message.success("File uploaded");
		} catch (err) {
			message.error(
				err instanceof Error ? err.message : "Failed to upload file",
			);
		}
		if (fileRef.current) fileRef.current.value = "";
	}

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
			title: "",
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
					<Button size="small" danger icon={<DeleteOutlined />} />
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
						<input
							ref={fileRef}
							type="file"
							style={{ display: "none" }}
							onChange={handleUpload}
						/>
						<Button
							size="small"
							icon={<UploadOutlined />}
							onClick={() => fileRef.current?.click()}
							loading={uploading}
						>
							Upload
						</Button>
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
