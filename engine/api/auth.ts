import { randomUUID } from "node:crypto";
import { compare, hash } from "bcryptjs";
import jwt from "jsonwebtoken";
import { db } from "../db";
import type { AdminUser } from "../shared/types";

const JWT_SECRET = process.env.JWT_SECRET || "fallback-dev-secret-change-me";

export const AuthService = {
	/**
	 * Check if the system is initialized (has at least one admin user).
	 */
	async isInitialized(): Promise<boolean> {
		const result = await db.execute(
			"SELECT COUNT(*) as count FROM admin_users",
		);
		const count = Number(result.rows[0]?.count ?? 0);
		return count > 0;
	},

	/**
	 * Create the first admin user. Fails if users already exist.
	 */
	async setup(email: string, password: string): Promise<AdminUser> {
		if (await this.isInitialized()) {
			throw new Error("System already initialized.");
		}

		if (password.length < 8) {
			throw new Error("Password must be at least 8 characters.");
		}

		const id = `user_${randomUUID()}`;
		const passwordHash = await hash(password, 10);
		const now = Date.now();

		await db.execute({
			sql: `INSERT INTO admin_users (id, email, password_hash, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)`,
			args: [id, email, passwordHash, now, now],
		});

		return { id, email, created_at: now, updated_at: now };
	},

	/**
	 * Validate credentials and return a session token.
	 */
	async login(
		email: string,
		password: string,
	): Promise<{ token: string; user: AdminUser }> {
		const result = await db.execute({
			sql: "SELECT * FROM admin_users WHERE email = ?",
			args: [email],
		});

		const user = result.rows[0] as unknown as
			| (AdminUser & { password_hash: string })
			| undefined;
		if (!user) {
			throw new Error("Invalid email or password.");
		}

		const valid = await compare(password, user.password_hash);
		if (!valid) {
			throw new Error("Invalid email or password.");
		}

		const token = jwt.sign(
			{ id: user.id, email: user.email, type: "admin" },
			JWT_SECRET,
			{ expiresIn: "7d" },
		);

		const { password_hash, ...safeUser } = user;
		return { token, user: safeUser };
	},

	/**
	 * Verify a session token and return the user payload.
	 */
	verify(token: string): jwt.JwtPayload | string {
		return jwt.verify(token, JWT_SECRET);
	},
};
