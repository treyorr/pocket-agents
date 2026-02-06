import type { ReactNode } from "react";

interface EmptyStateProps {
	icon: ReactNode;
	title: string;
	description: string;
}

export function EmptyState({ icon, title, description }: EmptyStateProps) {
	return (
		<div className="flex flex-col items-center justify-center gap-3 border border-dashed border-border bg-card px-6 py-16">
			<span className="text-muted-foreground">{icon}</span>
			<h3 className="font-mono text-sm font-bold uppercase tracking-widest text-foreground">
				{title}
			</h3>
			<p className="max-w-xs text-center text-sm text-muted-foreground">
				{description}
			</p>
		</div>
	);
}
