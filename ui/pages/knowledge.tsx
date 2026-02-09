/**
 * KnowledgePage — unified collections + documents + RAG tester.
 * Replaces the old separate Memory + Knowledge stubs.
 *
 * Two views:
 *   1. Collections grid (default) — list all, create, delete
 *   2. Collection detail (selected) — files, documents, search tester
 */

import { BookOpen, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import type { CreateCollectionInput } from "../../engine/shared/types";
import { CollectionCard } from "../components/knowledge/collection-card";
import { CreateCollectionDialog } from "../components/knowledge/create-collection-dialog";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import {
	useCollections,
	useCreateCollection,
	useDeleteCollection,
} from "../hooks/use-collections";
import { useModels } from "../hooks/use-models";
import { CollectionDetailView } from "./collection-detail";

export function KnowledgePage() {
	const { collections, loading } = useCollections();
	const { models } = useModels();
	const { create, loading: creating } = useCreateCollection();
	const { remove } = useDeleteCollection();

	const [createOpen, setCreateOpen] = useState(false);
	const [selectedId, setSelectedId] = useState<string | null>(null);

	// Lookup map: model id → model
	const modelMap = useMemo(() => {
		const map = new Map<string, (typeof models)[0]>();
		for (const m of models) map.set(m.id, m);
		return map;
	}, [models]);

	const handleCreate = async (input: CreateCollectionInput) => {
		const result = await create(input);
		if (result) {
			setCreateOpen(false);
			setSelectedId(result.id);
		}
	};

	const handleDelete = async (id: string) => {
		await remove(id);
		if (selectedId === id) setSelectedId(null);
	};

	// ── Collection detail view ─────────────────────────────
	if (selectedId) {
		return (
			<CollectionDetailView
				collectionId={selectedId}
				onBack={() => setSelectedId(null)}
			/>
		);
	}

	// ── Collections grid ───────────────────────────────────
	return (
		<div className="flex flex-col gap-6">
			<div className="flex items-center justify-between">
				<div>
					<h1 className="text-2xl font-bold tracking-tight">Knowledge</h1>
					<p className="text-muted-foreground text-sm mt-0.5">
						Manage collections, upload documents, and test retrieval quality.
					</p>
				</div>
				<Button onClick={() => setCreateOpen(true)}>
					<Plus className="size-4" />
					New Collection
				</Button>
			</div>

			{loading ? (
				<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
					{[1, 2, 3].map((i) => (
						<Skeleton key={i} className="h-32 rounded-xl" />
					))}
				</div>
			) : collections.length === 0 ? (
				<div className="flex flex-col items-center justify-center gap-4 py-20 text-center">
					<div className="flex size-16 items-center justify-center rounded-full bg-muted">
						<BookOpen className="size-8 text-muted-foreground" />
					</div>
					<div>
						<h2 className="text-lg font-semibold">No collections yet</h2>
						<p className="text-sm text-muted-foreground mt-1 max-w-sm">
							Collections store your documents and their embeddings for RAG
							search. Create one to get started.
						</p>
					</div>
					<Button onClick={() => setCreateOpen(true)}>
						<Plus className="size-4" />
						Create your first collection
					</Button>
				</div>
			) : (
				<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
					{collections.map((c) => (
						<CollectionCard
							key={c.id}
							collection={c}
							model={modelMap.get(c.embedding_model_id) ?? null}
							onSelect={setSelectedId}
							onDelete={handleDelete}
						/>
					))}
				</div>
			)}

			<CreateCollectionDialog
				open={createOpen}
				onOpenChange={setCreateOpen}
				onSubmit={handleCreate}
				submitting={creating}
			/>
		</div>
	);
}
