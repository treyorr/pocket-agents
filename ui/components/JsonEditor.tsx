import Prism, { type Grammar, highlight, languages } from "prismjs";
import "prismjs/components/prism-json";
import "prismjs/themes/prism-tomorrow.css"; // Dark theme
import { useState } from "react";
import SimpleCodeEditor from "react-simple-code-editor";

// Workaround for CJS/ESM interop issues where default import might be the module namespace
// biome-ignore lint/suspicious/noExplicitAny: library interop
const Editor = (SimpleCodeEditor as any).default || SimpleCodeEditor;

import { Button, Space, Typography, message } from "antd";

const { Text } = Typography;

interface JsonEditorProps {
    value?: string;
    onChange?: (value: string) => void;
    readOnly?: boolean;
    style?: React.CSSProperties;
}

export function JsonEditor({
    value = "",
    onChange,
    readOnly,
    style,
}: JsonEditorProps) {
    const [isValid, setIsValid] = useState(true);

    function formatJson() {
        try {
            const parsed = JSON.parse(value);
            onChange?.(JSON.stringify(parsed, null, 2));
            setIsValid(true);
            message.success("JSON formatted");
        } catch {
            setIsValid(false);
            message.error("Invalid JSON");
        }
    }

    function validateJson(val: string) {
        try {
            JSON.parse(val);
            setIsValid(true);
        } catch {
            setIsValid(false);
        }
    }

    return (
        <div
            style={{
                border: `1px solid ${isValid ? "#303030" : "#ff4d4f"}`,
                borderRadius: 6,
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                ...style,
            }}
        >
            <div
                style={{
                    background: "#1f1f1f",
                    padding: "4px 8px",
                    borderBottom: "1px solid #303030",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                }}
            >
                <Text type="secondary" style={{ fontSize: 11 }}>
                    JSON
                </Text>
                {!readOnly && (
                    <Space size={4}>
                        {!isValid && (
                            <Text type="danger" style={{ fontSize: 11 }}>
                                Invalid Syntax
                            </Text>
                        )}
                        <Button size="small" type="text" onClick={formatJson}>
                            Format
                        </Button>
                    </Space>
                )}
            </div>
            <div
                style={{
                    flex: 1,
                    background: "#141414",
                    fontFamily: '"JetBrains Mono", monospace',
                    fontSize: 12,
                    overflow: "auto",
                    maxHeight: 400, // scrolling
                }}
            >
                <Editor
                    value={value}
                    onValueChange={(code) => {
                        onChange?.(code);
                        validateJson(code);
                    }}
                    highlight={(code) =>
                        highlight(code, languages.json as Grammar, "json")
                            .split("\n")
                            .map(
                                (line, i) =>
                                    `<span style="color: #5c6370; margin-right: 12px; user-select: none;">${i + 1}</span>${line}`,
                            )
                            .join("\n")
                    }
                    padding={10}
                    style={{
                        fontFamily: '"JetBrains Mono", monospace',
                        fontSize: 12,
                        backgroundColor: "#141414",
                    }}
                    textareaClassName="focus:outline-none"
                    disabled={readOnly}
                />
            </div>
        </div>
    );
}
