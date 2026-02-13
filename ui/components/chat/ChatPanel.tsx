import { ClearOutlined, SendOutlined } from "@ant-design/icons";
import { fetchServerSentEvents, useChat } from "@tanstack/ai-react";
import { App, Button, Input, Typography } from "antd";
import { useEffect, useMemo, useRef, useState } from "react";
import { MessageBubble } from "./MessageBubble";

const { Title } = Typography;

interface ChatPanelProps {
    agentId: string;
}

export function ChatPanel({ agentId }: ChatPanelProps) {
    const { message } = App.useApp();

    const connection = useMemo(
        () => fetchServerSentEvents(`/api/agents/${agentId}/chat`),
        [agentId],
    );

    const {
        messages,
        sendMessage,
        isLoading,
        clear,
        error,
    } = useChat({
        id: agentId,
        connection,
    });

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
                    />
                ))}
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
