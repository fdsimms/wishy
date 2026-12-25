import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

// What's inside a gift to open in Wishy (openings.ts) is encrypted before it's saved, so a copy of the database, or
// someone looking through it, doesn't give away a gift card's code. The key is a file beside the database that the
// server makes the first time it starts. It isn't in the daily copies (backups.ts): without this file, what's
// inside every wrapped gift can't be read again.

/** The server's key, made the first time. It's written under another name and renamed, so a half-written one is never used. */
export function loadCodesKey(path: string): Buffer {
  if (!existsSync(path)) {
    const partial = `${path}.partial`;
    writeFileSync(partial, randomBytes(32).toString("base64"), { mode: 0o600 });
    renameSync(partial, path);
  }
  const key = Buffer.from(readFileSync(path, "utf8").trim(), "base64");
  if (key.length !== 32) throw new Error(`${path} isn't a key this server made.`);
  return key;
}

/** Encrypts `data` for one row: `row` (its id) is part of the check, so what's inside one gift can't be read as another's. */
export function sealBytes(key: Buffer, row: string, data: Uint8Array): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(row));
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

/** What `sealBytes` was given, or null when this key didn't seal it for this row. */
export function unsealBytes(key: Buffer, row: string, sealed: Uint8Array): Buffer | null {
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(row)).setAuthTag(sealed.subarray(12, 28));
    return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]);
  } catch {
    return null;
  }
}

/** `sealBytes` for text, as text. */
export const seal = (key: Buffer, row: string, text: string): string => `1.${sealBytes(key, row, Buffer.from(text, "utf8")).toString("base64url")}`;

/** What `seal` was given, or null when this key didn't seal it for this row. */
export function unseal(key: Buffer, row: string, sealed: string): string | null {
  const [version, body] = sealed.split(".");
  if (version !== "1" || !body) return null;
  return unsealBytes(key, row, Buffer.from(body, "base64url"))?.toString("utf8") ?? null;
}
