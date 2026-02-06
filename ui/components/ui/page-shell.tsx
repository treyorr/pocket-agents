import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

interface PageShellProps {
	title: string;
	description: string;
	children?: ReactNode;
	className?: string;
}

export function PageShell({
	title,
	description,
	children,
	className,
}: PageShellProps) {
	return (
		<div className={cn("flex flex-col gap-6", className)}>
			<div className="flex flex-col gap-1">
				<h2 className="font-mono text-2xl font-bold uppercase tracking-wider text-foreground">
					{title}
				</h2>
				<p className="text-sm text-muted-foreground">{description}</p>
			</div>
			{children}
		</div>
	);
}
