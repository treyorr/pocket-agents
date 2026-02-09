/**
 * ToolCard — card displayed on the tools list page.
 * Shows name, description, type badge, requires_approval badge.
 */

import { Globe, Settings2, ShieldCheck, Trash2, Wrench } from "lucide-react";
import { useState } from "react";
import type { ToolRow } from "../../../engine/shared/types";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../ui/card";

interface ToolCardProps {
	tool: ToolRow;
	onSelect: (id: string) => void;
	onDelete: (id: string) => Promise<void>;
}

export function ToolCard({ tool, onSelect, onDelete }: ToolCardProps) {
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [deleting, setDeleting] = useState(false);

	const handleDelete = async (e: React.MouseEvent) => {
		e.stopPropagation();
		if (!confirmDelete) {
			setConfirmDelete(true);
			return;
		}
		setDeleting(true);
		await onDelete(tool.id);
		setDeleting(false);
		setConfirmDelete(false);
	};

	return (
		<Card
			className="cursor-pointer transition-colors hover:bg-muted/50"
			onClick={() => onSelect(tool.id)}
		>
			<CardHeader className="pb-3">
				<div className="flex items-start justify-between">
					<div className="flex items-center gap-2">
						<div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
							{tool.type === "http" ? (
								<Globe className="size-4" />
							) : (
								<Settings2 className="size-4" />
							)}
						</div>
						<div>
							<CardTitle className="text-sm font-medium">
								{tool.name}
							</CardTitle>
							<CardDescription className="text-xs mt-0.5 line-clamp-2">
								{tool.description}
							</CardDescription>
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
				<div className="flex items-center gap-2 flex-wrap">
					<Badge variant="outline" className="text-xs capitalize">
						{tool.type === "http" ? (
							<Globe className="size-3 mr-1" />
						) : (
							<Wrench className="size-3 mr-1" />
						)}
						{tool.type}
					</Badge>
					{tool.requires_approval ? (
						<Badge variant="secondary" className="text-xs">
							<ShieldCheck className="size-3 mr-1" />
							Requires Approval
						</Badge>
					) : null}
				</div>
			</CardContent>
		</Card>
	);
}
