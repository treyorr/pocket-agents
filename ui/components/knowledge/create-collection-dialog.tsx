/**
 * CreateCollectionDialog — modal for creating a new knowledge collection.
 * Collects name, description, and embedding model.
 */

import { BookOpen } from "lucide-react";
import { useState } from "react";
import type { CreateCollectionInput } from "../../../engine/shared/types";
import { useModels } from "../../hooks/use-models";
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
import { Link } from "@tanstack/react-router";

interface CreateCollectionDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSubmit: (input: CreateCollectionInput) => Promise<void>;
	submitting?: boolean;
}

export function CreateCollectionDialog({
	open,
	onOpenChange,
	onSubmit,
	submitting = false,
}: CreateCollectionDialogProps) {
	const { models } = useModels();
	const embeddingModels = models.filter((m) => m.type === "embedding");

	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [embeddingModelId, setEmbeddingModelId] = useState("");

	const resetForm = () => {
		setName("");
		setDescription("");
		setEmbeddingModelId("");
	};

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		await onSubmit({
			name: name.trim(),
			description: description.trim() || undefined,
			embedding_model_id: embeddingModelId,
		});
		resetForm();
	};

	const canSubmit =
		name.trim().length > 0 && embeddingModelId.length > 0 && !submitting;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<BookOpen className="size-5" />
						Create Collection
					</DialogTitle>
					<DialogDescription>
						A collection stores documents and their embeddings for RAG search.
						You need an{" "}
						<Link to="/settings" className="underline">
							embedding model
						</Link>{" "}
						first.
					</DialogDescription>
				</DialogHeader>

				<form onSubmit={handleSubmit} className="flex flex-col gap-4">
					{/* Name */}
					<div className="flex flex-col gap-2">
						<Label htmlFor="collection-name">
							Name <span className="text-destructive">*</span>
						</Label>
						<Input
							id="collection-name"
							placeholder="e.g. support_docs"
							value={name}
							onChange={(e) => setName(e.target.value)}
							autoFocus
						/>
					</div>

					{/* Description */}
					<div className="flex flex-col gap-2">
						<Label htmlFor="collection-description">Description</Label>
						<Textarea
							id="collection-description"
							placeholder="What documents will this contain?"
							value={description}
							onChange={(e) => setDescription(e.target.value)}
							className="min-h-16"
						/>
					</div>

					{/* Embedding Model */}
					<div className="flex flex-col gap-2">
						<Label>
							Embedding Model <span className="text-destructive">*</span>
						</Label>
						{embeddingModels.length === 0 ? (
							<p className="text-sm text-muted-foreground">
								No embedding models found. Add one in{" "}
								<Link to="/settings" className="underline">
									Settings → Models
								</Link>{" "}
								with type "embedding".
							</p>
						) : (
							<Select
								value={embeddingModelId}
								onValueChange={setEmbeddingModelId}
							>
								<SelectTrigger>
									<SelectValue placeholder="Select an embedding model…" />
								</SelectTrigger>
								<SelectContent>
									{embeddingModels.map((m) => (
										<SelectItem key={m.id} value={m.id}>
											{m.name}{" "}
											<span className="text-muted-foreground capitalize">
												({m.provider})
											</span>
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						)}
					</div>

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={!canSubmit}>
							{submitting ? "Creating…" : "Create Collection"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
