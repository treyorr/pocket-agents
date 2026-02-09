/**
 * ToolsPage — lists all registered tools as cards.
 * "Create Tool" button opens a dialog. Clicking a card opens detail view
 * with Overview + Playground (test endpoint) tabs.
 */

import { Plus, Wrench } from "lucide-react";
import { useState } from "react";
import type { CreateToolInput } from "../../engine/shared/types";
import { CreateToolDialog } from "../components/tools/create-tool-dialog";
import { ToolCard } from "../components/tools/tool-card";
import { ToolDetailView } from "../components/tools/tool-detail-view";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { useCreateTool, useDeleteTool, useTools } from "../hooks/use-tools";

export function ToolsPage() {
	const { tools, loading, error, refresh } = useTools();
	const { create, loading: creating } = useCreateTool();
	const { remove } = useDeleteTool();

	const [createOpen, setCreateOpen] = useState(false);
	const [selectedId, setSelectedId] = useState<string | null>(null);

	const handleCreate = async (input: CreateToolInput) => {
		const tool = await create(input);
		if (tool) {
			setCreateOpen(false);
			setSelectedId(tool.id);
		}
	};

	const handleDelete = async (id: string) => {
		await remove(id);
		if (selectedId === id) setSelectedId(null);
	};

	// ── Tool detail view ────────────────────────────────────
	if (selectedId) {
		return (
			<ToolDetailView
				toolId={selectedId}
				onBack={() => setSelectedId(null)}
			/>
		);
	}

	// ── Tools grid ──────────────────────────────────────────
	return (
		<div className="flex flex-col gap-6">
			<div className="flex items-center justify-between">
				<div>
					<h1 className="text-2xl font-bold tracking-tight">Tools</h1>
					<p className="text-muted-foreground text-sm mt-0.5">
						Register HTTP webhooks and internal tools for your agents.
					</p>
				</div>
				<Button onClick={() => setCreateOpen(true)}>
					<Plus className="size-4" />
					Create Tool
				</Button>
			</div>

			{/* Loading */}
			{loading && (
				<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
					{[1, 2, 3].map((i) => (
						<Skeleton key={i} className="h-32 rounded-xl" />
					))}
				</div>
			)}

			{/* Error */}
			{error && (
				<div className="rounded-lg border border-destructive/50 bg-destructive/5 p-4 text-sm text-destructive">
					Failed to load tools: {error}
				</div>
			)}

			{/* Empty state */}
			{!loading && !error && tools.length === 0 && (
				<div className="flex flex-col items-center justify-center gap-4 py-20 text-center">
					<div className="flex size-16 items-center justify-center rounded-full bg-muted">
						<Wrench className="size-8 text-muted-foreground" />
					</div>
					<div>
						<h2 className="text-lg font-semibold">No tools yet</h2>
						<p className="text-sm text-muted-foreground mt-1 max-w-sm">
							Tools let your agents call external APIs and internal functions.
							Create one to get started.
						</p>
					</div>
					<Button onClick={() => setCreateOpen(true)}>
						<Plus className="size-4" />
						Create your first tool
					</Button>
				</div>
			)}

			{/* Tools cards grid */}
			{!loading && !error && tools.length > 0 && (
				<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
					{tools.map((tool) => (
						<ToolCard
							key={tool.id}
							tool={tool}
							onSelect={setSelectedId}
							onDelete={handleDelete}
						/>
					))}
				</div>
			)}

			{/* Create Tool Dialog */}
			<CreateToolDialog
				open={createOpen}
				onOpenChange={setCreateOpen}
				onSubmit={handleCreate}
				submitting={creating}
			/>
		</div>
	);
}
