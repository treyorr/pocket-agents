import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

interface StatCardProps {
	label: string;
	value: string | number;
	icon?: ReactNode;
	className?: string;
}

export function StatCard({ label, value, icon, className }: StatCardProps) {
	return (
		<div
			className={cn(
				"flex flex-col gap-2 border border-border bg-card p-4",
				className,
			)}
		>
			<div className="flex items-center justify-between">
				<span className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
					{label}
				</span>
				{icon && <span className="text-muted-foreground">{icon}</span>}
			</div>
			<span className="font-mono text-3xl font-bold text-foreground">
				{value}
			</span>
		</div>
	);
}
