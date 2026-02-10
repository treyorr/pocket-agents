/**
 * ToolDetailView — detail view for a single tool.
 * Two tabs: Overview (config, params) | Playground (test endpoint).
 * Playground auto-generates form fields from JSON Schema.
 */

import {
	ArrowLeft,
	Check,
	Clock,
	Globe,
	Loader2,
	Lock,
	Pencil,
	Play,
	Settings2,
	ShieldCheck,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { ToolTestResult } from "../../../engine/shared/types";
import { useTestTool, useTool, useUpdateTool } from "../../hooks/use-tools";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Textarea } from "../ui/textarea";

interface ToolDetailViewProps {
	toolId: string;
	onBack: () => void;
}

export function ToolDetailView({ toolId, onBack }: ToolDetailViewProps) {
	const { tool, loading } = useTool(toolId);

	if (loading) {
		return (
			<div className="flex items-center justify-center py-20">
				<Loader2 className="size-6 animate-spin text-muted-foreground" />
			</div>
		);
	}

	if (!tool) {
		return (
			<div className="text-center py-20">
				<p className="text-muted-foreground">Tool not found.</p>
				<Button variant="link" onClick={onBack}>
					Back to tools
				</Button>
			</div>
		);
	}

	const config = JSON.parse(tool.config_json);
	const parameters = JSON.parse(tool.parameters_json);
	const isInternal = tool.type === "internal";

	return (
		<div className="flex flex-col gap-6">
			{/* Header */}
			<div className="flex items-center gap-3">
				<Button variant="ghost" size="icon" onClick={onBack}>
					<ArrowLeft className="size-4" />
				</Button>
				<div className="flex items-center gap-3">
					<div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
						{tool.type === "http" ? (
							<Globe className="size-5" />
						) : (
							<Settings2 className="size-5" />
						)}
					</div>
					<div>
						<h1 className="text-xl font-bold">{tool.name}</h1>
						<p className="text-sm text-muted-foreground">{tool.description}</p>
					</div>
				</div>
				<div className="ml-auto flex items-center gap-2">
					{isInternal ? (
						<Badge className="bg-slate-500/10 text-slate-700 border-slate-200">
							<Lock className="size-3 mr-1" />
							System
						</Badge>
					) : (
						<Badge variant="outline" className="capitalize">
							{tool.type}
						</Badge>
					)}
					{tool.requires_approval ? (
						<Badge variant="secondary">
							<ShieldCheck className="size-3 mr-1" />
							HITL
						</Badge>
					) : null}
				</div>
			</div>

			{/* Tabs */}
			<Tabs defaultValue="overview">
				<TabsList>
					<TabsTrigger value="overview">Overview</TabsTrigger>
					<TabsTrigger value="edit">
						<Pencil className="size-3.5 mr-1.5" />
						Edit
					</TabsTrigger>
					{!isInternal && (
						<TabsTrigger value="playground">Playground</TabsTrigger>
					)}
				</TabsList>

				<TabsContent value="overview" className="mt-4">
					<OverviewTab config={config} parameters={parameters} tool={tool} />
				</TabsContent>

				<TabsContent value="edit" className="mt-4">
					<EditTab tool={tool} />
				</TabsContent>

				{!isInternal && (
					<TabsContent value="playground" className="mt-4">
						<PlaygroundTab toolId={tool.id} parameters={parameters} />
					</TabsContent>
				)}
			</Tabs>
		</div>
	);
}

// ── Overview Tab ────────────────────────────────────────────

function OverviewTab({
	config,
	parameters,
	tool,
}: {
	config: Record<string, unknown>;
	parameters: Record<string, unknown>;
	tool: { created_at: number };
}) {
	return (
		<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
			<Card>
				<CardHeader>
					<CardTitle className="text-sm">Configuration</CardTitle>
				</CardHeader>
				<CardContent>
					<pre className="text-xs font-mono bg-muted p-3 rounded-md overflow-auto max-h-64">
						{JSON.stringify(config, null, 2)}
					</pre>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle className="text-sm">Parameters (JSON Schema)</CardTitle>
				</CardHeader>
				<CardContent>
					<pre className="text-xs font-mono bg-muted p-3 rounded-md overflow-auto max-h-64">
						{JSON.stringify(parameters, null, 2)}
					</pre>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle className="text-sm">Metadata</CardTitle>
				</CardHeader>
				<CardContent className="text-sm text-muted-foreground">
					<div className="flex items-center gap-2">
						<Clock className="size-3.5" />
						Created{" "}
						{new Date(tool.created_at).toLocaleDateString(undefined, {
							year: "numeric",
							month: "short",
							day: "numeric",
						})}
					</div>
				</CardContent>
			</Card>
		</div>
	);
}

// ── Edit Tab ────────────────────────────────────────────────

