import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";

export const SESSION_DAYS = 180;
export const SIGN_IN_MINUTES = 15;
export const INVITE_DAYS = 7;
const MAX_CODE_ATTEMPTS = 5;
const MAX_EMAILS_PER_HOUR = 5;
const MAX_INVITES_PER_HOUR = 60;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const iso = (d: Date) => d.toISOString();
const addMs = (d: Date, ms: number) => new Date(d.getTime() + ms);

export interface UserRow {
  id: string;
  email: string;
  name: string | null;
  suggested_name?: string | null;
  tour_seen_at?: string | null;
  /** 1 for someone whose list others look after. They never sign in. */
  kept?: number;
  /** 0 when they've turned reminder emails off. */
  reminders?: number;
}

export function normalizeEmail(raw: unknown): string {
  const email = String(raw ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) {
    throw new HttpError(400, "That email address doesn't look right. Check it and try again.");
  }
  return email;
}

export function findUserByEmail(db: DB, email: string): UserRow | undefined {
  return db.prepare("SELECT id, email, name, kept FROM users WHERE email = ?").get(email) as UserRow | undefined;
}

export function createUser(
  db: DB,
  email: string,
  now: Date,
  opts: { name?: string | null; suggestedName?: string | null; invitedBy?: string | null } = {},
): UserRow {
  const id = newId();
  const name = opts.name ?? null;
  db.prepare("INSERT INTO users (id, email, name, suggested_name, invited_by, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
    id,
    email,
    name,
    opts.suggestedName ?? null,
    opts.invitedBy ?? null,
    iso(now),
  );
  return { id, email, name };
}

/**
 * Makes a one-time sign-in link token and a 6-digit code for the same sign-in, so it works when
 * the email is opened on a different device than the one signing in.
 */
export function issueLoginToken(db: DB, userId: string, now: Date, ttlMs: number, invitedBy: string | null = null) {
  // Invites are counted for whoever sends them, apart from the emails a person asks for themselves. Counted
  // together, anyone could stop someone signing in by inviting them over and over.
  const since = iso(addMs(now, -3600_000));
  if (invitedBy) {
    const sent = db.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE invited_by = ? AND created_at > ?").get(invitedBy, since) as { n: number };
    const toThem = db.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE invited_by = ? AND user_id = ? AND created_at > ?").get(invitedBy, userId, since) as { n: number };
    if (toThem.n >= MAX_EMAILS_PER_HOUR) throw new HttpError(429, "You've sent this person several emails in the last hour. Wait an hour, then try again.");
    if (sent.n >= MAX_INVITES_PER_HOUR) throw new HttpError(429, "You've sent a lot of invites in the last hour. Wait an hour, then try again.");
  } else {
    const recent = db.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE user_id = ? AND invited_by IS NULL AND created_at > ?").get(userId, since) as { n: number };
    if (recent.n >= MAX_EMAILS_PER_HOUR) throw new HttpError(429, "Too many sign-in emails were sent to this address. Wait an hour, then try again.");
  }
  const token = randomBytes(24).toString("base64url");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  db.prepare(
    "INSERT INTO login_tokens (id, user_id, token_hash, code_hash, expires_at, created_at, invited_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(newId(), userId, sha256(token), sha256(code), iso(addMs(now, ttlMs)), iso(now), invitedBy);
  return { token, code };
}

/** Uses up a link token. Returns the user it signs in, or null when it's unknown, used or expired. */
export function redeemToken(db: DB, token: string, now: Date): string | null {
  return tx(db, () => {
    const row = db
      .prepare("SELECT id, user_id FROM login_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?")
      .get(sha256(token), iso(now)) as { id: string; user_id: string } | undefined;
    if (!row) return null;
    db.prepare("UPDATE login_tokens SET used_at = ? WHERE id = ?").run(iso(now), row.id);
    return row.user_id;
  });
}

/** Checks a typed code against the newest unused sign-in for that email. */
export function redeemCode(db: DB, email: string, code: string, now: Date): string | null {
  return tx(db, () => {
    const row = db
      .prepare(
        `SELECT t.id, t.user_id, t.code_hash, t.attempts FROM login_tokens t JOIN users u ON u.id = t.user_id
         WHERE u.email = ? AND t.used_at IS NULL AND t.expires_at > ? ORDER BY t.created_at DESC, t.rowid DESC LIMIT 1`,
      )
      .get(email, iso(now)) as { id: string; user_id: string; code_hash: string; attempts: number } | undefined;
    if (!row || row.attempts >= MAX_CODE_ATTEMPTS) return null;
    const ok = timingSafeEqual(Buffer.from(sha256(code.trim())), Buffer.from(row.code_hash));
    if (!ok) {
      db.prepare("UPDATE login_tokens SET attempts = attempts + 1 WHERE id = ?").run(row.id);
      return null;
    }
    db.prepare("UPDATE login_tokens SET used_at = ? WHERE id = ?").run(iso(now), row.id);
    return row.user_id;
  });
}

export function createSession(db: DB, userId: string, now: Date): string {
  const raw = randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO sessions (id_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    sha256(raw),
    userId,
    iso(addMs(now, SESSION_DAYS * 86400_000)),
    iso(now),
  );
  return raw;
}

/** Whoever uses Wishy at least once every SESSION_DAYS stays signed in: each day of use pushes the end out again. */
export function sessionUser(db: DB, raw: string | undefined, now: Date): UserRow | null {
  if (!raw) return null;
  const hash = sha256(raw);
  const row = db
    .prepare("SELECT u.id, u.email, u.name, u.suggested_name, u.tour_seen_at, u.reminders FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ? AND s.expires_at > ?")
    .get(hash, iso(now)) as UserRow | undefined;
  if (row) {
    // Only when it's a day behind, so most requests write nothing.
    db.prepare("UPDATE sessions SET expires_at = ? WHERE id_hash = ? AND expires_at < ?").run(
      iso(addMs(now, SESSION_DAYS * 86400_000)),
      hash,
      iso(addMs(now, (SESSION_DAYS - 1) * 86400_000)),
    );
  }
  return row ?? null;
}

export function endSession(db: DB, raw: string | undefined) {
  if (raw) db.prepare("DELETE FROM sessions WHERE id_hash = ?").run(sha256(raw));
}
