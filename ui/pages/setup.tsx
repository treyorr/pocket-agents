import { Button, Card, Form, Input, Layout, message, Typography } from "antd";
import { useState } from "react";
import { useAuth } from "../lib/auth-context";

const { Title, Text } = Typography;
const { Content } = Layout;

interface SetupFormValues {
	email: string;
	password: string;
}

interface SetupResponse {
	token: string;
	user: {
		id: string;
		email: string;
		created_at: number;
	};
}

export function SetupPage() {
	const [loading, setLoading] = useState(false);
	const { login, checkInit } = useAuth();

	const onFinish = async (values: SetupFormValues) => {
		setLoading(true);
		try {
			const res = await fetch("/api/auth/setup", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(values),
			});

			if (!res.ok) {
				const errorBody = (await res.json()) as { error?: string };
				throw new Error(errorBody.error ?? "Setup failed");
			}

			const data = (await res.json()) as SetupResponse;
			message.success("Setup complete! Logging you in...");
			login(data.token, data.user);
			await checkInit(); // Update initialized state
			window.location.href = "/";
		} catch (e) {
			message.error(e instanceof Error ? e.message : "Setup failed");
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
			<Content style={{ padding: "24px", maxWidth: 400, width: "100%" }}>
				<Card>
					<div style={{ textAlign: "center", marginBottom: 24 }}>
						<Title level={3}>Welcome to PocketAgents</Title>
						<Text type="secondary">
							Create your admin account to get started.
						</Text>
					</div>

					<Form layout="vertical" onFinish={onFinish}>
						<Form.Item
							name="email"
							label="Email"
							rules={[
								{
									required: true,
									type: "email",
									message: "Please enter a valid email",
								},
							]}
						>
							<Input size="large" />
						</Form.Item>

						<Form.Item
							name="password"
							label="Password"
							rules={[
								{
									required: true,
									min: 8,
									message: "Password must be at least 8 characters",
								},
							]}
						>
							<Input.Password size="large" />
						</Form.Item>

						<Form.Item>
							<Button
								type="primary"
								htmlType="submit"
								size="large"
								block
								loading={loading}
							>
								Create Account
							</Button>
						</Form.Item>
					</Form>
				</Card>
			</Content>
		</Layout>
	);
}
