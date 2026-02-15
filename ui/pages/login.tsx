import { Button, Card, Form, Input, Layout, message, Typography } from "antd";
import { useState } from "react";
import { useAuth } from "../lib/auth-context";

const { Title, Text } = Typography;
const { Content } = Layout;

interface AuthFormValues {
	email: string;
	password: string;
}

interface AuthResponse {
	token: string;
	user: {
		id: string;
		email: string;
		created_at: number;
	};
}

export function LoginPage() {
	const [loading, setLoading] = useState(false);
	const { login } = useAuth();

	const onFinish = async (values: AuthFormValues) => {
		setLoading(true);
		try {
			const res = await fetch("/api/auth/login", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(values),
			});

			if (!res.ok) {
				const errorBody = (await res.json()) as { error?: string };
				throw new Error(errorBody.error ?? "Login failed");
			}

			const data = (await res.json()) as AuthResponse;
			message.success("Welcome back!");
			login(data.token, data.user);
			window.location.href = "/";
		} catch (e) {
			message.error(e instanceof Error ? e.message : "Login failed");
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
						<Title level={3}>Sign In</Title>
						<Text type="secondary">
							Enter your credentials to access the dashboard.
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
									message: "Please enter your email",
								},
							]}
						>
							<Input size="large" />
						</Form.Item>

						<Form.Item
							name="password"
							label="Password"
							rules={[
								{ required: true, message: "Please enter your password" },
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
								Sign In
							</Button>
						</Form.Item>
					</Form>
				</Card>
			</Content>
		</Layout>
	);
}
