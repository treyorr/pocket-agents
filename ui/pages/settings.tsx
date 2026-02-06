/**
 * SettingsPage — manage API keys (Secrets) and LLM models.
 * Users must configure at least one secret + one model here before creating agents.
 */

import { Cpu, KeyRound, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import type {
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
						API Keys
					</TabsTrigger>
					<TabsTrigger value="models" className="gap-1.5">
						<Cpu className="size-3.5" />
						Models
					</TabsTrigger>
				</TabsList>

				<TabsContent value="secrets" className="mt-4">
					<SecretsTab />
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
	const { remove } = useDeleteSecret();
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
