import { ClearOutlined, SendOutlined } from "@ant-design/icons";
import { useChat } from "ai/react";
import { App, Button, Input, Typography } from "antd";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../lib/auth-context";
import { MessageBubble } from "./MessageBubble";

const { Title } = Typography;

interface ChatPanelProps {
	agentId: string;
}

export function ChatPanel({ agentId }: ChatPanelProps) {
	const { message: antMessage } = App.useApp();
	const { token } = useAuth();

	const {
		messages,
		input,
		handleInputChange,
		handleSubmit,
		isLoading,
		setMessages,
		error,
		addToolResult,
	} = useChat({
		api: `/api/agents/${agentId}/chat`,
		headers: token ? { Authorization: `Bearer ${token}` } : {},
		onError: (err) => {
			antMessage.error(err.message);
		},
	});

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

	const chatEndRef = useRef<HTMLDivElement>(null);

	// Auto-scroll on new messages
	// biome-ignore lint/correctness/useExhaustiveDependencies: scroll on new messages
	useEffect(() => {
		chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
	}, [messages.length, isLoading]);

	return (
		<div className="chat-panel">
			{/* Header */}
			<div className="chat-panel-header">
				<Title level={5} style={{ margin: 0 }}>
					Test Chat
				</Title>
				<Button
					size="small"
					icon={<ClearOutlined />}
					onClick={() => setMessages([])}
				>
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
						addToolResult={addToolResult}
					/>
				))}

				{/* Thinking indicator — shown while agent is processing */}
				{isLoading && (
					<div className="message-bubble message-bubble--assistant thinking-indicator">
						<div className="message-label">Agent</div>
						<div className="thinking-indicator-content">
							<span className="thinking-dots">
								<span className="thinking-dot" />
								<span className="thinking-dot" />
								<span className="thinking-dot" />
							</span>
							<span className="thinking-text">Working on a response...</span>
						</div>
					</div>
				)}

				<div ref={chatEndRef} />
			</div>

			{/* Input */}
			<div className="chat-input-bar">
				<form
					onSubmit={handleSubmit}
					style={{
						display: "flex",
						width: "100%",
						gap: "8px",
						alignItems: "center",
					}}
				>
					<Input
						value={input}
						onChange={handleInputChange}
						placeholder="Type a message…"
						disabled={isLoading}
					/>
					<Button
						type="primary"
						htmlType="submit"
						icon={<SendOutlined />}
						loading={isLoading}
					>
						Send
					</Button>
				</form>
			</div>
		</div>
	);
}
