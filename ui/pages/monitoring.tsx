import { Cpu, KeyRound, Monitor, ShieldCheck } from "lucide-react";
import { useMemo } from "react";
import { Badge } from "../components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Separator } from "../components/ui/separator";
import { useModels } from "../hooks/use-models";
import { useSecrets } from "../hooks/use-secrets";

export function MonitoringPage() {
	const { models, loading: modelsLoading } = useModels();
	const { secrets, loading: secretsLoading } = useSecrets();

	const providers = useMemo(() => {
		const set = new Set(models.map((m) => m.provider));
		return Array.from(set).sort();
	}, [models]);

	const chatModels = models.filter((m) => m.type === "chat");
	const embeddingModels = models.filter((m) => m.type === "embedding");

	return (
		<div className="flex flex-col gap-6">
			<div>
				<h1 className="text-2xl font-bold tracking-tight">Monitoring</h1>
				<p className="text-muted-foreground text-sm mt-1">
					Understand LLM connectivity and runtime readiness.
				</p>
			</div>

			<div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
				<Card>
					<CardHeader className="pb-3">
						<CardTitle className="text-sm font-medium flex items-center gap-2">
							<Cpu className="size-4 text-primary" />
							Models Registered
						</CardTitle>
					</CardHeader>
					<CardContent className="flex flex-col gap-2">
						<div className="text-2xl font-semibold">
							{modelsLoading ? "—" : models.length}
						</div>
						<div className="text-xs text-muted-foreground">
							Chat: {chatModels.length} · Embedding: {embeddingModels.length}
						</div>
					</CardContent>
				</Card>

				<Card>
					<CardHeader className="pb-3">
						<CardTitle className="text-sm font-medium flex items-center gap-2">
							<KeyRound className="size-4 text-primary" />
							API Keys
						</CardTitle>
					</CardHeader>
					<CardContent className="flex flex-col gap-2">
						<div className="text-2xl font-semibold">
							{secretsLoading ? "—" : secrets.length}
						</div>
						<div className="text-xs text-muted-foreground">
							Encrypted at rest, never returned by the API.
						</div>
					</CardContent>
				</Card>

				<Card>
					<CardHeader className="pb-3">
						<CardTitle className="text-sm font-medium flex items-center gap-2">
							<Monitor className="size-4 text-primary" />
							LLM Providers
						</CardTitle>
					</CardHeader>
					<CardContent className="flex flex-wrap gap-2">
						{providers.length === 0 ? (
							<span className="text-xs text-muted-foreground">
								No providers configured yet.
							</span>
						) : (
							providers.map((provider) => (
								<Badge key={provider} variant="outline" className="capitalize">
									{provider}
								</Badge>
							))
						)}
					</CardContent>
				</Card>
			</div>

			<Card>
				<CardHeader>
					<CardTitle className="text-base flex items-center gap-2">
						<ShieldCheck className="size-4 text-primary" />
						LLM Integration Overview
					</CardTitle>
				</CardHeader>
				<CardContent className="text-sm text-muted-foreground leading-relaxed">
					<p>
						Pocket Agents uses TanStack AI adapters internally. Models map to
						providers, secrets supply API keys, and each request is executed by the
						agent engine.
					</p>
					<Separator className="my-3" />
					<p>
						To verify connectivity, create a model + API key in Settings and run
						a quick chat from the Chat page. Tool calls and run timelines will appear
						here once durable runs are enabled.
					</p>
				</CardContent>
			</Card>
		</div>
	);
}
