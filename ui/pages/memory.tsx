import { Database } from "lucide-react";
import { PageShell } from "../components/ui/page-shell";
import { EmptyState } from "../components/ui/empty-state";

export function MemoryPage() {
	return (
		<PageShell
			title="Memory"
			description="Manage knowledge base collections and document ingestion."
		>
			<EmptyState
				icon={<Database className="h-8 w-8" />}
				title="No Collections"
				description="Create a collection with an embedding model to store and search documents."
			/>
		</PageShell>
	);
}
