import { useState, useEffect } from "react";
import type { ModelRow, SecretRow, ServerInfo } from "../src/shared/types";

export function App() {
	const [info, setInfo] = useState<ServerInfo | null>(null);
	const [models, setModels] = useState<ModelRow[]>([]);
	const [secrets, setSecrets] = useState<SecretRow[]>([]);

	useEffect(() => {
		fetch("/api/info")
			.then((r) => r.json())
			.then(setInfo)
			.catch(console.error);

		fetch("/api/models")
			.then((r) => r.json())
			.then(setModels)
			.catch(console.error);

		fetch("/api/secrets")
			.then((r) => r.json())
			.then(setSecrets)
			.catch(console.error);
	}, []);

	return (
		<div className="container">
			<header className="header">
				<h1>🤖 Pocket Agents</h1>
				{info && (
					<span className="badge">
						v{info.version} · {info.status}
					</span>
				)}
			</header>

			<main className="main">
				<section className="card">
					<h2>Models</h2>
					<p className="subtitle">Registered LLM configurations</p>
					{models.length === 0 ? (
						<p className="empty">No models registered yet.</p>
					) : (
						<ul className="list">
							{models.map((m) => (
								<li key={m.id} className="list-item">
									<strong>{m.name}</strong>
									<span className="meta">
										{m.provider} · {m.type}
									</span>
								</li>
							))}
						</ul>
					)}
				</section>

				<section className="card">
					<h2>Secrets</h2>
					<p className="subtitle">Encrypted API keys</p>
					{secrets.length === 0 ? (
						<p className="empty">No secrets stored yet.</p>
					) : (
						<ul className="list">
							{secrets.map((s) => (
								<li key={s.id} className="list-item">
									<strong>{s.name}</strong>
									{s.description && (
										<span className="meta">{s.description}</span>
									)}
								</li>
							))}
						</ul>
					)}
				</section>
			</main>
		</div>
	);
}
