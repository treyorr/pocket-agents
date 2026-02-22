import packageData from "../package.json";
import { getConfig } from "./config";
import type { InfoResponse } from "./shared/types";

export function getAppInfo(): InfoResponse {
	const config = getConfig();
	const port =
		config && typeof config.port === "number" && config.port > 0
			? config.port
			: 4631;

	return {
		service: packageData.name,
		version: packageData.version,
		status: "running",
		runtime: `Bun ${Bun.version}`,
		database: "bun:sqlite",
		port,
	};
}
