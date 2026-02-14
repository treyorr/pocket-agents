import { SaveOutlined } from "@ant-design/icons";
import { useParams } from "@tanstack/react-router";
import {
	App,
	Badge,
	Button,
	Descriptions,
	Form,
	Input,
	Select,
	Slider,
	Space,
	Tag,
	Typography,
} from "antd";
import { useEffect, useState } from "react";
import type { AgentConfig, UpdateAgentInput } from "../../engine/shared/types";
import { ChatPanel } from "../components/chat/ChatPanel";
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

/** Snapshot of form + tool state used for dirty checking */
interface FormSnapshot {
	chat_model_id?: string;
	knowledge_collection_id?: string;
	temperature?: number;
	max_tokens?: number;
	top_p?: number;
	top_k?: number;
	system_prompt?: string;
}

function buildSnapshot(values: Record<string, unknown>): FormSnapshot {
	return {
		chat_model_id: values.chat_model_id as string | undefined,
		knowledge_collection_id: values.knowledge_collection_id as
			| string
			| undefined,
		temperature: values.temperature as number | undefined,
		max_tokens: values.max_tokens as number | undefined,
		top_p: values.top_p as number | undefined,
		top_k: values.top_k as number | undefined,
		system_prompt: values.system_prompt as string | undefined,
	};
}

function snapshotsEqual(a: FormSnapshot, b: FormSnapshot): boolean {
	return (
		a.chat_model_id === b.chat_model_id &&
		(a.knowledge_collection_id ?? "") === (b.knowledge_collection_id ?? "") &&
		a.temperature === b.temperature &&
		a.max_tokens === b.max_tokens &&
		(a.top_p ?? 1) === (b.top_p ?? 1) &&
		(a.top_k ?? 40) === (b.top_k ?? 40) &&
		(a.system_prompt ?? "") === (b.system_prompt ?? "")
	);
}

