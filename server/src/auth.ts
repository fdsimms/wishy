import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { disconnectAll } from "./oauth.ts";
import { nextPaper } from "./papers.ts";

export const SESSION_DAYS = 180;
export const SIGN_IN_MINUTES = 15;
export const INVITE_DAYS = 7;
const MAX_CODE_ATTEMPTS = 5;
export const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;
const MAX_PASSWORD_FAILURES = 10;
const PASSWORD_BLOCK_MINUTES = 15;
const MAX_EMAILS_PER_HOUR = 5;
/** Sign-in emails to one address in 24 hours. Someone setting up a few devices, with several tries at each, needs about ten. */
export const MAX_EMAILS_PER_DAY = 20;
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
  /** 1 once they've set a password. */
  has_password?: number;
}

export function normalizeEmail(raw: unknown): string {
  const email = String(raw ?? "").trim().toLowerCase();
  // The length first, so the pattern is only ever tried on something short.
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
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
  db.prepare("INSERT INTO users (id, email, name, suggested_name, invited_by, created_at, paper) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    id,
    email,
    name,
    opts.suggestedName ?? null,
    opts.invitedBy ?? null,
    iso(now),
    nextPaper(db),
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
    const day = db.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE user_id = ? AND invited_by IS NULL AND created_at > ?").get(userId, iso(addMs(now, -86400_000))) as { n: number };
    if (day.n >= MAX_EMAILS_PER_DAY) throw new HttpError(429, "Too many sign-in emails were sent to this address today. Try again tomorrow.");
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

/** Checks a typed code against the newest unused sign-in for that email. Invites are passed over: their email has a link and no code. */
export function redeemCode(db: DB, email: string, code: string, now: Date): string | null {
  return tx(db, () => {
    const row = db
      .prepare(
        `SELECT t.id, t.user_id, t.code_hash, t.attempts FROM login_tokens t JOIN users u ON u.id = t.user_id
         WHERE u.email = ? AND t.invited_by IS NULL AND t.used_at IS NULL AND t.expires_at > ? ORDER BY t.created_at DESC, t.rowid DESC LIMIT 1`,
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

export function sessionUser(db: DB, raw: string | undefined, now: Date): UserRow | null {
  if (!raw) return null;
  const row = db
    .prepare("SELECT u.id, u.email, u.name, u.suggested_name, u.tour_seen_at, u.reminders, u.password_hash != '' AS has_password FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ? AND s.expires_at > ?")
    .get(sha256(raw), iso(now)) as UserRow | undefined;
  return row ?? null;
}

export function endSession(db: DB, raw: string | undefined) {
  if (raw) db.prepare("DELETE FROM sessions WHERE id_hash = ?").run(sha256(raw));
}

/**
 * Clears sessions that have run out, and sign-in links and codes a day after they stopped working (issueLoginToken counts the
 * last day's). Run with the hourly sweep.
 */
export function sweepSignIns(db: DB, now: Date) {
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(iso(now));
  db.prepare("DELETE FROM login_tokens WHERE expires_at <= ?").run(iso(addMs(now, -86400_000)));
}

// ===== passwords =====

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;

/**
 * Hashing takes a while on purpose, so it runs beside everything else the server is doing. One at a time: each needs 16 MB,
 * and the machine has one processor, so several at once wouldn't finish any sooner.
 */
let hashing: Promise<unknown> = Promise.resolve();
function hashWith(password: string, salt: Buffer): Promise<Buffer> {
  const mine = hashing.then(() => scryptAsync(password.normalize("NFKC"), salt, 32));
  hashing = mine.catch(() => {});
  return mine;
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64url")}$${(await hashWith(password, salt)).toString("base64url")}`;
}

async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [kind, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64url");
  const got = await hashWith(password, Buffer.from(salt, "base64url"));
  return want.length === got.length && timingSafeEqual(want, got);
}

// Checked for an address with no account too, so the answer takes as long either way.
const NO_ACCOUNT = hashPassword(randomBytes(8).toString("hex"));

/**
 * Sets (or changes) someone's password. Anywhere else they were signed in is signed out, and the apps they connected
 * (oauth.ts) are disconnected. `keep` is the session it was asked from, which stays signed in, and has to be signed in still
 * once the password is hashed: another device may have changed it in that moment.
 */
export async function setPassword(db: DB, userId: string, password: unknown, keep: string | undefined): Promise<void> {
  if (typeof password !== "string" || password.length < MIN_PASSWORD) throw new HttpError(400, `Use at least ${MIN_PASSWORD} characters for your password.`);
  if (password.length > MAX_PASSWORD) throw new HttpError(400, `Use ${MAX_PASSWORD} characters or fewer for your password.`);
  const hash = await hashPassword(password);
  tx(db, () => {
    if (!db.prepare("SELECT 1 FROM sessions WHERE id_hash = ? AND user_id = ?").get(sha256(keep ?? ""), userId)) throw new HttpError(401, "Sign in to continue.");
    db.prepare("UPDATE users SET password_hash = ?, password_failures = 0, password_blocked_until = '' WHERE id = ?").run(hash, userId);
    db.prepare("DELETE FROM sessions WHERE user_id = ? AND id_hash != ?").run(userId, sha256(keep ?? ""));
    disconnectAll(db, userId);
  });
}

/**
 * Checks an email and password. Returns the user it signs in, or null when either is wrong: the same answer for an address with
 * no account, or no password, or one blocked for too many tries, so it doesn't say who has an account. After
 * MAX_PASSWORD_FAILURES wrong tries the password is refused for PASSWORD_BLOCK_MINUTES (the emailed link still works).
 */
export async function checkPassword(db: DB, email: string, password: unknown, now: Date): Promise<string | null> {
  const pw = typeof password === "string" && password.length <= MAX_PASSWORD ? password : "";
  const find = () =>
    db.prepare("SELECT id, kept, password_hash, password_failures, password_blocked_until FROM users WHERE email = ?").get(email) as
      | { id: string; kept: number; password_hash: string; password_failures: number; password_blocked_until: string }
      | undefined;
  const asked = find();
  const usable = !!asked && !asked.kept && asked.password_hash !== "";
  const matches = await passwordMatches(pw, asked && usable ? asked.password_hash : await NO_ACCOUNT);
  // Read again: other tries may have been counted meanwhile, or the password changed.
  const row = find();
  if (!row || row.password_hash !== asked?.password_hash) return null;
  if (row.password_blocked_until > iso(now)) return null;
  if (usable && matches) {
    if (row.password_failures) db.prepare("UPDATE users SET password_failures = 0, password_blocked_until = '' WHERE id = ?").run(row.id);
    return row.id;
  }
  const failures = row.password_failures + 1;
  if (failures >= MAX_PASSWORD_FAILURES) {
    db.prepare("UPDATE users SET password_failures = 0, password_blocked_until = ? WHERE id = ?").run(iso(addMs(now, PASSWORD_BLOCK_MINUTES * 60_000)), row.id);
  } else {
    db.prepare("UPDATE users SET password_failures = ? WHERE id = ?").run(failures, row.id);
  }
  return null;
}
