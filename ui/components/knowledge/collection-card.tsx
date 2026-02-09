/**
 * CollectionCard — card for a single collection in the knowledge grid.
 */

import { BookOpen, Database, FileText, Trash2 } from "lucide-react";
import { useState } from "react";
import type { CollectionRow, ModelRow } from "../../../engine/shared/types";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../ui/card";

interface CollectionCardProps {
	collection: CollectionRow;
	model: ModelRow | null;
	onSelect: (id: string) => void;
	onDelete: (id: string) => Promise<void>;
}

export function CollectionCard({
	collection,
	model,
	onSelect,
	onDelete,
}: CollectionCardProps) {
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [deleting, setDeleting] = useState(false);

	const handleDelete = async (e: React.MouseEvent) => {
		e.stopPropagation();
		if (!confirmDelete) {
			setConfirmDelete(true);
			return;
		}
		setDeleting(true);
		await onDelete(collection.id);
		setDeleting(false);
		setConfirmDelete(false);
	};

	return (
		<Card
			className="cursor-pointer transition-colors hover:bg-muted/50"
			onClick={() => onSelect(collection.id)}
		>
			<CardHeader className="pb-3">
				<div className="flex items-start justify-between">
					<div className="flex items-center gap-2">
						<div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
							<BookOpen className="size-4" />
						</div>
						<div>
							<CardTitle className="text-sm font-medium">
								{collection.name}
							</CardTitle>
							{collection.description && (
								<CardDescription className="text-xs mt-0.5 line-clamp-1">
									{collection.description}
								</CardDescription>
							)}
						</div>
					</div>
					<Button
						variant={confirmDelete ? "destructive" : "ghost"}
						size="icon"
						className="size-7 shrink-0"
						onClick={handleDelete}
						disabled={deleting}
					>
						<Trash2 className="size-3.5" />
					</Button>
				</div>
			</CardHeader>
			<CardContent>
				<div className="flex items-center gap-3 text-xs text-muted-foreground">
					<div className="flex items-center gap-1">
						<FileText className="size-3" />
						{collection.item_count} chunks
					</div>
					{model && (
						<Badge variant="outline" className="text-xs capitalize">
							<Database className="size-3 mr-1" />
							{model.name}
						</Badge>
					)}
					<Badge variant="secondary" className="text-xs">
						{collection.embedding_dimensions}d
					</Badge>
				</div>
			</CardContent>
		</Card>
	);
}
