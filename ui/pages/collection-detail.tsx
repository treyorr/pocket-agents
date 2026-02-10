/**
 * CollectionDetailView — detail view for a single collection.
 * Tabs: Documents (file list + upload) | Search (RAG tester)
 */

import { useNavigate } from "@tanstack/react-router";
import {
	AlertTriangle,
	ArrowLeft,
	BookOpen,
	ChevronDown,
	ChevronUp,
	Database,
	FileText,
	Loader2,
	Pencil,
	RefreshCw,
	Search,
	Trash2,
	Upload,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FileRow, SearchResult } from "../../engine/shared/types";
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
import { Skeleton } from "../components/ui/skeleton";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "../components/ui/tabs";
import { Textarea } from "../components/ui/textarea";
import {
	useCollection,
	useCollectionDocuments,
	useCollectionSearch,
	useDeleteCollection,
	useDeleteFile,
	useRetryFile,
	useUploadFile,
} from "../hooks/use-collections";
import { useModels } from "../hooks/use-models";
import { apiPatch } from "../lib/api";

interface CollectionDetailViewProps {
	collectionId: string;
	onBack: () => void;
}

export function CollectionDetailView({
	collectionId,
	onBack,
}: CollectionDetailViewProps) {
	const { collection, loading, refresh: refreshCollection } =
		useCollection(collectionId);
	const {
		files,
		items: _items,
		loading: docsLoading,
		refresh: refreshDocs,
	} = useCollectionDocuments(collectionId);
	const { models } = useModels();
	const { upload, loading: uploading } = useUploadFile();
	const {
		search,
		results,
		loading: searching,
		error: searchError,
	} = useCollectionSearch(collectionId);
	const { remove: deleteCollection, loading: deleting } =
		useDeleteCollection();
	const navigate = useNavigate();

	const [confirmDelete, setConfirmDelete] = useState(false);
	const [editOpen, setEditOpen] = useState(false);
	const [editName, setEditName] = useState("");
	const [editDescription, setEditDescription] = useState("");
	const [editSaving, setEditSaving] = useState(false);

	const model = useMemo(
		() => models.find((m) => m.id === collection?.embedding_model_id) ?? null,
		[models, collection],
	);

	// D1: Poll for ingestion status updates while any file is pending/processing
	useEffect(() => {
		const hasActiveIngestion = files.some(
			(f) =>
				f.ingestion_status === "pending" ||
				f.ingestion_status === "processing",
		);
		if (!hasActiveIngestion) return;

		const interval = setInterval(() => {
			refreshDocs();
		}, 3000);

		return () => clearInterval(interval);
	}, [files, refreshDocs]);

	// D3: Compute actual chunk count from files
	const totalChunks = useMemo(
		() => files.reduce((sum, f) => sum + (f.chunk_count || 0), 0),
		[files],
	);

	const handleDelete = async () => {
		const ok = await deleteCollection(collectionId);
		if (ok) {
			navigate({ to: "/knowledge" });
		}
	};

	const handleEdit = async (e: React.FormEvent) => {
		e.preventDefault();
		setEditSaving(true);
		try {
			await apiPatch(`/collections/${collectionId}`, {
				name: editName.trim(),
				description: editDescription.trim(),
			});
			setEditOpen(false);
			refreshCollection();
		} catch {
			// silently fail for now
		} finally {
			setEditSaving(false);
		}
	};

	if (loading) {
		return (
			<div className="flex flex-col gap-6">
				<Skeleton className="h-8 w-48" />
				<Skeleton className="h-64 rounded-xl" />
			</div>
		);
	}

	if (!collection) {
		return (
			<div className="flex flex-col items-center justify-center gap-4 py-16">
				<p className="text-muted-foreground">Collection not found.</p>
				<Button variant="outline" onClick={onBack}>
					<ArrowLeft className="size-4" />
					Back
				</Button>
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-6">
			{/* Header */}
			<div className="flex items-start justify-between">
				<div className="flex items-start gap-4">
					<Button variant="ghost" size="icon" onClick={onBack} className="mt-1">
						<ArrowLeft className="size-4" />
					</Button>
					<div className="flex items-start gap-3">
						<div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
							<BookOpen className="size-6" />
						</div>
						<div>
							<h1 className="text-2xl font-bold tracking-tight">
								{collection.name}
							</h1>
							<p className="text-muted-foreground text-sm mt-0.5">
								{collection.description || "No description"}
							</p>
							<div className="flex items-center gap-2 mt-2">
								{model && (
									<Badge variant="outline" className="text-xs capitalize">
										<Database className="size-3 mr-1" />
										{model.name} ({model.provider})
									</Badge>
								)}
								<Badge variant="secondary" className="text-xs">
									{collection.embedding_dimensions}d vectors
								</Badge>
								<Badge variant="secondary" className="text-xs">
									<FileText className="size-3 mr-1" />
									{totalChunks} chunks
								</Badge>
							</div>
						</div>
					</div>
				</div>

				{/* D7: Edit + Delete actions */}
				<div className="flex items-center gap-2">
					<Button
						variant="outline"
						size="sm"
						onClick={() => {
							setEditName(collection.name);
							setEditDescription(collection.description || "");
							setEditOpen(true);
						}}
					>
						<Pencil className="size-3.5 mr-1.5" />
						Edit
					</Button>
					<Button
						variant="destructive"
						size="sm"
						onClick={() => setConfirmDelete(true)}
					>
						<Trash2 className="size-3.5 mr-1.5" />
						Delete
					</Button>
				</div>
			</div>

			{/* Tabs */}
			<Tabs defaultValue="documents" className="w-full">
				<TabsList>
					<TabsTrigger value="documents">
						<FileText className="size-3.5 mr-1.5" />
						Documents
					</TabsTrigger>
					<TabsTrigger value="search">
						<Search className="size-3.5 mr-1.5" />
						RAG Search Tester
					</TabsTrigger>
				</TabsList>

				<TabsContent value="documents" className="mt-4">
					<DocumentsTab
						collectionId={collectionId}
						files={files}
						loading={docsLoading}
						uploading={uploading}
						onUpload={async (file) => {
							await upload(file, collectionId);
							refreshDocs();
						}}
						onRefresh={refreshDocs}
					/>
				</TabsContent>

				<TabsContent value="search" className="mt-4">
					<SearchTab
						results={results}
						searching={searching}
						error={searchError}
						onSearch={search}
					/>
				</TabsContent>
			</Tabs>

			{/* Delete confirmation dialog */}
			<Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Delete Collection</DialogTitle>
						<DialogDescription>
							This will permanently delete "{collection.name}" and all its
							documents & vectors. This action cannot be undone.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => setConfirmDelete(false)}
							disabled={deleting}
						>
							Cancel
						</Button>
						<Button
							variant="destructive"
							onClick={handleDelete}
							disabled={deleting}
						>
							{deleting ? "Deleting…" : "Delete Collection"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Edit dialog */}
			<Dialog open={editOpen} onOpenChange={setEditOpen}>
				<DialogContent>
					<form onSubmit={handleEdit}>
						<DialogHeader>
							<DialogTitle>Edit Collection</DialogTitle>
							<DialogDescription>
								Update the name or description of this collection.
							</DialogDescription>
						</DialogHeader>
						<div className="flex flex-col gap-4 py-4">
							<div className="flex flex-col gap-2">
								<Label htmlFor="edit-collection-name">Name</Label>
								<Input
									id="edit-collection-name"
									value={editName}
									onChange={(e) => setEditName(e.target.value)}
									placeholder="Collection name"
								/>
							</div>
							<div className="flex flex-col gap-2">
								<Label htmlFor="edit-collection-desc">Description</Label>
								<Textarea
									id="edit-collection-desc"
									value={editDescription}
									onChange={(e) => setEditDescription(e.target.value)}
									placeholder="Optional description"
									rows={3}
								/>
							</div>
						</div>
						<DialogFooter>
							<Button
								variant="outline"
								type="button"
								onClick={() => setEditOpen(false)}
								disabled={editSaving}
							>
								Cancel
							</Button>
							<Button
								type="submit"
								disabled={editSaving || !editName.trim()}
							>
								{editSaving ? "Saving…" : "Save Changes"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</div>
	);
}

// ── Documents Tab ───────────────────────────────────────────

function DocumentsTab({
	collectionId,
	files,
	loading,
	uploading,
	onUpload,
	onRefresh,
}: {
	collectionId: string;
	files: FileRow[];
	loading: boolean;
	uploading: boolean;
	onUpload: (file: File) => Promise<void>;
	onRefresh: () => void;
}) {
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [dragOver, setDragOver] = useState(false);
	const { remove: deleteFile, loading: deletingFile } = useDeleteFile();
	const { retry: retryFile, loading: retrying } = useRetryFile();

	const handleDrop = useCallback(
		async (e: React.DragEvent) => {
			e.preventDefault();
			setDragOver(false);
			const droppedFiles = Array.from(e.dataTransfer.files);
			for (const file of droppedFiles) {
				await onUpload(file);
			}
		},
		[onUpload],
	);

	const handleFileSelect = useCallback(
		async (e: React.ChangeEvent<HTMLInputElement>) => {
			const selected = Array.from(e.target.files ?? []);
			for (const file of selected) {
				await onUpload(file);
			}
			// Reset input so same file can be re-uploaded
			if (fileInputRef.current) fileInputRef.current.value = "";
		},
		[onUpload],
	);

	const handleDeleteFile = async (fileId: string) => {
		await deleteFile(fileId, collectionId);
		onRefresh();
	};

	const handleRetryFile = async (fileId: string) => {
		await retryFile(fileId, collectionId);
		onRefresh();
	};

	const statusColor = (status: string) => {
		switch (status) {
			case "completed":
				return "bg-emerald-500";
			case "processing":
				return "bg-amber-500";
			case "failed":
				return "bg-destructive";
			default:
				return "bg-muted-foreground";
		}
	};

	return (
		<div className="flex flex-col gap-4">
			{/* Drag-and-drop upload zone */}
			<section
				className={`relative flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-8 transition-colors ${dragOver
						? "border-primary bg-primary/5"
						: "border-muted-foreground/25 hover:border-muted-foreground/50"
					}`}
				aria-label="File upload zone"
				onDragOver={(e) => {
					e.preventDefault();
					setDragOver(true);
				}}
				onDragLeave={() => setDragOver(false)}
				onDrop={handleDrop}
			>
				{uploading ? (
					<Loader2 className="size-8 animate-spin text-muted-foreground" />
				) : (
					<Upload className="size-8 text-muted-foreground" />
				)}
				<div className="text-center">
					<p className="text-sm font-medium">
						{uploading ? "Uploading…" : "Drop files here to upload"}
					</p>
					<p className="text-xs text-muted-foreground mt-1">
						or{" "}
						<button
							type="button"
							className="underline hover:text-foreground"
							onClick={() => fileInputRef.current?.click()}
							disabled={uploading}
						>
							browse files
						</button>
					</p>
				</div>
				<input
					ref={fileInputRef}
					type="file"
					multiple
					className="hidden"
					onChange={handleFileSelect}
				/>
			</section>

			{/* File list */}
			{loading ? (
				<div className="flex flex-col gap-2">
					{[1, 2, 3].map((i) => (
						<Skeleton key={i} className="h-14 rounded-lg" />
					))}
				</div>
			) : files.length === 0 ? (
				<p className="text-sm text-muted-foreground text-center py-8">
					No documents uploaded yet. Drop a file above to get started.
				</p>
			) : (
				<div className="flex flex-col gap-2">
					{files.map((file) => (
						<div
							key={file.id}
							className="flex items-center justify-between rounded-lg border px-4 py-3"
						>
							<div className="flex items-center gap-3">
								<FileText className="size-4 text-muted-foreground" />
								<div>
									<p className="text-sm font-medium">{file.filename}</p>
									<p className="text-xs text-muted-foreground">
										{file.mime_type}
										{file.chunk_count > 0 && ` · ${file.chunk_count} chunks`}
									</p>
								</div>
							</div>
							<div className="flex items-center gap-2">
								{file.error_message && (
									<span
										className="text-xs text-destructive max-w-48 truncate"
										title={file.error_message}
									>
										<AlertTriangle className="size-3 inline mr-1" />
										{file.error_message}
									</span>
								)}
								<div className="flex items-center gap-1.5">
									<div
										className={`size-2 rounded-full ${statusColor(file.ingestion_status)}`}
									/>
									<span className="text-xs text-muted-foreground capitalize">
										{file.ingestion_status}
									</span>
								</div>
								{/* D2: Retry button for failed files */}
								{file.ingestion_status === "failed" && (
									<Button
										variant="outline"
										size="sm"
										className="h-7 text-xs"
										onClick={() => handleRetryFile(file.id)}
										disabled={retrying}
									>
										<RefreshCw
											className={`size-3 mr-1 ${retrying ? "animate-spin" : ""}`}
										/>
										Retry
									</Button>
								)}
								{/* D2/G3: Delete file button */}
								<Button
									variant="ghost"
									size="icon"
									className="size-7 text-muted-foreground hover:text-destructive"
									onClick={() => handleDeleteFile(file.id)}
									disabled={deletingFile}
								>
									<Trash2 className="size-3.5" />
								</Button>
							</div>
						</div>
					))}
				</div>
			)}
		</div>
	);
}

// ── Search Tab (RAG Tester) ─────────────────────────────────

function SearchTab({
	results,
	searching,
	error,
	onSearch,
}: {
	results: SearchResult[];
	searching: boolean;
	error: string | null;
	onSearch: (query: string, k?: number) => Promise<SearchResult[] | null>;
}) {
	const [query, setQuery] = useState("");
	const [k, setK] = useState("5");

	const handleSearch = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!query.trim()) return;
		await onSearch(query.trim(), Number.parseInt(k, 10) || 5);
	};

	return (
		<div className="flex flex-col gap-4">
			<Card>
				<CardHeader className="pb-3">
					<CardTitle className="text-sm font-medium flex items-center gap-2">
						<Search className="size-4 text-primary" />
						RAG Search Tester
					</CardTitle>
					<CardDescription>
						Test retrieval quality before wiring to an agent. Enter a query to
						find the most relevant chunks.
					</CardDescription>
				</CardHeader>
				<CardContent>
					<form onSubmit={handleSearch} className="flex items-end gap-3">
						<div className="flex-1 flex flex-col gap-1.5">
							<Label htmlFor="search-query" className="text-xs">
								Query
							</Label>
							<Input
								id="search-query"
								placeholder="e.g. How does billing work?"
								value={query}
								onChange={(e) => setQuery(e.target.value)}
								disabled={searching}
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label className="text-xs">Top-k</Label>
							<Select value={k} onValueChange={setK}>
								<SelectTrigger className="w-20">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{[3, 5, 10, 20].map((n) => (
										<SelectItem key={n} value={String(n)}>
											{n}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<Button type="submit" disabled={searching || !query.trim()}>
							{searching ? (
								<Loader2 className="size-4 animate-spin" />
							) : (
								<Search className="size-4" />
							)}
							Search
						</Button>
					</form>
				</CardContent>
			</Card>

			{/* Error */}
			{error && (
				<div className="rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive">
					{error}
				</div>
			)}

			{/* Results */}
			{results.length > 0 && (
				<div className="flex flex-col gap-3">
					<h3 className="text-sm font-medium text-muted-foreground">
						{results.length} result{results.length !== 1 && "s"}
					</h3>
					{results.map((result, i) => (
						<SearchResultCard key={result.memory_item_id} result={result} rank={i + 1} />
					))}
				</div>
			)}

			{/* Empty state (after searching) */}
			{results.length === 0 && !searching && !error && query.trim() && (
				<p className="text-sm text-muted-foreground text-center py-8">
					No results found. Upload some documents first.
				</p>
			)}
		</div>
	);
}

// ── Search Result Card (D4 + D5) ────────────────────────────

function SearchResultCard({
	result,
	rank,
}: {
	result: SearchResult;
	rank: number;
}) {
	const [expanded, setExpanded] = useState(false);
	const TRUNCATE_LENGTH = 200;
	const shouldTruncate = result.content.length > TRUNCATE_LENGTH;
	const displayContent =
		shouldTruncate && !expanded
			? `${result.content.slice(0, TRUNCATE_LENGTH)}…`
			: result.content;

	// D5: Format metadata as key-value pairs instead of raw JSON
	const metadataEntries = useMemo(() => {
		if (!result.metadata) return [];
		const meta =
			typeof result.metadata === "string"
				? JSON.parse(result.metadata)
				: result.metadata;
		return Object.entries(meta).filter(
			([, v]) => v !== null && v !== undefined,
		);
	}, [result.metadata]);

	return (
		<Card>
			<CardContent className="p-4">
				<div className="flex items-start justify-between gap-3 mb-2">
					<span className="text-xs font-mono text-muted-foreground">
						#{rank}
					</span>
					<Badge
						variant={
							result.score > 0.8
								? "default"
								: result.score > 0.5
									? "secondary"
									: "outline"
						}
						className="text-xs font-mono shrink-0"
					>
						{(result.score * 100).toFixed(1)}% match
					</Badge>
				</div>
				<p className="text-sm leading-relaxed whitespace-pre-wrap">
					{displayContent}
				</p>
				{shouldTruncate && (
					<button
						type="button"
						onClick={() => setExpanded(!expanded)}
						className="text-xs text-primary hover:underline mt-1 flex items-center gap-1"
					>
						{expanded ? (
							<>
								<ChevronUp className="size-3" /> Show less
							</>
						) : (
							<>
								<ChevronDown className="size-3" /> Show more
							</>
						)}
					</button>
				)}
				{metadataEntries.length > 0 && (
					<div className="mt-2 pt-2 border-t">
						<div className="flex flex-wrap gap-x-4 gap-y-1">
							{metadataEntries.map(([key, value]) => (
								<span key={key} className="text-xs text-muted-foreground">
									<span className="font-medium">{key}:</span>{" "}
									{String(value)}
								</span>
							))}
						</div>
					</div>
				)}
			</CardContent>
		</Card>
	);
}
