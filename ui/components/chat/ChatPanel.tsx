import { ClearOutlined, SendOutlined, LoadingOutlined } from "@ant-design/icons";
import { fetchServerSentEvents, useChat } from "@tanstack/ai-react";
import { App, Button, Input, Typography } from "antd";
import { useEffect, useMemo, useRef, useState } from "react";
import { MessageBubble } from "./MessageBubble";

const { Title, Text } = Typography;

interface ChatPanelProps {
	agentId: string;
}

export function ChatPanel({ agentId }: ChatPanelProps) {
	const { message } = App.useApp();

	const connection = useMemo(
		() => fetchServerSentEvents(`/api/agents/${agentId}/chat`),
		[agentId],
	);

	// Ref to track current messages for onChunk access
	const messagesRef = useRef<any[]>([]);

	const {
		messages,
		sendMessage,
		isLoading,
		clear,
		error,
		addToolApprovalResponse,
		setMessages,
	} = useChat({
		id: agentId,
		connection,
		onChunk(chunk) {
			if (process.env.NODE_ENV !== "production") {
				console.debug("[AG-UI]", chunk.type, chunk);
			}

			// Patch for missing arguments/result in tool calls
			// Some versions of the SDK/Server exchange might drop 'input' or 'result' mapping
			if (chunk.type === "TOOL_CALL_END" && chunk.toolCallId) {
				const currentMessages = messagesRef.current;
				let updated = false;

				// Deep clone to avoid mutation issues
				const nextMessages = currentMessages.map((msg) => ({
					...msg,
					parts: msg.parts ? msg.parts.map((p: any) => ({ ...p })) : [],
				}));

				for (const msg of nextMessages) {
					if (!msg.parts) continue;
					for (const part of msg.parts) {
						if (
							part.type === "tool-call" &&
							part.toolCallId === chunk.toolCallId
						) {
							// Patch Arguments (input)
							if (chunk.input) {
								part.args = chunk.input;
								// Also set 'input' property as ToolCallCard checks it
								part.input = chunk.input;
								updated = true;
							}

							// Patch Result
							if (chunk.result) {
								part.result = chunk.result;
								part.state = "output-available"; // Force state update
								updated = true;
							}
						}
					}
				}

				if (updated) {
					console.debug(
						"[AG-UI] Manually patched message state for tool:",
						chunk.toolCallId,
					);
					setMessages(nextMessages);
				}
			}
		},
	});

	// Keep ref in sync
	useEffect(() => {
		messagesRef.current = messages;
	}, [messages]);

	// Surface chat errors
	useEffect(() => {
		if (error) {
			message.error(error.message);
		}
	}, [error]);

	// Expanded tool call state
	const [expandedToolCalls, setExpandedToolCalls] = useState<Set<string>>(
		new Set(),
	);

	function toggleToolCall(callId: string) {
		setExpandedToolCalls((prev) => {
			const next = new Set(prev);
			if (next.has(callId)) next.delete(callId);
			else next.add(callId);
			return next;
		});
	}

	// Input state
	const [input, setInput] = useState("");
	const chatEndRef = useRef<HTMLDivElement>(null);

	// Auto-scroll on new messages
	// biome-ignore lint/correctness/useExhaustiveDependencies: scroll on new messages
	useEffect(() => {
		chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
	}, [messages.length, isLoading]);

	async function handleSend() {
		if (!input.trim() || isLoading) return;
		const msg = input;
		setInput("");
		try {
			await sendMessage(msg);
		} catch (err) {
			message.error(
				err instanceof Error ? err.message : "Failed to send message",
			);
		}
	}



	return (
		<div className="chat-panel">
			{/* Header */}
			<div className="chat-panel-header">
				<Title level={5} style={{ margin: 0 }}>
					Test Chat
				</Title>
				<Button size="small" icon={<ClearOutlined />} onClick={() => clear()}>
					Clear
				</Button>
			</div>

			{/* Messages */}
			<div className="chat-messages">
				{messages.map((msg) => (
					<MessageBubble
						key={msg.id}
						msg={msg}
						messages={messages}
						expandedToolCalls={expandedToolCalls}
						onToggleToolCall={toggleToolCall}
						addToolApprovalResponse={addToolApprovalResponse}
					/>
				))}
				{isLoading && (
					<div style={{ padding: "16px", textAlign: "center" }}>
						<LoadingOutlined spin style={{ marginRight: 8, fontSize: 16 }} />
						<Text type="secondary">Agent is thinking...</Text>
					</div>
				)}
				<div ref={chatEndRef} />
			</div>

			{/* Input */}
			<div className="chat-input-bar">
				<Input
					value={input}
					onChange={(e) => setInput(e.target.value)}
					onPressEnter={handleSend}
					placeholder="Type a message…"
					disabled={isLoading}
				/>
				<Button
					type="primary"
					icon={<SendOutlined />}
					onClick={handleSend}
					loading={isLoading}
				>
					Send
				</Button>
			</div>
		</div>
	);
}
