import { ClearOutlined, SaveOutlined, SendOutlined } from "@ant-design/icons";
import { fetchServerSentEvents, useChat } from "@tanstack/ai-react";
import { useParams } from "@tanstack/react-router";
import {
	Badge,
	Button,
	Descriptions,
	Form,
	Input,
	message,
	Select,
	Slider,
	Space,
	Tag,
	Typography,
} from "antd";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AgentConfig, UpdateAgentInput } from "../../engine/shared/types";
import { useAgent, useUpdateAgent } from "../hooks/use-agents";
import { useCollections } from "../hooks/use-collections";
import { useModels } from "../hooks/use-models";
import {
	useAgentTools,
	useAttachTool,
	useDetachTool,
	useTools,
} from "../hooks/use-tools";

const { Text, Title } = Typography;

export function AgentDetailPage() {
	const { id } = useParams({ from: "/agents/$id" });
	const { agent, loading } = useAgent(id);
	const { models } = useModels();
	const { collections } = useCollections();
	const { tools: agentTools, refetch: refetchAgentTools } = useAgentTools(id);
	const { tools: allTools } = useTools();
	const { update, loading: saving } = useUpdateAgent();
	const { attach } = useAttachTool();
	const { detach } = useDetachTool();
	const [form] = Form.useForm();

	const chatModels = models.filter((m) => m.type === "chat");

	useEffect(() => {
		if (agent) {
			const config: AgentConfig = agent.config_json
				? JSON.parse(agent.config_json)
				: {};
			form.setFieldsValue({
				chat_model_id: agent.chat_model_id,
				knowledge_collection_id: agent.knowledge_collection_id || undefined,
				temperature: config.temperature ?? 0.7,
				max_tokens: config.max_tokens ?? 4096,
				system_prompt: config.system_prompt ?? "",
			});
		}
	}, [agent, form]);

	async function handleSave() {
		const values = form.getFieldsValue();
		const input: UpdateAgentInput = {
			chat_model_id: values.chat_model_id,
			knowledge_collection_id: values.knowledge_collection_id || null,
			config: {
				temperature: values.temperature,
				max_tokens: values.max_tokens,
				system_prompt: values.system_prompt,
			},
		};
		await update(id, input);
		message.success("Agent updated");
	}

	async function handleAttachTool(toolId: string) {
		await attach(id, toolId);
		refetchAgentTools();
	}

	async function handleDetachTool(toolId: string) {
		await detach(id, toolId);
		refetchAgentTools();
	}

	// Chat
	const connection = useMemo(
		() => fetchServerSentEvents(`/api/agents/${id}/chat`),
		[id],
	);

	const {
		messages,
		sendMessage,
		isLoading: chatLoading,
	} = useChat({
		id,
		connection,
	});

	const [chatInput, setChatInput] = useState("");
	const chatEndRef = useRef<HTMLDivElement>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: scroll on new messages
	useEffect(() => {
		chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
	}, [messages.length, chatLoading]);

	async function handleSend() {
		if (!chatInput.trim()) return;
		const msg = chatInput;
		setChatInput("");
		try {
			await sendMessage(msg);
		} catch {
			/* useChat surfaces errors */
		}
	}

	if (loading || !agent) {
		return <div style={{ padding: 40, textAlign: "center" }}>Loading…</div>;
	}

	const attachedToolIds = new Set(agentTools.map((t) => t.id));
	const availableTools = allTools.filter((t) => !attachedToolIds.has(t.id));

	return (
		<div className="detail-columns">
			{/* Column 1: Description */}
			<div>
				<Title level={5} style={{ margin: "0 0 12px 0" }}>
					{agent.name}
				</Title>
				<Descriptions column={1} size="small" bordered>
					<Descriptions.Item label="ID">
						<Text className="mono" copyable>
							{agent.id}
						</Text>
					</Descriptions.Item>
					<Descriptions.Item label="Status">
						<Badge status="success" text="Active" />
					</Descriptions.Item>
					<Descriptions.Item label="Created">
						{new Date(agent.created_at).toLocaleString()}
					</Descriptions.Item>
					<Descriptions.Item label="Updated">
						{new Date(agent.updated_at).toLocaleString()}
					</Descriptions.Item>
					<Descriptions.Item label="Model">
						<Text className="mono">
							{models.find((m) => m.id === agent.chat_model_id)?.name ??
								agent.chat_model_id}
						</Text>
					</Descriptions.Item>
					<Descriptions.Item label="Collection">
						{agent.knowledge_collection_id ? (
							(collections.find((c) => c.id === agent.knowledge_collection_id)
								?.name ?? agent.knowledge_collection_id)
						) : (
							<Text type="secondary">None</Text>
						)}
					</Descriptions.Item>
				</Descriptions>

				<div style={{ marginTop: 16 }}>
					<Title level={5} style={{ margin: "0 0 8px 0" }}>
						Tools ({agentTools.length})
					</Title>
					{agentTools.map((tool) => (
						<Tag
							key={tool.id}
							closable
							onClose={(e) => {
								e.preventDefault();
								handleDetachTool(tool.id);
							}}
							style={{ marginBottom: 4 }}
						>
							{tool.name}
						</Tag>
					))}
					{availableTools.length > 0 && (
						<Select
							placeholder="+ Attach tool"
							size="small"
							style={{ width: "100%", marginTop: 8 }}
							onChange={(val: string) => handleAttachTool(val)}
							value={undefined}
						>
							{availableTools.map((t) => (
								<Select.Option key={t.id} value={t.id}>
									{t.name}
								</Select.Option>
							))}
						</Select>
					)}
				</div>
			</div>

			{/* Column 2: Configuration */}
			<div>
				<Title level={5} style={{ margin: "0 0 12px 0" }}>
					Configuration
				</Title>
				<Form form={form} layout="vertical" size="small">
					<Form.Item name="chat_model_id" label="Model">
						<Select>
							{chatModels.map((m) => (
								<Select.Option key={m.id} value={m.id}>
									{m.name} ({m.provider})
								</Select.Option>
							))}
						</Select>
					</Form.Item>
					<Form.Item name="temperature" label="Temperature">
						<Slider min={0} max={2} step={0.1} />
					</Form.Item>
					<Form.Item name="max_tokens" label="Max Tokens">
						<Input type="number" />
					</Form.Item>
					<Form.Item name="system_prompt" label="System Prompt">
						<Input.TextArea
							rows={6}
							style={{
								fontFamily: '"JetBrains Mono", monospace',
								fontSize: 12,
							}}
						/>
					</Form.Item>
					<Form.Item
						name="knowledge_collection_id"
						label="Knowledge Collection"
					>
						<Select placeholder="None" allowClear>
							{collections.map((c) => (
								<Select.Option key={c.id} value={c.id}>
									{c.name}
								</Select.Option>
							))}
						</Select>
					</Form.Item>
					<Space>
						<Button
							type="primary"
							icon={<SaveOutlined />}
							onClick={handleSave}
							loading={saving}
						>
							Save Changes
						</Button>
						<Button onClick={() => form.resetFields()}>Cancel</Button>
					</Space>
				</Form>
			</div>

			{/* Column 3: Test Chat */}
			<div style={{ display: "flex", flexDirection: "column", padding: 0 }}>
				<div
					style={{
						padding: "8px 12px",
						borderBottom: "1px solid #303030",
						display: "flex",
						justifyContent: "space-between",
						alignItems: "center",
					}}
				>
					<Title level={5} style={{ margin: 0 }}>
						Test Chat
					</Title>
					<Button
						size="small"
						icon={<ClearOutlined />}
						onClick={() => window.location.reload()}
					>
						Clear
					</Button>
				</div>
				<div style={{ flex: 1, overflowY: "auto", padding: 12 }}>
					{messages.map((msg) => (
						<div
							key={msg.id}
							style={{
								padding: "6px 10px",
								marginBottom: 8,
								borderRadius: 4,
								background:
									msg.role === "user" ? "rgba(24,144,255,0.1)" : "#1a1a1a",
								border: "1px solid #303030",
								fontSize: 13,
							}}
						>
							<Text type="secondary" style={{ fontSize: 11 }}>
								{msg.role === "user" ? "You" : "Agent"}
							</Text>
							<div style={{ marginTop: 2, whiteSpace: "pre-wrap" }}>
								{msg.parts.map((part, i) => {
									if (part.type === "text")
										return (
											// biome-ignore lint/suspicious/noArrayIndexKey: parts order is stable
											<span key={i}>
												{(part as { type: "text"; content: string }).content}
											</span>
										);
									if (part.type === "tool-call") {
										const p = part as unknown as {
											type: "tool-call";
											toolName: string;
											state?: string;
										};
										return (
											// biome-ignore lint/suspicious/noArrayIndexKey: parts order is stable
											<Tag key={i} color="blue">
												🔧 {p.toolName}
												{p.state === "result" && ` ✓`}
											</Tag>
										);
									}
									return null;
								})}
							</div>
						</div>
					))}
					<div ref={chatEndRef} />
				</div>
				<div
					style={{
						padding: "8px 12px",
						borderTop: "1px solid #303030",
						display: "flex",
						gap: 8,
					}}
				>
					<Input
						value={chatInput}
						onChange={(e) => setChatInput(e.target.value)}
						onPressEnter={handleSend}
						placeholder="Type a message…"
						disabled={chatLoading}
					/>
					<Button
						type="primary"
						icon={<SendOutlined />}
						onClick={handleSend}
						loading={chatLoading}
					>
						Send
					</Button>
				</div>
			</div>
		</div>
	);
}