function EditTab({
	tool,
}: {
	tool: {
		id: string;
		type: string;
		description: string;
		parameters_json: string;
		config_json: string;
		requires_approval: number;
	};
}) {
	const { update, loading: saving, error } = useUpdateTool();

	const [description, setDescription] = useState(tool.description);
	const [parametersStr, setParametersStr] = useState(
		JSON.stringify(JSON.parse(tool.parameters_json), null, 2),
	);
	const [configStr, setConfigStr] = useState(
		JSON.stringify(JSON.parse(tool.config_json), null, 2),
	);
	const [requiresApproval, setRequiresApproval] = useState(
		tool.requires_approval === 1,
	);
	const [jsonError, setJsonError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);

	const isInternal = tool.type === "internal";

	const handleSave = async () => {
		setJsonError(null);
		setSaved(false);

		let parameters: Record<string, unknown>;
		try {
			parameters = JSON.parse(parametersStr);
		} catch {
			setJsonError("Invalid JSON in parameters field");
			return;
		}

		let config: Record<string, unknown> | undefined;
		if (!isInternal) {
			try {
				config = JSON.parse(configStr);
			} catch {
				setJsonError("Invalid JSON in config field");
				return;
			}
		}

		const result = await update(tool.id, {
			description: description.trim(),
			parameters,
			config: config as undefined,
			requires_approval: requiresApproval,
		});
		if (result) setSaved(true);
	};

	return (
		<div className="flex flex-col gap-4 max-w-2xl">
			{isInternal && (
				<div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-sm text-slate-700 flex items-center gap-2">
					<Lock className="size-4 shrink-0" />
					<span>
						System tool — you can edit its description, parameters, and approval
						setting. It cannot be deleted.
					</span>
				</div>
			)}

			{/* Description */}
			<div className="flex flex-col gap-2">
				<Label htmlFor="edit-description">Description</Label>
				<Textarea
					id="edit-description"
					value={description}
					onChange={(e) => setDescription(e.target.value)}
					className="min-h-16"
				/>
				<p className="text-xs text-muted-foreground">
					Shown to the LLM when deciding whether to use this tool.
				</p>
			</div>

			{/* Parameters */}
			<div className="flex flex-col gap-2">
				<Label htmlFor="edit-parameters">Parameters (JSON Schema)</Label>
				<Textarea
					id="edit-parameters"
					className="min-h-28 font-mono text-xs"
					value={parametersStr}
					onChange={(e) => setParametersStr(e.target.value)}
					spellCheck={false}
				/>
			</div>

			{/* Config — HTTP only */}
			{!isInternal && (
				<div className="flex flex-col gap-2">
					<Label htmlFor="edit-config">Config (JSON)</Label>
					<Textarea
						id="edit-config"
						className="min-h-28 font-mono text-xs"
						value={configStr}
						onChange={(e) => setConfigStr(e.target.value)}
						spellCheck={false}
					/>
				</div>
			)}

			{/* Requires Approval */}
			<div className="flex items-center gap-2">
				<input
					type="checkbox"
					id="edit-approval"
					checked={requiresApproval}
					onChange={(e) => setRequiresApproval(e.target.checked)}
					className="size-4"
				/>
				<Label htmlFor="edit-approval" className="text-sm cursor-pointer">
					Requires human approval before execution (HITL)
				</Label>
			</div>

			{/* Errors */}
			{jsonError && <p className="text-sm text-destructive">{jsonError}</p>}
			{error && <p className="text-sm text-destructive">{error}</p>}

			{/* Save */}
			<div className="flex items-center gap-3">
				<Button onClick={handleSave} disabled={saving}>
					{saving ? (
						<Loader2 className="size-4 animate-spin" />
					) : saved ? (
						<Check className="size-4" />
					) : (
						<Pencil className="size-4" />
					)}
					{saving ? "Saving…" : saved ? "Saved" : "Save Changes"}
				</Button>
				{saved && (
					<span className="text-sm text-emerald-600">Changes saved.</span>
				)}
			</div>
		</div>
	);
}

// ── Playground Tab ──────────────────────────────────────────

interface SchemaProperty {
	type?: string;
	description?: string;
	enum?: string[];
	default?: unknown;
}

