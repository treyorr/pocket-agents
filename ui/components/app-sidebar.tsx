"use client";

import { Link, useLocation } from "@tanstack/react-router";
import {
	Activity,
	BookOpen,
	Bot,
	Brain,
	MessageSquare,
	Settings2,
	Wrench,
} from "lucide-react";
import type * as React from "react";
import { SidebarTopButton } from "./sidebar-top-button";
import {
	Sidebar,
	SidebarContent,
	SidebarGroup,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarRail,
} from "./ui/sidebar";

const data = {
	navMain: [
		{
			title: "Agents",
			url: "/agents",
			icon: Bot,
		},
		{
			title: "Chat",
			url: "/chat",
			icon: MessageSquare,
		},
		{
			title: "Memory",
			url: "/memory",
			icon: Brain,
		},
		{
			title: "Knowledge",
			url: "/knowledge",
			icon: BookOpen,
		},
		{
			title: "Tools",
			url: "/tools",
			icon: Wrench,
		},
		{
			title: "Monitoring",
			url: "/monitoring",
			icon: Activity,
		},
		{
			title: "Settings",
			url: "/settings",
			icon: Settings2,
		},
	],
};

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
	const location = useLocation();

	return (
		<Sidebar collapsible="icon" {...props}>
			<SidebarHeader>
				<SidebarTopButton />
			</SidebarHeader>
			<SidebarContent>
				<SidebarGroup>
					<SidebarMenu>
						{data.navMain.map((item) => {
							const isActive = location.pathname.startsWith(item.url);
							return (
								<SidebarMenuItem key={item.title}>
									<SidebarMenuButton
										asChild
										isActive={isActive}
										tooltip={item.title}
									>
										<Link to={item.url}>
											{item.icon && <item.icon />}
											<span>{item.title}</span>
										</Link>
									</SidebarMenuButton>
								</SidebarMenuItem>
							);
						})}
					</SidebarMenu>
				</SidebarGroup>
			</SidebarContent>
			<SidebarRail />
		</Sidebar>
	);
}
