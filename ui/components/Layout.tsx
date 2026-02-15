import {
	BookOutlined,
	HomeOutlined,
	LineChartOutlined,
	LogoutOutlined,
	RobotOutlined,
	SettingOutlined,
	ToolOutlined,
} from "@ant-design/icons";
import { Link, useMatches } from "@tanstack/react-router";
import { Layout as AntLayout, Breadcrumb, Tooltip, Typography } from "antd";
import type { ReactNode } from "react";
import { App } from "../App";
import { useAuth } from "../lib/auth-context";

const { Sider, Content } = AntLayout;
const { Title } = Typography;

const navItems = [
	{ key: "/", icon: <HomeOutlined />, label: "Dashboard" },
	{ key: "/agents", icon: <RobotOutlined />, label: "Agents" },
	{ key: "/tools", icon: <ToolOutlined />, label: "Tools" },
	{ key: "/knowledge", icon: <BookOutlined />, label: "Knowledge" },
	{ key: "/monitoring", icon: <LineChartOutlined />, label: "Monitoring" },
	{ key: "/settings", icon: <SettingOutlined />, label: "Settings" },
];

function getBreadcrumbs(pathname: string) {
	const parts = pathname.split("/").filter(Boolean);
	const items = [{ title: <Link to="/">PocketAgents</Link> }];
	let path = "";
	for (const part of parts) {
		path += `/${part}`;
		const nav = navItems.find((n) => n.key === path);
		items.push({
			title: nav ? (
				<Link to={path as "/"}>{nav.label}</Link>
			) : (
				<span>{part}</span>
			),
		});
	}
	return items;
}

function getPageTitle(pathname: string): string {
	const match = navItems.find((n) => n.key === pathname);
	if (match) return match.label;
	const parts = pathname.split("/").filter(Boolean);
	const parentPath = `/${parts[0] ?? ""}`;
	const parent = navItems.find((n) => n.key === parentPath);
	if (parent && parts.length > 1) return `${parent.label} Detail`;
	return "PocketAgents";
}

export function Layout({ children }: { children: ReactNode }) {
	const { logout } = useAuth();
	const matches = useMatches();
	const pathname = matches[matches.length - 1]?.pathname ?? "/";

	return (
		<App>
			<AntLayout style={{ height: "100vh", overflow: "hidden" }}>
				<Sider
					width={60}
					style={{
						background: "#0a0a0a",
						borderRight: "1px solid #303030",
						position: "fixed",
						left: 0,
						top: 0,
						bottom: 0,
						zIndex: 100,
						overflow: "hidden",
					}}
				>
					<div
						style={{
							height: "100%",
							display: "flex",
							flexDirection: "column",
							alignItems: "center",
							paddingTop: 12,
						}}
					>
						<div
							style={{
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								gap: 4,
								paddingTop: 8,
							}}
						>
							{navItems.map((item) => {
								const isActive =
									item.key === "/"
										? pathname === "/"
										: pathname.startsWith(item.key);
								return (
									<Tooltip key={item.key} title={item.label} placement="right">
										<Link
											to={item.key as "/"}
											style={{
												display: "flex",
												alignItems: "center",
												justifyContent: "center",
												width: 40,
												height: 40,
												borderRadius: 4,
												fontSize: 18,
												color: isActive ? "#1890ff" : "#8c8c8c",
												background: isActive
													? "rgba(24,144,255,0.1)"
													: "transparent",
												transition: "all 0.15s",
												textDecoration: "none",
											}}
										>
											{item.icon}
										</Link>
									</Tooltip>
								);
							})}
						</div>
						<div style={{ marginTop: "auto", paddingBottom: 12 }}>
							<Tooltip title="Sign Out" placement="right">
								<button
									type="button"
									onClick={logout}
									style={{
										display: "flex",
										alignItems: "center",
										justifyContent: "center",
										width: 40,
										height: 40,
										borderRadius: 4,
										fontSize: 18,
										color: "#8c8c8c",
										cursor: "pointer",
										transition: "all 0.15s",
										background: "transparent",
										border: "none",
										padding: 0,
									}}
									aria-label="Sign Out"
								>
									<LogoutOutlined />
								</button>
							</Tooltip>
						</div>
					</div>
				</Sider>

				<AntLayout style={{ marginLeft: 60 }}>
					<div
						style={{
							padding: "8px 16px",
							borderBottom: "1px solid #303030",
							background: "#0a0a0a",
							display: "flex",
							alignItems: "center",
							justifyContent: "space-between",
							minHeight: 44,
						}}
					>
						<div>
							<Breadcrumb items={getBreadcrumbs(pathname)} />
							<Title level={5} style={{ margin: 0, marginTop: 2 }}>
								{getPageTitle(pathname)}
							</Title>
						</div>
					</div>

					<Content
						style={{
							padding: 16,
							overflow: "auto",
							height: "calc(100vh - 44px)",
							background: "#111111",
						}}
					>
						{children}
					</Content>
				</AntLayout>
			</AntLayout>
		</App>
	);
}
