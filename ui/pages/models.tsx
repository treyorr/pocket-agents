import { Cpu, KeyRound } from "lucide-react";
import { PageShell } from "../components/ui/page-shell";
import { EmptyState } from "../components/ui/empty-state";

export function ModelsPage() {
	return (
		<PageShell
			title="Models & Secrets"
			description="Manage LLM configurations and encrypted API keys."
		>
			<div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
				{/* Models section */}
				<div className="flex flex-col gap-3">
					<h3 className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
						Models
					</h3>
					<EmptyState
						icon={<Cpu className="h-8 w-8" />}
						title="No Models"
						description="Register an LLM model to start building agents."
					/>
				</div>

				{/* Secrets section */}
				<div className="flex flex-col gap-3">
					<h3 className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
						Secrets
					</h3>
					<EmptyState
						icon={<KeyRound className="h-8 w-8" />}
						title="No Secrets"
						description="Store encrypted API keys for provider authentication."
					/>
				</div>
			</div>
		</PageShell>
	);
}
