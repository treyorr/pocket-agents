import { PlayCircleOutlined, SaveOutlined } from "@ant-design/icons";
import { useParams } from "@tanstack/react-router";
import {
	Alert,
	App,
	Badge,
	Button,
	Checkbox,
	Descriptions,
	Form,
	Input,
	Select,
	Space,
	Tag,
	Typography,
} from "antd";
import { useEffect, useState } from "react";
import type {
	ToolHttpConfig,
	UpdateToolInput,
} from "../../engine/shared/types";
import { JsonEditor } from "../components/JsonEditor";
import { useTestTool, useTool, useUpdateTool } from "../hooks/use-tools";

const { Text, Title } = Typography;

interface ToolFormSnapshot {
	description?: string;
	parameters_json?: string;
	url?: string;
	method?: string;
	headers?: string;
	timeout_ms?: number;
	requires_approval?: boolean;
}

function buildSnapshot(values: Record<string, unknown>): ToolFormSnapshot {
	return {
		description: values.description as string | undefined,
		parameters_json: values.parameters_json as string | undefined,
		url: values.url as string | undefined,
		method: values.method as string | undefined,
		headers: values.headers as string | undefined,
		timeout_ms: values.timeout_ms as number | undefined,
		requires_approval: values.requires_approval as boolean | undefined,
	};
}

function snapshotsEqual(a: ToolFormSnapshot, b: ToolFormSnapshot): boolean {
	return (
		(a.description ?? "") === (b.description ?? "") &&
		(a.parameters_json ?? "") === (b.parameters_json ?? "") &&
		(a.url ?? "") === (b.url ?? "") &&
		(a.method ?? "") === (b.method ?? "") &&
		(a.headers ?? "") === (b.headers ?? "") &&
		(a.timeout_ms ?? 30000) === (b.timeout_ms ?? 30000) &&
		(a.requires_approval ?? false) === (b.requires_approval ?? false)
	);
}

interface JsonSchemaNode {
	type?: string;
	default?: unknown;
	properties?: Record<string, JsonSchemaNode>;
	items?: JsonSchemaNode;
}

function generateExampleFromSchema(
	schema: JsonSchemaNode | undefined,
): unknown {
	if (!schema) return {};
	if (schema.type === "object") {
		const result: Record<string, unknown> = {};
		if (schema.properties) {
			for (const [key, value] of Object.entries(schema.properties)) {
				result[key] = generateExampleFromSchema(value);
			}
		}
		return result;
	}
	if (schema.type === "array") {
		if (schema.items) {
			return [generateExampleFromSchema(schema.items)];
		}
		return [];
	}
	if (schema.type === "string") return schema.default || "string";
	if (schema.type === "number" || schema.type === "integer")
		return schema.default || 0;
	if (schema.type === "boolean") return schema.default || false;
	return null;
}

