/**
 * CreateToolDialog — modal for creating a new tool.
 * Collects name, description, type, config, parameters JSON, requires_approval.
 */

import { Wrench } from "lucide-react";
import { useState } from "react";
import type { CreateToolInput, ToolType } from "../../../engine/shared/types";
import { Button } from "../ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "../ui/select";
import { Textarea } from "../ui/textarea";

interface CreateToolDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSubmit: (input: CreateToolInput) => Promise<void>;
	submitting?: boolean;
}

const DEFAULT_PARAMETERS = JSON.stringify(
	{
		type: "object",
		properties: {
			query: { type: "string", description: "The search query" },
		},
		required: ["query"],
	},
	null,
	2,
);

const DEFAULT_HTTP_CONFIG = JSON.stringify(
	{
		url: "https://api.example.com/endpoint",
		method: "GET",
		headers: {},
		timeout_ms: 30000,
	},
	null,
	2,
);

export function CreateToolDialog({
	open,
	onOpenChange,
	onSubmit,
	submitting = false,
}: CreateToolDialogProps) {
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [type, setType] = useState<ToolType>("http");
	const [parametersStr, setParametersStr] = useState(DEFAULT_PARAMETERS);
	const [configStr, setConfigStr] = useState(DEFAULT_HTTP_CONFIG);
	const [requiresApproval, setRequiresApproval] = useState(false);
	const [jsonError, setJsonError] = useState<string | null>(null);

	const resetForm = () => {
		setName("");
		setDescription("");
		setType("http");
		setParametersStr(DEFAULT_PARAMETERS);
		setConfigStr(DEFAULT_HTTP_CONFIG);
		setRequiresApproval(false);
		setJsonError(null);
	};

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setJsonError(null);

		let parameters: Record<string, unknown>;
		let config: Record<string, unknown>;
		try {
			parameters = JSON.parse(parametersStr);
		} catch {
			setJsonError("Invalid JSON in parameters field");
			return;
		}
		try {
			config = JSON.parse(configStr);
		} catch {
			setJsonError("Invalid JSON in config field");
			return;
		}

		await onSubmit({
			name: name.trim(),
			description: description.trim(),
			parameters,
			type,
			config: config as unknown as CreateToolInput["config"],
			requires_approval: requiresApproval,
		});
		resetForm();
	};

	const canSubmit =
		name.trim().length > 0 &&
		description.trim().length > 0 &&
		parametersStr.trim().length > 0 &&
		configStr.trim().length > 0 &&
		!submitting;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<Wrench className="size-5" />
						Create Tool
					</DialogTitle>
					<DialogDescription>
						Register an HTTP webhook or internal tool that agents can call.
					</DialogDescription>
				</DialogHeader>

				<form onSubmit={handleSubmit} className="flex flex-col gap-4">
					{/* Name */}
					<div className="flex flex-col gap-2">
						<Label htmlFor="tool-name">
							Name <span className="text-destructive">*</span>
						</Label>
						<Input
							id="tool-name"
							placeholder="e.g. get_user"
							value={name}
							onChange={(e) => setName(e.target.value)}
							autoFocus
						/>
					</div>

					{/* Description */}
					<div className="flex flex-col gap-2">
						<Label htmlFor="tool-description">
							Description <span className="text-destructive">*</span>
						</Label>
						<Textarea
							id="tool-description"
							placeholder="What does this tool do? This is shown to the LLM."
							value={description}
							onChange={(e) => setDescription(e.target.value)}
							className="min-h-16"
						/>
					</div>

					{/* Type */}
					<div className="flex flex-col gap-2">
						<Label>
							Type <span className="text-destructive">*</span>
						</Label>
						<Select value={type} onValueChange={(v) => setType(v as ToolType)}>
							<SelectTrigger>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="http">HTTP (Webhook)</SelectItem>
								<SelectItem value="internal">Internal</SelectItem>
							</SelectContent>
						</Select>
					</div>

					{/* Parameters JSON */}
					<div className="flex flex-col gap-2">
						<Label htmlFor="tool-parameters">
							Parameters (JSON Schema){" "}
							<span className="text-destructive">*</span>
						</Label>
						<Textarea
							id="tool-parameters"
							className="min-h-28 font-mono text-xs"
							value={parametersStr}
							onChange={(e) => setParametersStr(e.target.value)}
							spellCheck={false}
						/>
					</div>

					{/* Config JSON */}
					<div className="flex flex-col gap-2">
						<Label htmlFor="tool-config">
							Config (JSON) <span className="text-destructive">*</span>
						</Label>
						<Textarea
							id="tool-config"
							className="min-h-28 font-mono text-xs"
							value={configStr}
							onChange={(e) => setConfigStr(e.target.value)}
							spellCheck={false}
						/>
						<p className="text-xs text-muted-foreground">
							For HTTP tools: url, method, headers (use{" "}
							{/* biome-ignore lint: suspicious/noTemplateCurlyInString */}{" "}
							<code className="bg-muted px-1 rounded">{"${secrets.name}"}</code>{" "}
							for secret injection), timeout_ms.
						</p>
					</div>

					{/* Requires Approval */}
					<div className="flex items-center gap-2">
						<input
							type="checkbox"
							id="tool-approval"
							checked={requiresApproval}
							onChange={(e) => setRequiresApproval(e.target.checked)}
							className="size-4"
						/>
						<Label htmlFor="tool-approval" className="text-sm cursor-pointer">
							Requires human approval before execution (HITL)
						</Label>
					</div>

					{/* JSON error */}
					{jsonError && <p className="text-sm text-destructive">{jsonError}</p>}

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={!canSubmit}>
							{submitting ? "Creating…" : "Create Tool"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
