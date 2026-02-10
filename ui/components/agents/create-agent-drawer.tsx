/**
 * CreateAgentDrawer — right-side sheet for creating a new agent.
 * Collects name, description, chat model (select), and optional config.
 */

import { Link } from "@tanstack/react-router";
import { Bot } from "lucide-react";
import { useState } from "react";
import type {
	AgentConfig,
	CreateAgentInput,
} from "../../../engine/shared/types";
import { useCollections } from "../../hooks/use-collections";
import { useModels } from "../../hooks/use-models";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { ScrollArea } from "../ui/scroll-area";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "../ui/select";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "../ui/sheet";
import { Textarea } from "../ui/textarea";

interface CreateAgentDrawerProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSubmit: (input: CreateAgentInput) => Promise<void>;
	submitting?: boolean;
}

export function CreateAgentDrawer({
	open,
	onOpenChange,
	onSubmit,
	submitting = false,
}: CreateAgentDrawerProps) {
	const { chatModels, loading: modelsLoading } = useModels();
	const { collections, loading: collectionsLoading } = useCollections();

	// Form state
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [chatModelId, setChatModelId] = useState("");
	const [systemPrompt, setSystemPrompt] = useState("");
	const [temperature, setTemperature] = useState("0.7");
	const [maxTokens, setMaxTokens] = useState("");
	const [topP, setTopP] = useState("");
	const [collectionId, setCollectionId] = useState("__none__");

	const resetForm = () => {
		setName("");
		setDescription("");
		setChatModelId("");
		setSystemPrompt("");
		setTemperature("0.7");
		setMaxTokens("");
		setTopP("");
		setCollectionId("__none__");
	};

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();

		const config: AgentConfig = {};
		if (systemPrompt.trim()) config.system_prompt = systemPrompt.trim();
		if (temperature) config.temperature = Number.parseFloat(temperature);
		if (maxTokens) config.max_tokens = Number.parseInt(maxTokens, 10);
		const topPVal = topP ? Number.parseFloat(topP) : undefined;
		if (topPVal !== undefined && !Number.isNaN(topPVal)) config.top_p = topPVal;

		const input: CreateAgentInput = {
			name: name.trim(),
			description: description.trim() || undefined,
			chat_model_id: chatModelId,
			knowledge_collection_id:
				collectionId === "__none__" ? undefined : collectionId,
			config: Object.keys(config).length > 0 ? config : undefined,
		};

		await onSubmit(input);
		resetForm();
	};

	const canSubmit = name.trim().length > 0 && chatModelId.length > 0;

	// Group models by provider for the select dropdown
	const modelsByProvider = chatModels.reduce<Record<string, typeof chatModels>>(
		(acc, model) => {
			const provider = model.provider;
			if (!acc[provider]) acc[provider] = [];
			acc[provider].push(model);
			return acc;
		},
		{},
	);

	return (
		<Sheet open={open} onOpenChange={onOpenChange}>
			<SheetContent side="right" className="w-full sm:max-w-lg">
				<SheetHeader>
					<SheetTitle className="flex items-center gap-2">
						<Bot className="size-5" />
						Create Agent
					</SheetTitle>
					<SheetDescription>
						Configure a new AI agent. You'll need at least one chat model
						registered in <Link to="/settings">Settings</Link> first.
					</SheetDescription>
				</SheetHeader>

				<ScrollArea className="flex-1 px-4">
					<form
						id="create-agent-form"
						onSubmit={handleSubmit}
						className="flex flex-col gap-5 pb-4"
					>
						{/* Name */}
						<div className="flex flex-col gap-2">
							<Label htmlFor="agent-name">
								Name <span className="text-destructive">*</span>
							</Label>
							<Input
								id="agent-name"
								placeholder="e.g. Support Assistant"
								value={name}
								onChange={(e) => setName(e.target.value)}
								autoFocus
							/>
						</div>

						{/* Description */}
						<div className="flex flex-col gap-2">
							<Label htmlFor="agent-description">Description</Label>
							<Textarea
								id="agent-description"
								placeholder="What does this agent do?"
								value={description}
								onChange={(e) => setDescription(e.target.value)}
								className="min-h-20"
							/>
						</div>

						{/* Chat Model Selection */}
						<div className="flex flex-col gap-2">
							<Label htmlFor="agent-model">
								Chat Model <span className="text-destructive">*</span>
							</Label>
							{modelsLoading ? (
								<div className="text-muted-foreground text-sm">
									Loading models…
								</div>
							) : chatModels.length === 0 ? (
								<div className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
									No chat models available. Add a model and API key in{" "}
									<span className="font-medium text-foreground">Settings</span>{" "}
									first.
								</div>
							) : (
								<Select value={chatModelId} onValueChange={setChatModelId}>
									<SelectTrigger id="agent-model">
										<SelectValue placeholder="Select a model…" />
									</SelectTrigger>
									<SelectContent>
										{Object.entries(modelsByProvider).map(
											([provider, models]) => (
												<SelectGroup key={provider}>
													<SelectLabel className="capitalize">
														{provider}
													</SelectLabel>
													{models.map((model) => (
														<SelectItem key={model.id} value={model.id}>
															{model.name}
														</SelectItem>
													))}
												</SelectGroup>
											),
										)}
									</SelectContent>
								</Select>
							)}
						</div>

						{/* System Prompt */}
						<div className="flex flex-col gap-2">
							<Label htmlFor="agent-system-prompt">System Prompt</Label>
							<Textarea
								id="agent-system-prompt"
								placeholder="You are a helpful assistant that…"
								value={systemPrompt}
								onChange={(e) => setSystemPrompt(e.target.value)}
								className="min-h-28"
							/>
							<p className="text-xs text-muted-foreground">
								The master prompt that defines the agent's personality and
								behavior.
							</p>
						</div>

						{/* Temperature */}
						<div className="grid grid-cols-2 gap-4">
							<div className="flex flex-col gap-2">
								<Label htmlFor="agent-temperature">Temperature</Label>
								<Input
									id="agent-temperature"
									type="number"
									min="0"
									max="2"
									step="0.1"
									placeholder="0.7"
									value={temperature}
									onChange={(e) => setTemperature(e.target.value)}
								/>
								<p className="text-xs text-muted-foreground">
									0 = deterministic, 2 = creative
								</p>
							</div>

							{/* Max Tokens */}
							<div className="flex flex-col gap-2">
								<Label htmlFor="agent-max-tokens">Max Tokens</Label>
								<Input
									id="agent-max-tokens"
									type="number"
									min="1"
									step="1"
									placeholder="4096"
									value={maxTokens}
									onChange={(e) => setMaxTokens(e.target.value)}
								/>
								<p className="text-xs text-muted-foreground">
									Limit response length
								</p>
							</div>
						</div>

						{/* Top P */}
						<div className="flex flex-col gap-2">
							<Label htmlFor="agent-top-p">Top P</Label>
							<Input
								id="agent-top-p"
								type="number"
								min="0"
								max="1"
								step="0.1"
								placeholder="1.0"
								value={topP}
								onChange={(e) => setTopP(e.target.value)}
							/>
							<p className="text-xs text-muted-foreground">
								Nucleus sampling — smaller values narrow token selection
							</p>
						</div>

						{/* Knowledge Collection */}
						<div className="flex flex-col gap-2">
							<Label htmlFor="agent-collection">Knowledge Collection</Label>
							{collectionsLoading ? (
								<div className="text-muted-foreground text-sm">
									Loading collections…
								</div>
							) : (
								<Select
									value={collectionId}
									onValueChange={setCollectionId}
								>
									<SelectTrigger id="agent-collection">
										<SelectValue placeholder="None" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="__none__">None</SelectItem>
										{collections.map((c) => (
											<SelectItem key={c.id} value={c.id}>
												{c.name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							)}
							<p className="text-xs text-muted-foreground">
								Optional — attach a collection for RAG-based knowledge
							</p>
						</div>
					</form>
				</ScrollArea>

				<SheetFooter>
					<Button
						type="submit"
						form="create-agent-form"
						disabled={!canSubmit || submitting}
						className="w-full"
					>
						{submitting ? "Creating…" : "Create Agent"}
					</Button>
				</SheetFooter>
			</SheetContent>
		</Sheet >
	);
}