export function ToolDetailPage() {
	const { message } = App.useApp();
	const { id } = useParams({ strict: false }) as { id: string };
	const { tool, loading } = useTool(id);
	const { update, loading: saving } = useUpdateTool();
	const {
		test,
		result: testResult,
		loading: testing,
		reset: resetTest,
	} = useTestTool();
	const [form] = Form.useForm();
	const [testParams, setTestParams] = useState("{}");
	const [initialSnapshot, setInitialSnapshot] = useState<ToolFormSnapshot>({});
	const [currentSnapshot, setCurrentSnapshot] = useState<ToolFormSnapshot>({});

	const isDirty = !snapshotsEqual(initialSnapshot, currentSnapshot);

	function handleFormChange(
		_changed: Record<string, unknown>,
		allValues: Record<string, unknown>,
	) {
		setCurrentSnapshot(buildSnapshot(allValues));
	}

	useEffect(() => {
		if (tool) {
			const config: ToolHttpConfig = JSON.parse(tool.config_json);
			const values = {
				description: tool.description,
				parameters_json: JSON.stringify(
					JSON.parse(tool.parameters_json),
					null,
					2,
				),
				url: config.url,
				method: config.method,
				headers: config.headers
					? JSON.stringify(config.headers, null, 2)
					: "{}",
				timeout_ms: config.timeout_ms ?? 30000,
				requires_approval: tool.requires_approval === 1,
			};
			form.setFieldsValue(values);

			const snap = buildSnapshot(values);
			setInitialSnapshot(snap);
			setCurrentSnapshot(snap);

			try {
				const schema = JSON.parse(tool.parameters_json);
				const example = generateExampleFromSchema(schema);
				setTestParams(JSON.stringify(example, null, 2));
			} catch {
				setTestParams("{}");
			}
		}
	}, [tool, form]);

	async function handleSave() {
		try {
			const values = form.getFieldsValue();
			const data: UpdateToolInput = {
				description: values.description,
				parameters: JSON.parse(values.parameters_json || "{}"),
				requires_approval: values.requires_approval,
			};
			if (tool?.type === "http") {
				data.config = {
					url: values.url,
					method: values.method,
					headers: values.headers ? JSON.parse(values.headers) : undefined,
					timeout_ms: values.timeout_ms,
				};
			}
			await update(id, data);

			const snap = buildSnapshot(values);
			setInitialSnapshot(snap);
			setCurrentSnapshot(snap);

			message.success("Tool updated");
		} catch (err) {
			if (err instanceof Error) {
				message.error(err.message);
			}
		}
	}

	function handleCancel() {
		if (tool) {
			const config: ToolHttpConfig = JSON.parse(tool.config_json);
			const values = {
				description: tool.description,
				parameters_json: JSON.stringify(
					JSON.parse(tool.parameters_json),
					null,
					2,
				),
				url: config.url,
				method: config.method,
				headers: config.headers
					? JSON.stringify(config.headers, null, 2)
					: "{}",
				timeout_ms: config.timeout_ms ?? 30000,
				requires_approval: tool.requires_approval === 1,
			};
			form.setFieldsValue(values);
			const snap = buildSnapshot(values);
			setInitialSnapshot(snap);
			setCurrentSnapshot(snap);
		}
	}

	async function handleTest() {
		resetTest();
		try {
			const params = JSON.parse(testParams);
			await test(id, params);
		} catch {
			message.error("Invalid JSON parameters");
		}
	}

	if (loading || !tool) {
		return <div style={{ padding: 40, textAlign: "center" }}>Loading…</div>;
	}

	return (
		<div className="detail-columns">
			{/* Column 1: Description */}
			<div>
				<Title level={5} style={{ margin: "0 0 12px 0" }}>
					{tool.name}
				</Title>
				<Descriptions column={1} size="small" bordered>
					<Descriptions.Item label="ID">
						<Text className="mono" copyable>
							{tool.id}
						</Text>
					</Descriptions.Item>
					<Descriptions.Item label="Type">
						<Tag color={tool.type === "internal" ? "purple" : "blue"}>
							{tool.type === "internal" ? "System" : "HTTP"}
						</Tag>
					</Descriptions.Item>
					<Descriptions.Item label="Approval">
						{tool.requires_approval ? (
							<Badge status="warning" text="Required" />
						) : (
							<Text type="secondary">Not required</Text>
						)}
					</Descriptions.Item>
					<Descriptions.Item label="Created">
						{new Date(tool.created_at).toLocaleString()}
					</Descriptions.Item>
				</Descriptions>
				<div style={{ marginTop: 16 }}>
					<Title level={5} style={{ margin: "0 0 8px 0" }}>
						Description
					</Title>
					<Text>{tool.description}</Text>
				</div>
			</div>

			{/* Column 2: Configuration */}
			<div>
				<Title level={5} style={{ margin: "0 0 12px 0" }}>
					Configuration
				</Title>
				{tool.type === "internal" && (
					<Alert
						title="System Tool: Read-only"
						type="info"
						showIcon
						style={{ marginBottom: 16 }}
					/>
				)}
				<Form
					form={form}
					layout="vertical"
					size="small"
					onValuesChange={handleFormChange}
				>
					<Form.Item name="description" label="Description">
						<Input.TextArea rows={2} disabled={tool.type === "internal"} />
					</Form.Item>
					{tool.type === "http" && (
						<>
							<Form.Item name="url" label="Endpoint URL">
								<Input />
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
							<Form.Item name="timeout_ms" label="Timeout (ms)">
								<Input type="number" />
							</Form.Item>
						</>
					)}
					<Form.Item name="parameters_json" label="Parameters JSON Schema">
						<JsonEditor
							style={{ height: 400 }}
							readOnly={tool.type === "internal"}
						/>
					</Form.Item>
					<Form.Item name="requires_approval" valuePropName="checked">
						<Checkbox disabled={tool.type === "internal"}>
							Require human approval (HITL)
						</Checkbox>
					</Form.Item>
					<Space>
						<Button
							type="primary"
							icon={<SaveOutlined />}
							onClick={handleSave}
							loading={saving}
							disabled={tool.type === "internal" || !isDirty}
						>
							Save
						</Button>
						{isDirty && (
							<Button
								onClick={handleCancel}
								disabled={tool.type === "internal"}
							>
								Cancel
							</Button>
						)}
					</Space>
				</Form>
			</div>

			{/* Column 3: Tester */}
			<div style={{ display: "flex", flexDirection: "column" }}>
				<Title level={5} style={{ margin: "0 0 12px 0" }}>
					Tester
				</Title>
				{tool.type === "internal" ? (
					<Text type="secondary">
						Internal tools cannot be tested directly.
					</Text>
				) : (
					<>
						<Text type="secondary" style={{ marginBottom: 8 }}>
							JSON parameters:
						</Text>
						<JsonEditor
							value={testParams}
							onChange={setTestParams}
							style={{ height: 200, marginBottom: 12 }}
						/>
						<Button
							type="primary"
							icon={<PlayCircleOutlined />}
							onClick={handleTest}
							loading={testing}
						>
							Run Test
						</Button>
						{testResult && (
							<div
								style={{
									marginTop: 12,
									border: "1px solid #303030",
									borderRadius: 6,
									overflow: "hidden",
								}}
							>
								<div
									style={{
										padding: "8px 12px",
										background: "#1f1f1f",
										borderBottom: "1px solid #303030",
										display: "flex",
										justifyContent: "space-between",
										alignItems: "center",
									}}
								>
									<Space>
										<Badge
											status={testResult.error ? "error" : "success"}
											text={testResult.error ? "Error" : "Success"}
										/>
										<Text type="secondary" style={{ fontSize: 12 }}>
											{testResult.duration_ms}ms
										</Text>
									</Space>
								</div>
								<JsonEditor
									value={JSON.stringify(
										testResult.result ?? testResult.error,
										null,
										2,
									)}
									readOnly
									style={{
										border: "none",
										borderRadius: 0,
										maxHeight: 400,
									}}
								/>
							</div>
						)}
					</>
				)}
			</div>
		</div>
	);
}
