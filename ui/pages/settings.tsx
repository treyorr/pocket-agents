/**
 * SettingsPage — manage API keys (Secrets) and LLM models.
 * Users must configure at least one secret + one model here before creating agents.
 */

import {
	Check,
	Copy,
	Cpu,
	KeyRound,
	Plus,
	Shield,
	ShieldCheck,
	Trash2,
} from "lucide-react";
import { useState } from "react";
import type {
	CreateApiKeyInput,
	CreateModelInput,
	CreateSecretInput,
} from "../../engine/shared/types";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "../components/ui/select";
import { Separator } from "../components/ui/separator";
import { Skeleton } from "../components/ui/skeleton";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "../components/ui/tabs";
import { useAgents } from "../hooks/use-agents";
import {
	useApiKeys,
	useCreateApiKey,
	useRevokeApiKey,
} from "../hooks/use-api-keys";
import { useCreateModel, useDeleteModel, useModels } from "../hooks/use-models";
import {
	useCreateSecret,
	useDeleteSecret,
	useSecrets,
} from "../hooks/use-secrets";

// ── Known providers for convenience ─────────────────────────

const PROVIDERS = [
	{ value: "openai", label: "OpenAI" },
	{ value: "anthropic", label: "Anthropic" },
	{ value: "groq", label: "Groq" },
	{ value: "together", label: "Together AI" },
	{ value: "ollama", label: "Ollama (local)" },
	{ value: "google", label: "Google Gemini" },
] as const;

// ── Helpers ─────────────────────────────────────────────────

function formatDate(ms: number): string {
	return new Date(ms).toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
}

// ── Page ────────────────────────────────────────────────────

export function SettingsPage() {
	return (
		<div className="flex flex-col gap-6">
			<div>
				<h1 className="text-2xl font-bold tracking-tight">Settings</h1>
				<p className="text-muted-foreground text-sm mt-1">
					Manage API keys and LLM model configurations.
				</p>
			</div>

			<Tabs defaultValue="secrets" className="w-full">
				<TabsList>
					<TabsTrigger value="secrets" className="gap-1.5">
						<KeyRound className="size-3.5" />
						Provider Keys
					</TabsTrigger>
					<TabsTrigger value="auth-keys" className="gap-1.5">
						<Shield className="size-3.5" />
						Auth Keys
					</TabsTrigger>
					<TabsTrigger value="models" className="gap-1.5">
						<Cpu className="size-3.5" />
						Models
					</TabsTrigger>
				</TabsList>

				<TabsContent value="secrets" className="mt-4">
					<SecretsTab />
				</TabsContent>

				<TabsContent value="auth-keys" className="mt-4">
					<AuthKeysTab />
				</TabsContent>

				<TabsContent value="models" className="mt-4">
					<ModelsTab />
				</TabsContent>
			</Tabs>
		</div>
	);
}

// ── Secrets Tab ─────────────────────────────────────────────

