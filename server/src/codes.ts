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

/** Encrypts `text` for one row: `row` (its id) is part of the check, so what's inside one gift can't be read as another's. */
export function seal(key: Buffer, row: string, text: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(row));
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return `1.${Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url")}`;
}

/** What `seal` was given, or null when this key didn't seal it for this row. */
export function unseal(key: Buffer, row: string, sealed: string): string | null {
  try {
    const [version, body] = sealed.split(".");
    if (version !== "1") return null;
    const bytes = Buffer.from(body, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(row)).setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
