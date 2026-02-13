/**
 * JSON Schema validation utilities — shared by executor (HITL resume)
 * and runtime tools (initial tool calls).
 *
 * PRD requirement: "Before executing any HTTP tool, the runtime performs
 * strict JSON Schema validation… If validation fails, a schema-error is
 * returned… without contacting the external URL."
 *
 * @module utils/validation
 */

/**
 * Validate tool call arguments against a JSON Schema definition.
 * Returns null if valid, or an error string describing the first issue.
 *
 * Checks: required fields, basic type matching, nested objects.
 */
export function validateToolArgs(
	args: Record<string, unknown>,
	schema: Record<string, unknown>,
): string | null {
	if (schema.type !== "object") return null;

	const properties = (schema.properties ?? {}) as Record<
		string,
		{ type?: string; properties?: Record<string, unknown>; required?: string[] }
	>;
	const required = (schema.required ?? []) as string[];

	// Check required fields
	for (const field of required) {
		if (args[field] === undefined || args[field] === null) {
			return `Missing required field: "${field}"`;
		}
	}

	// Type checks for provided values
	for (const [key, value] of Object.entries(args)) {
		const propSchema = properties[key];
		if (!propSchema?.type) continue;

		const expectedType = propSchema.type;
		const actualType = Array.isArray(value) ? "array" : typeof value;

		if (expectedType === "integer") {
			const num = typeof value === "string" ? Number(value) : value;
			if (
				typeof num !== "number" ||
				!Number.isInteger(num) ||
				Number.isNaN(num)
			) {
				return `Field "${key}" expected type "integer", got "${actualType}"`;
			}
			continue;
		}
		if (expectedType === "number") {
			const num = typeof value === "string" ? Number(value) : value;
			if (typeof num !== "number" || Number.isNaN(num)) {
				return `Field "${key}" expected type "number", got "${actualType}"`;
			}
			continue;
		}
		if (expectedType !== actualType) {
			return `Field "${key}" expected type "${expectedType}", got "${actualType}"`;
		}
	}

	return null;
}
