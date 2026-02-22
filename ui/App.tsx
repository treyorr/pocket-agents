import { App as AntdApp, ConfigProvider, theme } from "antd";
import type { ReactNode } from "react";

export function App({ children }: { children: ReactNode }) {
	return (
		<ConfigProvider
			theme={{
				algorithm: theme.darkAlgorithm,
				token: {
					colorPrimary: "#1890ff",
					borderRadius: 2,
					fontSize: 13,
					fontFamily: '-apple-system, "Inter", sans-serif',
					fontFamilyCode: '"JetBrains Mono", "Fira Code", monospace',
				},
				components: {
					Table: {
						cellPaddingBlock: 4,
						cellPaddingInline: 8,
						headerBg: "#141414",
					},
					Button: {
						controlHeight: 24,
						paddingInline: 8,
					},
					Input: {
						controlHeight: 28,
					},
				},
			}}
			componentSize="small"
		>
			<AntdApp>{children}</AntdApp>
		</ConfigProvider>
	);
}
