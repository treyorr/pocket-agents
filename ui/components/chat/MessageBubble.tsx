import type { UIMessage } from "@tanstack/ai";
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
}

/** Render markdown to sanitized HTML with Prism syntax highlighting */
function renderMarkdown(content: string): string {
    const renderer = new marked.Renderer();
    renderer.code = ({ text, lang }: { text: string; lang?: string }) => {
        const language = lang || "text";
        const highlighted = Prism.languages[language]
            ? Prism.highlight(text, Prism.languages[language], language)
            : text;
        return `<pre class="language-${language}"><code class="language-${language}">${highlighted}</code></pre>`;
    };
    // biome-ignore lint/suspicious/noExplicitAny: marked Renderer generics are complex
    const html = marked.parse(content, { renderer: renderer as any, async: false });
    return DOMPurify.sanitize(html as string);
}

export function MessageBubble({
    msg,
    messages,
    expandedToolCalls,
    onToggleToolCall,
}: MessageBubbleProps) {
    const isUser = msg.role === "user";

    return (
        <div className={`message-bubble ${isUser ? "message-bubble--user" : "message-bubble--assistant"}`}>
            <div className="message-label">{isUser ? "You" : "Agent"}</div>
            <div className="message-parts">
                {msg.parts.map((part, i) => {
                    if (part.type === "thinking") {
                        return (
                            // biome-ignore lint/suspicious/noArrayIndexKey: parts order is stable
                            <div key={i} className="thinking-block">
                                💭 {part.content}
                            </div>
                        );
                    }

                    if (part.type === "text") {
                        return (
                            // biome-ignore lint/suspicious/noArrayIndexKey: parts order is stable
                            <div
                                key={i}
                                className="markdown-content"
                                // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized by DOMPurify
                                dangerouslySetInnerHTML={{ __html: renderMarkdown(part.content) }}
                            />
                        );
                    }

                    if (part.type === "tool-call") {
                        return (
                            <ToolCallCard
                                // biome-ignore lint/suspicious/noArrayIndexKey: parts order is stable
                                key={i}
                                part={part}
                                messages={messages}
                                expanded={expandedToolCalls.has(part.id)}
                                onToggle={() => onToggleToolCall(part.id)}
                            />
                        );
                    }

                    // tool-result parts are rendered inside ToolCallCard
                    return null;
                })}
            </div>
        </div>
    );
}
