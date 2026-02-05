import {
	createCipheriv,
	createDecipheriv,
	randomBytes,
	scryptSync,
} from "node:crypto";

const ALGORITHM = "aes-256-cbc";
const IV_LENGTH = 16;

export function encrypt(text: string, key: string): Buffer {
	const iv = randomBytes(IV_LENGTH);
	// Derive a 32-byte key from the provided string using a salt
	// In a real production app, we might want a static salt or handle it differently,
	// but for this runtime, we'll derive it from the user-provided encryption key.
	const derivedKey = scryptSync(key, "pocket-salt", 32);
	const cipher = createCipheriv(ALGORITHM, derivedKey, iv);
	let encrypted = cipher.update(text, "utf8");
	encrypted = Buffer.concat([encrypted, cipher.final()]);
	// Prepend IV to the encrypted data
	return Buffer.concat([iv, encrypted]);
}

export function decrypt(data: Buffer, key: string): string {
	const iv = data.subarray(0, IV_LENGTH);
	const encryptedText = data.subarray(IV_LENGTH);
	const derivedKey = scryptSync(key, "pocket-salt", 32);
	const decipher = createDecipheriv(ALGORITHM, derivedKey, iv);
	let decrypted = decipher.update(encryptedText);
	decrypted = Buffer.concat([decrypted, decipher.final()]);
	return decrypted.toString("utf8");
}
