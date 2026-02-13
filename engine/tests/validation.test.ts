import { describe, expect, it } from "bun:test";
import { validateToolArgs } from "../utils/validation";

describe("validateToolArgs", () => {
	it("should pass for valid arguments", () => {
		const schema = {
			type: "object",
			properties: {
				name: { type: "string" },
				age: { type: "number" },
			},
			required: ["name"],
		};
		const args = { name: "Alice", age: 30 };
		expect(validateToolArgs(args, schema)).toBe(null);
	});

	it("should fail for missing required argument", () => {
		const schema = {
			type: "object",
			properties: {
				name: { type: "string" },
			},
			required: ["name"],
		};
		const args = {};
		expect(validateToolArgs(args, schema)).toContain("Missing required field");
	});

	it("should fail for wrong type", () => {
		const schema = {
			type: "object",
			properties: {
				age: { type: "number" },
			},
		};
		const args = { age: "not a number" };
		expect(validateToolArgs(args, schema)).toContain('expected type "number"');
	});
});
