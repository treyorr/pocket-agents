import { Bot } from "lucide-react";
import { PageShell } from "../components/ui/page-shell";
import { EmptyState } from "../components/ui/empty-state";

export function AgentsPage() {
	return (
		<PageShell
			title="Agents"
			description="Configure and monitor your AI agents."
		>
			<EmptyState
				icon={<Bot className="h-8 w-8" />}
				title="No Agents"
				description="Create an agent with a chat model and memory collection to get started."
			/>
		</PageShell>
	);
}
