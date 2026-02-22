import { Button, Card, Form, Input, Layout, message, Typography } from "antd";
import { useState } from "react";
import { useAuth } from "../lib/auth-context";

const { Title, Text } = Typography;
const { Content } = Layout;

interface AuthFormValues {
	adminKey: string;
}

export function LoginPage() {
	const [loading, setLoading] = useState(false);
	const { login } = useAuth();

	const onFinish = async (values: AuthFormValues) => {
		setLoading(true);
		try {
			await login(values.adminKey);
			message.success("Authenticated");
			// No navigate() needed — the root route re-renders reactively
			// once auth.token becomes truthy, swapping LoginPage for the app.
		} catch (e) {
			message.error(e instanceof Error ? e.message : "Authentication failed");
		} finally {
			setLoading(false);
		}
	};

	return (
		<Layout
			style={{
				minHeight: "100vh",
				justifyContent: "center",
				alignItems: "center",
			}}
		>
			<Content style={{ padding: "24px", maxWidth: 420, width: "100%" }}>
				<Card>
					<div style={{ textAlign: "center", marginBottom: 24 }}>
						<Title level={3}>PocketAgents Console</Title>
						<Text type="secondary">Enter an admin key to continue.</Text>
					</div>

					<Form layout="vertical" onFinish={onFinish}>
						<Form.Item
							name="adminKey"
							label="Admin Key"
							rules={[
								{ required: true, message: "Please enter your admin key" },
							]}
						>
							<Input.Password size="large" placeholder="pk_admin_..." />
						</Form.Item>

						<Form.Item>
							<Button
								type="primary"
								htmlType="submit"
								size="large"
								block
								loading={loading}
							>
								Sign In
							</Button>
						</Form.Item>
					</Form>
				</Card>
			</Content>
		</Layout>
	);
}
