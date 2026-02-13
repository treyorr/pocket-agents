import { Typography } from "antd";

const { Text } = Typography;

interface ToolCallArgsProps {
    args: unknown;
}

export function ToolCallArgs({ args }: ToolCallArgsProps) {
    if (!args || typeof args !== "object") {
        return <Text type="secondary">No arguments</Text>;
    }

    const entries = Object.entries(args as Record<string, unknown>);

    if (entries.length === 0) {
        return <Text type="secondary">No arguments</Text>;
    }

    return (
        <div className="tool-call-args">
            {entries.map(([key, value]) => (
                <div key={key} className="tool-arg-row">
                    <span className="tool-arg-key">{key}:</span>
                    <span className="tool-arg-value">
                        {typeof value === "object"
                            ? JSON.stringify(value, null, 2)
                            : String(value)}
                    </span>
                </div>
            ))}
        </div>
    );
}
