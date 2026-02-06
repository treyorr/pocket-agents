import { Play } from "lucide-react";
import { PageShell } from "../components/ui/page-shell";
import { EmptyState } from "../components/ui/empty-state";

export function RunsPage() {
	return (
		<PageShell
			title="Runs"
			description="View agent execution history and event timelines."
		>
			<EmptyState
				icon={<Play className="h-8 w-8" />}
				title="No Runs"
				description="Runs will appear here once agents begin processing requests."
			/>
		</PageShell>
	);
}