function PlaygroundTab({
	toolId,
	parameters,
}: {
	toolId: string;
	parameters: Record<string, unknown>;
}) {
	const properties = (parameters.properties ?? {}) as Record<
		string,
		SchemaProperty
	>;
	const required = (parameters.required ?? []) as string[];
	const propertyNames = Object.keys(properties);

	// Build initial form values from schema defaults
	const initialValues = useMemo(() => {
		const vals: Record<string, string> = {};
		for (const [key, prop] of Object.entries(properties)) {
			vals[key] = prop.default !== undefined ? String(prop.default) : "";
		}
		return vals;
	}, [properties]);

	const [formValues, setFormValues] = useState(initialValues);
	const [rawMode, setRawMode] = useState(false);
	const [rawJson, setRawJson] = useState("{}");
	const { test, result, loading, error, reset } = useTestTool();

	const handleFieldChange = (key: string, value: string) => {
		setFormValues((prev) => ({ ...prev, [key]: value }));
	};

	const buildParameters = (): Record<string, unknown> | null => {
		if (rawMode) {
			try {
				return JSON.parse(rawJson);
			} catch {
				return null;
			}
		}

		const params: Record<string, unknown> = {};
		for (const [key, value] of Object.entries(formValues)) {
			const prop = properties[key];
			if (!prop) continue;
			if (value === "" && !required.includes(key)) continue;

			// Coerce to proper type
			if (prop.type === "number" || prop.type === "integer") {
				params[key] = Number(value);
			} else if (prop.type === "boolean") {
				params[key] = value === "true";
			} else {
				params[key] = value;
			}
		}
		return params;
	};

	const handleTest = async () => {
		reset();
		const params = buildParameters();
		if (!params) return;
		await test(toolId, params);
	};

	return (
		<div className="flex flex-col gap-4">
			{/* Mode toggle */}
			<div className="flex items-center justify-between">
				<h3 className="font-medium text-sm">Test Parameters</h3>
				<Button variant="ghost" size="sm" onClick={() => setRawMode(!rawMode)}>
					{rawMode ? "Form Mode" : "Raw JSON"}
				</Button>
			</div>

			{/* Form or raw JSON */}
			{rawMode ? (
				<Textarea
					className="font-mono text-xs min-h-32"
					value={rawJson}
					onChange={(e) => setRawJson(e.target.value)}
					spellCheck={false}
					placeholder='{"key": "value"}'
				/>
			) : propertyNames.length === 0 ? (
				<p className="text-sm text-muted-foreground">
					No parameters defined. Switch to Raw JSON to pass custom input.
				</p>
			) : (
				<div className="grid gap-3">
					{propertyNames.map((key) => {
						const prop = properties[key];
						const isRequired = required.includes(key);
						return (
							<div key={key} className="flex flex-col gap-1.5">
								<Label className="text-xs">
									{key}
									{isRequired && (
										<span className="text-destructive ml-0.5">*</span>
									)}
									{prop?.type && (
										<span className="text-muted-foreground ml-1">
											({prop.type})
										</span>
									)}
								</Label>
								{prop?.description && (
									<p className="text-xs text-muted-foreground">
										{prop.description}
									</p>
								)}
								{prop?.enum ? (
									<select
										className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
										value={formValues[key] ?? ""}
										onChange={(e) => handleFieldChange(key, e.target.value)}
									>
										<option value="">Select…</option>
										{prop.enum.map((v) => (
											<option key={v} value={v}>
												{v}
											</option>
										))}
									</select>
								) : (
									<Input
										value={formValues[key] ?? ""}
										onChange={(e) => handleFieldChange(key, e.target.value)}
										placeholder={prop?.type === "number" ? "0" : ""}
									/>
								)}
							</div>
						);
					})}
				</div>
			)}

			{/* Execute button */}
			<Button onClick={handleTest} disabled={loading} className="w-fit">
				{loading ? (
					<Loader2 className="size-4 animate-spin" />
				) : (
					<Play className="size-4" />
				)}
				{loading ? "Executing…" : "Test Tool"}
			</Button>

			{/* Error */}
			{error && (
				<div className="rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive">
					{error}
				</div>
			)}

			{/* Result */}
			{result && <TestResultDisplay result={result} />}
		</div>
	);
}

// ── Test Result Display ─────────────────────────────────────

function TestResultDisplay({ result }: { result: ToolTestResult }) {
	return (
		<div className="flex flex-col gap-3">
			{/* Timing + status */}
			<div className="flex items-center gap-3">
				<Badge variant={result.error ? "destructive" : "secondary"}>
					{result.error ? "Error" : "Success"}
				</Badge>
				<span className="text-xs text-muted-foreground">
					{result.duration_ms}ms
				</span>
			</div>

			{/* Error message */}
			{result.error && (
				<div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
					{result.error}
				</div>
			)}

			{/* Response body */}
			<Card>
				<CardHeader className="pb-2">
					<CardTitle className="text-xs font-medium">Response Body</CardTitle>
				</CardHeader>
				<CardContent>
					<pre className="text-xs font-mono bg-muted p-3 rounded-md overflow-auto max-h-64">
						{typeof result.result === "string"
							? result.result
							: JSON.stringify(result.result, null, 2)}
					</pre>
				</CardContent>
			</Card>

			{/* Request / Response headers (Network Inspector) */}
			{(result.request_headers || result.response_headers) && (
				<div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
					{result.request_headers && (
						<Card>
							<CardHeader className="pb-2">
								<CardTitle className="text-xs font-medium">
									Request Headers
								</CardTitle>
							</CardHeader>
							<CardContent>
								<HeaderTable headers={result.request_headers} />
							</CardContent>
						</Card>
					)}
					{result.response_headers && (
						<Card>
							<CardHeader className="pb-2">
								<CardTitle className="text-xs font-medium">
									Response Headers
								</CardTitle>
							</CardHeader>
							<CardContent>
								<HeaderTable headers={result.response_headers} />
							</CardContent>
						</Card>
					)}
				</div>
			)}
		</div>
	);
}

function HeaderTable({ headers }: { headers: Record<string, string> }) {
	return (
		<div className="text-xs font-mono space-y-1">
			{Object.entries(headers).map(([k, v]) => (
				<div key={k} className="flex gap-2">
					<span className="text-muted-foreground shrink-0">{k}:</span>
					<span className="break-all">{v}</span>
				</div>
			))}
		</div>
	);
}
