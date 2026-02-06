import { Wrench } from "lucide-react";
import { PageShell } from "../components/ui/page-shell";
import { EmptyState } from "../components/ui/empty-state";

export function ToolsPage() {
	return (
		<PageShell
			title="Tools"
			description="Register HTTP, internal, and MCP tools for agent use."
		>
			<EmptyState
				icon={<Wrench className="h-8 w-8" />}
				title="No Tools"
				description="Define tools with JSON schemas that agents can invoke during runs."
			/>
		</PageShell>
	);
}
