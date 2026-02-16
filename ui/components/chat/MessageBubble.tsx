import type { DynamicToolUIPart, ToolUIPart, UIMessage } from "ai";
import DOMPurify from "dompurify";
import { marked, type Tokens } from "marked";
import Prism from "prismjs";
import "prismjs/themes/prism-tomorrow.css";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-json";
import "prismjs/components/prism-bash";
import "prismjs/components/prism-markdown";
import { ToolCallCard } from "./ToolCallCard";

interface MessageBubbleProps {
	msg: UIMessage;
	expandedToolCalls: Set<string>;
	onToggleToolCall: (id: string) => void;
	addToolResult: <TOOL extends string>(result: {
		state?: "output-available";
		tool: TOOL;
		toolCallId: string;
		output: unknown;
		errorText?: never;
	}) => Promise<void>;
}

/** Render markdown to sanitized HTML with Prism syntax highlighting */
function renderMarkdown(content: string): string {
	const renderer = new marked.Renderer();
	renderer.code = ({ text, lang }: Tokens.Code) => {
		const language = lang || "text";
		const highlighted = Prism.languages[language]
			? Prism.highlight(text, Prism.languages[language], language)
			: text;
		return `<pre class="language-${language}"><code class="language-${language}">${highlighted}</code></pre>`;
	};
	const parsed = marked.parse(content, {
		renderer,
		async: false,
	});
	const html = typeof parsed === "string" ? parsed : "";
	return DOMPurify.sanitize(html);
}

export function MessageBubble({
	msg,
	expandedToolCalls,
	onToggleToolCall,
	addToolResult,
}: MessageBubbleProps) {
	const isUser = msg.role === "user";

	// Use the parts array for chronological timeline rendering.
	// This ensures text and tool calls appear in the exact order they occurred.
	const parts = msg.parts;

	// Filter out empty parts
	const hasVisibleContent = parts.some(
		(part) =>
			(part.type === "text" && part.text.trim().length > 0) ||
			part.type === "dynamic-tool" ||
			part.type.startsWith("tool-") ||
			(part.type === "reasoning" && part.text.trim().length > 0),
	);

	if (!hasVisibleContent) {
		return null;
	}

	return (
		<div
			className={`message-bubble ${isUser ? "message-bubble--user" : "message-bubble--assistant"}`}
		>
			<div className="message-label">{isUser ? "You" : "Agent"}</div>
			<div className="message-parts">
				{(() => {
					const keyCounts = new Map<string, number>();
					const nextKey = (base: string): string => {
						const count = (keyCounts.get(base) ?? 0) + 1;
						keyCounts.set(base, count);
						return `${base}-${count}`;
					};

					return parts.map((part) => {
						if (part.type === "dynamic-tool" || part.type.startsWith("tool-")) {
							const toolPart = part as ToolUIPart | DynamicToolUIPart;
							const toolName =
								toolPart.type === "dynamic-tool"
									? toolPart.toolName
									: toolPart.type.slice(5);
							return (
								<ToolCallCard
									key={toolPart.toolCallId}
									toolPart={toolPart}
									toolName={toolName}
									expanded={expandedToolCalls.has(toolPart.toolCallId)}
									onToggle={() => onToggleToolCall(toolPart.toolCallId)}
									addToolResult={addToolResult}
								/>
							);
						}

						switch (part.type) {
							case "text": {
								if (!part.text.trim()) return null;
								const key = nextKey(
									`text-${part.text.length}-${part.text.slice(0, 32)}`,
								);
								return (
									<div
										key={key}
										className="markdown-content"
										// biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized by DOMPurify
										dangerouslySetInnerHTML={{
											__html: renderMarkdown(part.text),
										}}
									/>
								);
							}
							case "reasoning": {
								if (!part.text.trim()) return null;
								const key = nextKey(
									`reasoning-${part.text.length}-${part.text.slice(0, 32)}`,
								);
								return (
									<div key={key} className="thinking-block">
										{part.text}
									</div>
								);
							}
							default:
								return null;
						}
					});
				})()}
			</div>
		</div>
	);
}
