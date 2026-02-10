/**
 * MessageParts — renders the parts array of a UIMessage.
 *
 * Supports:
 *   TextPart → minimal inline markdown rendering
 *   ThinkingPart → collapsible thinking indicator
 *   ToolCallPart → delegates to ToolCallCard
 *   ToolResultPart → skipped (rendered via paired ToolCallCard)
 *
 * @module components/chat/message-parts
 */

import { Brain, ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../ui/collapsible";
import {
	ToolCallCard,
	type ToolCallPartShape,
	type ToolResultPartShape,
} from "./tool-call-card";

interface MessagePartsProps {
	// biome-ignore lint/suspicious/noExplicitAny: parts come from TanStack AI UIMessage.parts
	parts: readonly any[];
	onApprove?: (approvalId: string) => void;
	onDeny?: (approvalId: string) => void;
}

export function MessageParts({ parts, onApprove, onDeny }: MessagePartsProps) {
	// Build tool-result lookup keyed by toolCallId
	const toolResults = new Map<string, ToolResultPartShape>();
	for (const part of parts) {
		if (part.type === "tool-result") {
			toolResults.set(part.toolCallId, part as ToolResultPartShape);
		}
	}

	return (
		<>
			{parts.map((part, i) => {
				if (part.type === "text") {
					return (
						<div
							// biome-ignore lint/suspicious/noArrayIndexKey: text parts lack stable IDs
							key={`text-${i}`}
							className="prose prose-sm max-w-none break-words [&_pre]:my-2 [&_li]:my-0.5"
							// biome-ignore lint/security/noDangerouslySetInnerHtml: renderMarkdown escapes HTML
							dangerouslySetInnerHTML={{
								__html: renderMarkdown(part.content as string),
							}}
						/>
					);
				}

				if (part.type === "thinking") {
					return (
						// biome-ignore lint/suspicious/noArrayIndexKey: thinking parts lack stable IDs
						<ThinkingBlock
							key={`thinking-${i}`}
							content={part.content as string}
						/>
					);
				}

				if (part.type === "tool-call") {
					const tc = part as ToolCallPartShape;
					return (
						<ToolCallCard
							key={`tc-${tc.id}`}
							part={tc}
							result={toolResults.get(tc.id)}
							onApprove={onApprove}
							onDeny={onDeny}
						/>
					);
				}

				// tool-result parts rendered via their paired ToolCallCard
				return null;
			})}
		</>
	);
}

// ── ThinkingBlock ────────────────────────────────────────────

function ThinkingBlock({ content }: { content: string }) {
	const [open, setOpen] = useState(false);

	return (
		<Collapsible open={open} onOpenChange={setOpen} className="my-1">
			<CollapsibleTrigger className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
				<Brain className="size-3" />
				{open ? (
					<ChevronDown className="size-3" />
				) : (
					<ChevronRight className="size-3" />
				)}
				Thinking
			</CollapsibleTrigger>
			<CollapsibleContent>
				<div className="mt-1 rounded-md bg-muted/30 border border-muted px-3 py-2 text-xs text-muted-foreground italic leading-relaxed whitespace-pre-wrap">
					{content}
				</div>
			</CollapsibleContent>
		</Collapsible>
	);
}

// ── Markdown renderer (minimal, inline) ──────────────────────

/** Minimal markdown-to-HTML for assistant messages. */
function renderMarkdown(text: string): string {
	return (
		text
			// Escape HTML
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			// Code blocks (```)
			.replace(
				/```(\w*)\n([\s\S]*?)```/g,
				(_m, _lang, code) =>
					`<pre class="bg-background/50 rounded-md p-3 my-2 overflow-x-auto text-xs font-mono">${code.trim()}</pre>`,
			)
			// Inline code
			.replace(
				/`([^`]+)`/g,
				'<code class="bg-background/50 rounded px-1 py-0.5 text-xs font-mono">$1</code>',
			)
			// Bold
			.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
			// Italic
			.replace(/\*(.+?)\*/g, "<em>$1</em>")
			// Headers
			.replace(
				/^### (.+)$/gm,
				'<h4 class="font-semibold text-sm mt-2 mb-1">$1</h4>',
			)
			.replace(/^## (.+)$/gm, '<h3 class="font-semibold mt-2 mb-1">$1</h3>')
			.replace(
				/^# (.+)$/gm,
				'<h2 class="font-bold text-base mt-2 mb-1">$1</h2>',
			)
			// Lists
			.replace(/^[-*] (.+)$/gm, '<li class="ml-4 list-disc">$1</li>')
			.replace(/^\d+\. (.+)$/gm, '<li class="ml-4 list-decimal">$1</li>')
			// Line breaks
			.replace(/\n\n/g, "<br/><br/>")
			.replace(/\n/g, "<br/>")
	);
}