export function AgentDetailPage() {
	const { message } = App.useApp();
	const { id } = useParams({ strict: false }) as { id: string };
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

	// ── Dirty-state tracking ────────────────────────────────
	const [initialSnapshot, setInitialSnapshot] = useState<FormSnapshot>({});
	const [currentSnapshot, setCurrent] = useState<FormSnapshot>({});

	// ── Tool change tracking (local, not immediate API) ─────
	const [pendingToolAdds, setPendingToolAdds] = useState<Set<string>>(
		new Set(),
	);
	const [pendingToolRemoves, setPendingToolRemoves] = useState<Set<string>>(
		new Set(),
	);

	const hasToolChanges =
		pendingToolAdds.size > 0 || pendingToolRemoves.size > 0;
	const formDirty = !snapshotsEqual(initialSnapshot, currentSnapshot);
	const isDirty = formDirty || hasToolChanges;

	// Hydrate form when agent data loads
	useEffect(() => {
		if (agent) {
			const config: AgentConfig = agent.config_json
				? JSON.parse(agent.config_json)
				: {};
			const values = {
				chat_model_id: agent.chat_model_id,
				knowledge_collection_id: agent.knowledge_collection_id || undefined,
				temperature: config.temperature ?? 0.7,
				max_tokens: config.max_tokens ?? 4096,
				top_p: config.top_p ?? 1,
				top_k: config.top_k ?? 40,
				system_prompt: config.system_prompt ?? "",
			};
			form.setFieldsValue(values);
			const snap = buildSnapshot(values);
			setInitialSnapshot(snap);
			setCurrent(snap);
			// Reset pending tool changes when agent reloads
			setPendingToolAdds(new Set());
			setPendingToolRemoves(new Set());
		}
	}, [agent, form]);

	function handleFormChange(
		_changed: Record<string, unknown>,
		allValues: Record<string, unknown>,
	) {
		setCurrent(buildSnapshot(allValues));
	}

	// ── Tool add/remove (local only, applied on save) ───────
	function handleAttachTool(toolId: string) {
		// If this tool already exists on the server, just undo the pending removal
		const isServerTool = agentTools.some((t) => t.id === toolId);
		if (isServerTool) {
			setPendingToolRemoves((prev) => {
				const next = new Set(prev);
				next.delete(toolId);
				return next;
			});
			return;
		}
		setPendingToolRemoves((prev) => {
			const next = new Set(prev);
			next.delete(toolId);
			return next;
		});
		setPendingToolAdds((prev) => new Set(prev).add(toolId));
	}

	function handleDetachTool(toolId: string) {
		setPendingToolAdds((prev) => {
			const next = new Set(prev);
			next.delete(toolId);
			return next;
		});
		setPendingToolRemoves((prev) => new Set(prev).add(toolId));
	}

	// ── Save — applies config + tool changes ────────────────
	async function handleSave() {
		try {
			const values = form.getFieldsValue();
			const input: UpdateAgentInput = {
				chat_model_id: values.chat_model_id,
				knowledge_collection_id: values.knowledge_collection_id || null,
				config: {
					temperature: values.temperature,
					max_tokens: values.max_tokens,
					top_p: values.top_p,
					top_k: values.top_k,
					system_prompt: values.system_prompt,
				},
			};
			await update(id, input);

			// Apply pending tool changes
			const attachPromises = [...pendingToolAdds].map((toolId) =>
				attach(id, toolId),
			);
			const detachPromises = [...pendingToolRemoves].map((toolId) =>
				detach(id, toolId),
			);
			await Promise.all([...attachPromises, ...detachPromises]);

			refetchAgentTools();
			setPendingToolAdds(new Set());
			setPendingToolRemoves(new Set());

			// Re-snapshot so dirty resets
			const snap = buildSnapshot(values);
			setInitialSnapshot(snap);
			setCurrent(snap);

			message.success("Agent updated");
		} catch (err) {
			if (err instanceof Error) {
				message.error(err.message);
			}
		}
	}

	function handleCancel() {
		if (agent) {
			const config: AgentConfig = agent.config_json
				? JSON.parse(agent.config_json)
				: {};
			const values = {
				chat_model_id: agent.chat_model_id,
				knowledge_collection_id: agent.knowledge_collection_id || undefined,
				temperature: config.temperature ?? 0.7,
				max_tokens: config.max_tokens ?? 4096,
				top_p: config.top_p ?? 1,
				top_k: config.top_k ?? 40,
				system_prompt: config.system_prompt ?? "",
			};
			form.setFieldsValue(values);
			const snap = buildSnapshot(values);
			setInitialSnapshot(snap);
			setCurrent(snap);
		}
		setPendingToolAdds(new Set());
		setPendingToolRemoves(new Set());
	}

	if (loading || !agent) {
		return <div style={{ padding: 40, textAlign: "center" }}>Loading…</div>;
	}

	// Compute the visible tool list: (server tools - pending removes) + pending adds
	const serverToolIds = new Set(agentTools.map((t) => t.id));
	const visibleServerTools = agentTools.filter(
		(t) => !pendingToolRemoves.has(t.id),
	);
	const pendingAddTools = allTools.filter((t) => pendingToolAdds.has(t.id));
	const displayedTools = [...visibleServerTools, ...pendingAddTools];

	// Available = not currently attached AND not pending add
	const attachedOrPendingIds = new Set([
		...[...serverToolIds].filter((tid) => !pendingToolRemoves.has(tid)),
		...pendingToolAdds,
	]);
	const availableTools = allTools.filter(
		(t) => !attachedOrPendingIds.has(t.id),
	);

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
						Tools ({displayedTools.length})
					</Title>
					{displayedTools.map((tool) => {
						const isPendingAdd = pendingToolAdds.has(tool.id);
						const isExisting = serverToolIds.has(tool.id);
						return (
							<Tag
								key={tool.id}
								closable
								onClose={(e) => {
									e.preventDefault();
									handleDetachTool(tool.id);
								}}
								color={isPendingAdd ? "green" : undefined}
								style={{ marginBottom: 4 }}
							>
								{tool.name}
								{isPendingAdd && !isExisting && " (new)"}
							</Tag>
						);
					})}
					{pendingToolRemoves.size > 0 &&
						agentTools
							.filter((t) => pendingToolRemoves.has(t.id))
							.map((tool) => (
								<Tag
									key={`remove-${tool.id}`}
									style={{
										marginBottom: 4,
										textDecoration: "line-through",
										opacity: 0.5,
									}}
									color="red"
									closable
									onClose={(e) => {
										e.preventDefault();
										// Undo remove
										setPendingToolRemoves((prev) => {
											const next = new Set(prev);
											next.delete(tool.id);
											return next;
										});
									}}
								>
									{tool.name} (removing)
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
				<Form
					form={form}
					layout="vertical"
					size="small"
					onValuesChange={handleFormChange}
				>
					<Form.Item name="chat_model_id" label="Model">
						<Select>
							{chatModels.map((m) => (
								<Select.Option key={m.id} value={m.id}>
									{m.name} ({m.provider})
								</Select.Option>
							))}
						</Select>
					</Form.Item>

					{/* Dynamic config fields based on model provider */}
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
							disabled={!isDirty}
						>
							Save Changes
						</Button>
						{isDirty && <Button onClick={handleCancel}>Cancel</Button>}
					</Space>
				</Form>
			</div>

			{/* Column 3: Test Chat */}
			<ChatPanel agentId={id} />
		</div>
	);
}
