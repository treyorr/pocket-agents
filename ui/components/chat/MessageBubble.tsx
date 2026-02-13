import type { UIMessage } from "ai";
import DOMPurify from "dompurify";
import { marked } from "marked";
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
	messages: UIMessage[];
	expandedToolCalls: Set<string>;
	onToggleToolCall: (id: string) => void;
	addToolResult: (result: { toolCallId: string; result: any }) => void;
}

/** Render markdown to sanitized HTML with Prism syntax highlighting */
function renderMarkdown(content: string): string {
	const renderer = new marked.Renderer();
	// biome-ignore lint/suspicious/noExplicitAny: marked typing
	renderer.code = ({ text, lang }: any) => {
		const language = lang || "text";
		const highlighted = Prism.languages[language]
			? Prism.highlight(text, Prism.languages[language], language)
			: text;
		return `<pre class="language-${language}"><code class="language-${language}">${highlighted}</code></pre>`;
	};
	// biome-ignore lint/suspicious/noExplicitAny: marked Renderer generics are complex
	const html = marked.parse(content, {
		renderer: renderer as any,
		async: false,
	});
	return DOMPurify.sanitize(html as string);
}

export function MessageBubble({
	msg,
	messages,
	expandedToolCalls,
	onToggleToolCall,
	addToolResult,
}: MessageBubbleProps) {
	const isUser = msg.role === "user";
	const hasContent = !!msg.content;
	const hasTools = msg.toolInvocations && msg.toolInvocations.length > 0;

	if (!hasContent && !hasTools) {
		return null;
	}

	return (
		<div
			className={`message-bubble ${isUser ? "message-bubble--user" : "message-bubble--assistant"}`}
		>
			<div className="message-label">{isUser ? "You" : "Agent"}</div>
			<div className="message-parts">
				{hasContent && (
					<div
						className="markdown-content"
						// biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized by DOMPurify
						dangerouslySetInnerHTML={{
							__html: renderMarkdown(msg.content),
						}}
					/>
				)}

				{msg.toolInvocations?.map((toolInvocation) => (
					<ToolCallCard
						key={toolInvocation.toolCallId}
						toolInvocation={toolInvocation}
						expanded={expandedToolCalls.has(toolInvocation.toolCallId)}
						onToggle={() => onToggleToolCall(toolInvocation.toolCallId)}
						addToolResult={addToolResult}
					/>
				))}
			</div>
		</div>
	);
}