function SecretsTab() {
	const { secrets, loading, error, refresh } = useSecrets();
	const { create, loading: creating } = useCreateSecret();
	const { remove, error: deleteError } = useDeleteSecret();
	const [dialogOpen, setDialogOpen] = useState(false);

	// Form state
	const [name, setName] = useState("");
	const [value, setValue] = useState("");
	const [description, setDescription] = useState("");

	const resetForm = () => {
		setName("");
		setValue("");
		setDescription("");
	};

	const handleCreate = async () => {
		const input: CreateSecretInput = {
			name: name.trim(),
			value: value.trim(),
			description: description.trim() || undefined,
		};
		const result = await create(input);
		if (result) {
			setDialogOpen(false);
			resetForm();
			refresh();
		}
	};

	const handleDelete = async (id: string) => {
		const ok = await remove(id);
		if (ok) refresh();
	};

	return (
		<div className="flex flex-col gap-4">
			<div className="flex items-center justify-between">
				<div>
					<h2 className="text-lg font-semibold">API Keys</h2>
					<p className="text-muted-foreground text-sm">
						Encrypted API keys for LLM providers. Values are never shown after
						creation.
					</p>
				</div>
				<Button onClick={() => setDialogOpen(true)} size="sm">
					<Plus className="size-4" />
					Add API Key
				</Button>
			</div>

			{loading && (
				<div className="flex flex-col gap-3">
					<Skeleton className="h-16 rounded-lg" />
					<Skeleton className="h-16 rounded-lg" />
				</div>
			)}

			{error && (
				<div className="rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive">
					{error}
				</div>
			)}

			{deleteError && (
				<div className="rounded-lg border border-amber-500/50 bg-amber-50 dark:bg-amber-950/20 p-3 text-sm text-amber-700 dark:text-amber-400">
					⚠️ {deleteError}
				</div>
			)}

			{!loading && !error && secrets.length === 0 && (
				<Card>
					<CardContent className="flex flex-col items-center gap-3 py-10">
						<ShieldCheck className="size-8 text-muted-foreground" />
						<div className="text-center">
							<p className="font-medium">No API keys yet</p>
							<p className="text-muted-foreground text-sm mt-1">
								Add your first API key to start using LLM providers.
							</p>
						</div>
						<Button
							onClick={() => setDialogOpen(true)}
							variant="outline"
							size="sm"
						>
							<Plus className="size-4" />
							Add API Key
						</Button>
					</CardContent>
				</Card>
			)}

			{!loading &&
				secrets.map((secret) => (
					<Card key={secret.id}>
						<CardHeader className="py-4">
							<div className="flex items-center justify-between">
								<div className="flex items-center gap-3">
									<div className="flex size-8 items-center justify-center rounded-md bg-primary/10">
										<KeyRound className="size-4 text-primary" />
									</div>
									<div>
										<CardTitle className="text-sm">{secret.name}</CardTitle>
										{secret.description && (
											<CardDescription className="text-xs">
												{secret.description}
											</CardDescription>
										)}
									</div>
								</div>
								<div className="flex items-center gap-3">
									<span className="text-xs text-muted-foreground">
										{formatDate(secret.created_at)}
									</span>
									<Button
										variant="ghost"
										size="icon-xs"
										onClick={() => handleDelete(secret.id)}
									>
										<Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
									</Button>
								</div>
							</div>
						</CardHeader>
					</Card>
				))}

			{/* Add Secret Dialog */}
			<Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Add API Key</DialogTitle>
						<DialogDescription>
							Your key is encrypted at rest using AES-256 and never exposed via
							the API.
						</DialogDescription>
					</DialogHeader>
					<div className="flex flex-col gap-4">
						<div className="flex flex-col gap-2">
							<Label htmlFor="secret-name">Name</Label>
							<Input
								id="secret-name"
								placeholder="e.g. openai_prod"
								value={name}
								onChange={(e) => setName(e.target.value)}
							/>
							<p className="text-xs text-muted-foreground">
								A unique identifier for this key.
							</p>
						</div>
						<div className="flex flex-col gap-2">
							<Label htmlFor="secret-value">API Key</Label>
							<Input
								id="secret-value"
								type="password"
								placeholder="sk-..."
								value={value}
								onChange={(e) => setValue(e.target.value)}
							/>
						</div>
						<div className="flex flex-col gap-2">
							<Label htmlFor="secret-desc">Description (optional)</Label>
							<Input
								id="secret-desc"
								placeholder="Production OpenAI key"
								value={description}
								onChange={(e) => setDescription(e.target.value)}
							/>
						</div>
					</div>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => {
								setDialogOpen(false);
								resetForm();
							}}
						>
							Cancel
						</Button>
						<Button
							onClick={handleCreate}
							disabled={!name.trim() || !value.trim() || creating}
						>
							{creating ? "Saving…" : "Save Key"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}

// ── Auth Keys Tab (Admin/Client API Keys) ───────────────────

function AuthKeysTab() {
	const { keys, loading, error, refresh } = useApiKeys();
	const { create, loading: creating } = useCreateApiKey();
	const { revoke } = useRevokeApiKey();
	const { agents } = useAgents();
	const [dialogOpen, setDialogOpen] = useState(false);
	const [copiedKey, setCopiedKey] = useState<string | null>(null);
	const [createdRawKey, setCreatedRawKey] = useState<string | null>(null);

	// Form state
	const [keyName, setKeyName] = useState("");
	const [keyScope, setKeyScope] = useState<"admin" | "client">("admin");
	const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);

	const resetForm = () => {
		setKeyName("");
		setKeyScope("admin");
		setSelectedAgentIds([]);
		setCreatedRawKey(null);
	};

	const handleCreate = async () => {
		const input: CreateApiKeyInput = {
			name: keyName.trim(),
			scope: keyScope,
			agent_ids: keyScope === "client" ? selectedAgentIds : undefined,
		};
		const result = await create(input);
		if (result) {
			// Show the raw key to copy
			setCreatedRawKey(result.raw_key);
			refresh();
		}
	};

	const handleRevoke = async (id: string) => {
		const ok = await revoke(id);
		if (ok) refresh();
	};

	const handleCopy = async (text: string) => {
		try {
			await navigator.clipboard.writeText(text);
			setCopiedKey(text);
			setTimeout(() => setCopiedKey(null), 2000);
		} catch {
			// Fallback
		}
	};

	const toggleAgentId = (agentId: string) => {
		setSelectedAgentIds((prev) =>
			prev.includes(agentId)
				? prev.filter((id) => id !== agentId)
				: [...prev, agentId],
		);
	};

	return (
		<div className="flex flex-col gap-4">
			<div className="flex items-center justify-between">
				<div>
					<h2 className="text-lg font-semibold">Authentication Keys</h2>
					<p className="text-muted-foreground text-sm">
						Admin keys for full dashboard access, client keys for scoped agent
						runs.
					</p>
				</div>
				<Button
					onClick={() => {
						resetForm();
						setDialogOpen(true);
					}}
					size="sm"
				>
					<Plus className="size-4" />
					Create Key
				</Button>
			</div>

			{loading && (
				<div className="flex flex-col gap-3">
					<Skeleton className="h-16 rounded-lg" />
					<Skeleton className="h-16 rounded-lg" />
				</div>
			)}

			{error && (
				<div className="rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive">
					{error}
				</div>
			)}

			{!loading && !error && keys.length === 0 && (
				<Card>
					<CardContent className="flex flex-col items-center gap-3 py-10">
						<Shield className="size-8 text-muted-foreground" />
						<div className="text-center">
							<p className="font-medium">No authentication keys</p>
							<p className="text-muted-foreground text-sm mt-1">
								In dev mode, all routes are open. Create keys for production
								use.
							</p>
						</div>
						<Button
							onClick={() => {
								resetForm();
								setDialogOpen(true);
							}}
							variant="outline"
							size="sm"
						>
							<Plus className="size-4" />
							Create Key
						</Button>
					</CardContent>
				</Card>
			)}

			{!loading &&
				keys.map((key) => (
					<Card key={key.id}>
						<CardHeader className="py-4">
							<div className="flex items-center justify-between">
								<div className="flex items-center gap-3">
									<div className="flex size-8 items-center justify-center rounded-md bg-primary/10">
										<Shield className="size-4 text-primary" />
									</div>
									<div>
										<CardTitle className="text-sm">{key.name}</CardTitle>
										<div className="flex items-center gap-2 mt-0.5">
											<Badge
												variant={
													key.scope === "admin" ? "default" : "secondary"
												}
												className="text-xs capitalize"
											>
												{key.scope}
											</Badge>
											<span className="text-xs text-muted-foreground font-mono">
												{key.key_prefix}…
											</span>
											{key.agent_ids && key.agent_ids.length > 0 && (
												<span className="text-xs text-muted-foreground">
													{key.agent_ids.length} agent
													{key.agent_ids.length !== 1 ? "s" : ""}
												</span>
											)}
										</div>
									</div>
								</div>
								<div className="flex items-center gap-3">
									{key.last_used_at && (
										<span className="text-xs text-muted-foreground">
											Last used {formatDate(key.last_used_at)}
										</span>
									)}
									<span className="text-xs text-muted-foreground">
										{formatDate(key.created_at)}
									</span>
									<Button
										variant="ghost"
										size="icon-xs"
										onClick={() => handleRevoke(key.id)}
									>
										<Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
									</Button>
								</div>
							</div>
						</CardHeader>
					</Card>
				))}

			{/* Create Key Dialog */}
			<Dialog
				open={dialogOpen}
				onOpenChange={(open) => {
					setDialogOpen(open);
					if (!open) resetForm();
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{createdRawKey ? "Key Created" : "Create Authentication Key"}
						</DialogTitle>
						<DialogDescription>
							{createdRawKey
								? "Copy your key now. It will not be shown again."
								: "Create an admin or client-scoped API key."}
						</DialogDescription>
					</DialogHeader>

					{createdRawKey ? (
						<div className="flex flex-col gap-4">
							<div className="rounded-lg border bg-muted/50 p-4">
								<div className="flex items-center justify-between gap-2">
									<code className="text-sm font-mono break-all flex-1">
										{createdRawKey}
									</code>
									<Button
										variant="outline"
										size="sm"
										onClick={() => handleCopy(createdRawKey)}
									>
										{copiedKey === createdRawKey ? (
											<>
												<Check className="size-3.5" />
												Copied
											</>
										) : (
											<>
												<Copy className="size-3.5" />
												Copy
											</>
										)}
									</Button>
								</div>
							</div>
							<p className="text-xs text-amber-600 dark:text-amber-400">
								⚠️ This key is shown only once. Store it securely.
							</p>
							<DialogFooter>
								<Button
									onClick={() => {
										setDialogOpen(false);
										resetForm();
									}}
								>
									Done
								</Button>
							</DialogFooter>
						</div>
					) : (
						<>
							<div className="flex flex-col gap-4">
								<div className="flex flex-col gap-2">
									<Label htmlFor="key-name">Name</Label>
									<Input
										id="key-name"
										placeholder="e.g. dashboard_admin, support_bot_client"
										value={keyName}
										onChange={(e) => setKeyName(e.target.value)}
									/>
								</div>
								<div className="flex flex-col gap-2">
									<Label htmlFor="key-scope">Scope</Label>
									<Select
										value={keyScope}
										onValueChange={(v) => setKeyScope(v as "admin" | "client")}
									>
										<SelectTrigger id="key-scope">
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="admin">
												Admin — Full dashboard access
											</SelectItem>
											<SelectItem value="client">
												Client — Scoped agent access only
											</SelectItem>
										</SelectContent>
									</Select>
									<p className="text-xs text-muted-foreground">
										{keyScope === "admin"
											? "Admin keys can create/edit/delete agents, tools, models, and other keys."
											: "Client keys can only run specific agents you select below."}
									</p>
								</div>

								{keyScope === "client" && (
									<div className="flex flex-col gap-2">
										<Label>Allowed Agents</Label>
										{agents.length === 0 ? (
											<p className="text-sm text-muted-foreground">
												No agents created yet. Create an agent first.
											</p>
										) : (
											<div className="flex flex-col gap-2 max-h-48 overflow-y-auto rounded-md border p-2">
												{agents.map((agent) => (
													<label
														key={agent.id}
														className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted/50 p-1.5 rounded"
													>
														<input
															type="checkbox"
															checked={selectedAgentIds.includes(agent.id)}
															onChange={() => toggleAgentId(agent.id)}
															className="rounded"
														/>
														{agent.name}
														<span className="text-xs text-muted-foreground ml-auto font-mono">
															{agent.id.slice(0, 12)}…
														</span>
													</label>
												))}
											</div>
										)}
									</div>
								)}
							</div>
							<DialogFooter>
								<Button
									variant="outline"
									onClick={() => {
										setDialogOpen(false);
										resetForm();
									}}
								>
									Cancel
								</Button>
								<Button
									onClick={handleCreate}
									disabled={!keyName.trim() || creating}
								>
									{creating ? "Creating…" : "Create Key"}
								</Button>
							</DialogFooter>
						</>
					)}
				</DialogContent>
			</Dialog>
		</div>
	);
}

// ── Models Tab ──────────────────────────────────────────────

function ModelsTab() {
	const { models, loading, error, refresh } = useModels();
	const { create, loading: creating } = useCreateModel();
	const { remove } = useDeleteModel();
	const { secrets } = useSecrets();
	const [dialogOpen, setDialogOpen] = useState(false);

	// Form state
	const [name, setName] = useState("");
	const [provider, setProvider] = useState("");
	const [type, setType] = useState<"chat" | "embedding">("chat");
	const [secretId, setSecretId] = useState("");
	const [baseUrl, setBaseUrl] = useState("");
	const [apiVersion, setApiVersion] = useState("");

	const resetForm = () => {
		setName("");
		setProvider("");
		setType("chat");
		setSecretId("");
		setBaseUrl("");
		setApiVersion("");
	};

	const handleCreate = async () => {
		const input: CreateModelInput = {
			name: name.trim(),
			provider: provider.trim(),
			type,
			secret_id: secretId && secretId !== "__none__" ? secretId : undefined,
			config:
				baseUrl.trim() || apiVersion.trim()
					? {
							base_url: baseUrl.trim() || undefined,
							api_version: apiVersion.trim() || undefined,
						}
					: undefined,
		};
		const result = await create(input);
		if (result) {
			setDialogOpen(false);
			resetForm();
			refresh();
		}
	};

	const handleDelete = async (id: string) => {
		const ok = await remove(id);
		if (ok) refresh();
	};

	return (
		<div className="flex flex-col gap-4">
			<div className="flex items-center justify-between">
				<div>
					<h2 className="text-lg font-semibold">Models</h2>
					<p className="text-muted-foreground text-sm">
						Registered LLM models that your agents can use.
					</p>
				</div>
				<Button onClick={() => setDialogOpen(true)} size="sm">
					<Plus className="size-4" />
					Add Model
				</Button>
			</div>

			{loading && (
				<div className="flex flex-col gap-3">
					<Skeleton className="h-16 rounded-lg" />
					<Skeleton className="h-16 rounded-lg" />
				</div>
			)}

			{error && (
				<div className="rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive">
					{error}
				</div>
			)}

			{!loading && !error && models.length === 0 && (
				<Card>
					<CardContent className="flex flex-col items-center gap-3 py-10">
						<Cpu className="size-8 text-muted-foreground" />
						<div className="text-center">
							<p className="font-medium">No models configured</p>
							<p className="text-muted-foreground text-sm mt-1">
								Add an LLM model to use with your agents.
								{secrets.length === 0 && " You should add an API key first."}
							</p>
						</div>
						<Button
							onClick={() => setDialogOpen(true)}
							variant="outline"
							size="sm"
						>
							<Plus className="size-4" />
							Add Model
						</Button>
					</CardContent>
				</Card>
			)}

			{!loading &&
				models.map((model) => {
					const linkedSecret = secrets.find((s) => s.id === model.secret_id);
					const requiresKey = model.provider !== "ollama";
					const missingKey = requiresKey && !model.secret_id;
					let modelConfig: { base_url?: string; api_version?: string } | null =
						null;
					try {
						modelConfig = model.config_json
							? (JSON.parse(model.config_json) as {
									base_url?: string;
									api_version?: string;
								})
							: null;
					} catch {
						modelConfig = null;
					}
					return (
						<Card key={model.id}>
							<CardHeader className="py-4">
								<div className="flex items-center justify-between">
									<div className="flex items-center gap-3">
										<div className="flex size-8 items-center justify-center rounded-md bg-primary/10">
											<Cpu className="size-4 text-primary" />
										</div>
										<div className="flex flex-col gap-0.5">
											<CardTitle className="text-sm">{model.name}</CardTitle>
											<div className="flex items-center gap-2 flex-wrap">
												<Badge variant="outline" className="text-xs capitalize">
													{model.provider}
												</Badge>
												<Badge variant="secondary" className="text-xs">
													{model.type}
												</Badge>
												{modelConfig?.base_url && (
													<Badge variant="outline" className="text-xs">
														Custom Endpoint
													</Badge>
												)}
												{missingKey && (
													<Badge variant="destructive" className="text-xs">
														Missing API key
													</Badge>
												)}
												{linkedSecret && (
													<span className="flex items-center gap-1 text-xs text-muted-foreground">
														<KeyRound className="size-3" />
														{linkedSecret.name}
													</span>
												)}
											</div>
											{modelConfig?.api_version && (
												<p className="text-xs text-muted-foreground">
													API Version: {modelConfig.api_version}
												</p>
											)}
										</div>
									</div>
									<div className="flex items-center gap-3">
										<span className="text-xs text-muted-foreground">
											{formatDate(model.created_at)}
										</span>
										<Button
											variant="ghost"
											size="icon-xs"
											onClick={() => handleDelete(model.id)}
										>
											<Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
										</Button>
									</div>
								</div>
							</CardHeader>
						</Card>
					);
				})}

			{/* Add Model Dialog */}
			<Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Add Model</DialogTitle>
						<DialogDescription>
							Register an LLM model for use by agents.
						</DialogDescription>
					</DialogHeader>
					<div className="flex flex-col gap-4">
						<div className="flex flex-col gap-2">
							<Label htmlFor="model-provider">Provider</Label>
							<Select value={provider} onValueChange={setProvider}>
								<SelectTrigger id="model-provider">
									<SelectValue placeholder="Select provider…" />
								</SelectTrigger>
								<SelectContent>
									{PROVIDERS.map((p) => (
										<SelectItem key={p.value} value={p.value}>
											{p.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>

						<div className="flex flex-col gap-2">
							<Label htmlFor="model-name">Model Name</Label>
							<Input
								id="model-name"
								placeholder={
									provider === "anthropic"
										? "claude-sonnet-4-20250514"
										: provider === "groq"
											? "llama-3.3-70b-versatile"
											: provider === "google"
												? "gemini-1.5-flash"
												: "gpt-4.1"
								}
								value={name}
								onChange={(e) => setName(e.target.value)}
							/>
							<p className="text-xs text-muted-foreground">
								The exact model identifier as accepted by the provider's API.
							</p>
						</div>

						<div className="flex flex-col gap-2">
							<Label htmlFor="model-type">Type</Label>
							<Select
								value={type}
								onValueChange={(v) => setType(v as "chat" | "embedding")}
							>
								<SelectTrigger id="model-type">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="chat">Chat</SelectItem>
									<SelectItem value="embedding">Embedding</SelectItem>
								</SelectContent>
							</Select>
						</div>

						<Separator />

						<div className="flex flex-col gap-2">
							<Label htmlFor="model-secret">API Key (optional)</Label>
							<Select value={secretId} onValueChange={setSecretId}>
								<SelectTrigger id="model-secret">
									<SelectValue placeholder="No key (e.g. Ollama)" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="__none__">No key</SelectItem>
									{secrets.map((s) => (
										<SelectItem key={s.id} value={s.id}>
											{s.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<p className="text-xs text-muted-foreground">
								Link an API key to authenticate requests.
								{secrets.length === 0 && " Add one in the API Keys tab first."}
							</p>
						</div>

						<Separator />

						<div className="flex flex-col gap-2">
							<Label htmlFor="model-base-url">Base URL (optional)</Label>
							<Input
								id="model-base-url"
								placeholder="https://api.openai.com/v1"
								value={baseUrl}
								onChange={(e) => setBaseUrl(e.target.value)}
							/>
							<p className="text-xs text-muted-foreground">
								Override the provider endpoint (Azure, proxies, local gateways).
							</p>
						</div>

						<div className="flex flex-col gap-2">
							<Label htmlFor="model-api-version">API Version (optional)</Label>
							<Input
								id="model-api-version"
								placeholder="2024-10-21"
								value={apiVersion}
								onChange={(e) => setApiVersion(e.target.value)}
							/>
							<p className="text-xs text-muted-foreground">
								Used by Azure OpenAI and compatible gateways.
							</p>
						</div>
					</div>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => {
								setDialogOpen(false);
								resetForm();
							}}
						>
							Cancel
						</Button>
						<Button
							onClick={handleCreate}
							disabled={!name.trim() || !provider.trim() || creating}
						>
							{creating ? "Saving…" : "Add Model"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
