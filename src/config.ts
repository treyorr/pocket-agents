import type { CLIConfig } from "./cli";

let globalConfig: CLIConfig;

export function setConfig(config: CLIConfig) {
	globalConfig = config;
}

export function getConfig() {
	return globalConfig;
}
