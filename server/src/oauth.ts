import { createHash, randomBytes } from "node:crypto";
import { type DB, newId, tx } from "./db.ts";
import type { Connection } from "../../shared/types.ts";

/**
 * OAuth 2.1 for the MCP endpoint (server/src/mcp.ts), so Claude can act as a signed-in person.
 *
 * - A client (Claude) registers itself (RFC 7591) with where to send people back to. Only public
 *   clients: no secret, and every code needs PKCE (S256).
 * - /oauth/authorize checks the request and sends the person to the web app's "Connect" page, which
 *   signs them in the usual way first. "Allow" there issues a one-time code (`issueCode`).
 * - The client trades the code for an access token and a refresh token (`exchange`). Refreshing
 *   replaces the refresh token, so each can be used once.
 * - Everything a person allowed is a grant. Settings, Advanced, lists them, and disconnecting one
 *   deletes it and its tokens. Codes and tokens are only kept as hashes.
 */

export const ACCESS_SECONDS = 60 * 60;
export const REFRESH_DAYS = 180;
const CODE_MS = 5 * 60_000;
const MAX_REDIRECTS = 5;
/** How many clients nobody has allowed yet are kept at once. A few are normal: connecting registers one first, then asks the person. */
export const MAX_WAITING = 500;
/** A client nobody has let in, and that isn't about to be: no grant, and no code waiting to be traded for one. */
const WAITING = `NOT EXISTS (SELECT 1 FROM oauth_grants WHERE client_id = oauth_clients.id) AND NOT EXISTS (SELECT 1 FROM oauth_codes WHERE client_id = oauth_clients.id)`;

/** An OAuth error, in the RFC's terms: `code` is its `error`, the message its `error_description`. */
export class OAuthError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const secret = () => randomBytes(32).toString("base64url");
const iso = (d: Date) => d.toISOString();

/** Somewhere a client can be sent back to: https anywhere, or http only on this computer (for a desktop app). */
function redirectOk(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 500) return false;
  try {
    const u = new URL(raw);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  } catch {
    return false;
  }
}

/** Keeps the clients nobody has allowed to MAX_WAITING. The oldest go first, but not in their first hour, when someone may be about to allow them. */
function makeRoom(db: DB, now: Date) {
  const { n } = db.prepare(`SELECT COUNT(*) AS n FROM oauth_clients WHERE ${WAITING}`).get() as { n: number };
  if (n < MAX_WAITING) return;
  const { changes } = db
    .prepare(`DELETE FROM oauth_clients WHERE id IN (SELECT id FROM oauth_clients WHERE created_at <= ? AND ${WAITING} ORDER BY created_at, rowid LIMIT ?)`)
    .run(iso(new Date(now.getTime() - 3600_000)), n - MAX_WAITING + 1);
  if (n - Number(changes) >= MAX_WAITING) throw new OAuthError("temporarily_unavailable", "Too many apps are waiting to be connected to Wishy. Wait an hour, then connect again.", 429);
}

export function registerClient(db: DB, body: Record<string, unknown>, now: Date) {
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > MAX_REDIRECTS || !uris.every(redirectOk)) {
    throw new OAuthError("invalid_redirect_uri", "redirect_uris must be 1 to 5 https addresses (or http on localhost).");
  }
  const method = body.token_endpoint_auth_method;
  if (method !== undefined && method !== "none") throw new OAuthError("invalid_client_metadata", "Only public clients are supported: token_endpoint_auth_method must be \"none\".");
  const name = typeof body.client_name === "string" && body.client_name.trim() ? body.client_name.trim().slice(0, 80) : "An app";
  const id = newId();
  makeRoom(db, now);
  db.prepare("INSERT INTO oauth_clients (id, name, redirect_uris, created_at) VALUES (?, ?, ?, ?)").run(id, name, JSON.stringify(uris), iso(now));
  return {
    client_id: id,
    client_id_issued_at: Math.floor(now.getTime() / 1000),
    client_name: name,
    redirect_uris: uris,
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  };
}

function client(db: DB, clientId: unknown) {
  const row = db.prepare("SELECT id, name, redirect_uris FROM oauth_clients WHERE id = ?").get(String(clientId ?? "")) as { id: string; name: string; redirect_uris: string } | undefined;
  if (!row) throw new OAuthError("invalid_client", "This app isn't registered with Wishy. Try connecting again from the app.");
  return { id: row.id, name: row.name, redirectUris: JSON.parse(row.redirect_uris) as string[] };
}

export interface AuthorizeRequest {
  clientId: string;
  clientName: string;
  redirectUri: string;
  challenge: string;
  state: string;
}

/** The client and where it asked to send the person back to, when both are good. Until they are, nothing can be sent back. */
export function checkClient(db: DB, q: Record<string, unknown>) {
  const c = client(db, q.client_id);
  const redirectUri = String(q.redirect_uri ?? "");
  if (!c.redirectUris.includes(redirectUri)) throw new OAuthError("invalid_request", "This app asked to send you somewhere it didn't register. Try connecting again from the app.");
  return { c, redirectUri };
}

/**
 * Checks an authorization request. A bad client or redirect address throws (the person is shown the
 * error, never sent anywhere); everything after that can be reported back to the client.
 */
export function checkAuthorize(db: DB, q: Record<string, unknown>): AuthorizeRequest {
  const { c, redirectUri } = checkClient(db, q);
  if (q.response_type !== "code") throw new OAuthError("unsupported_response_type", "Only response_type=code is supported.");
  const challenge = String(q.code_challenge ?? "");
  if (q.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) throw new OAuthError("invalid_request", "A PKCE code_challenge with method S256 is required.");
  return { clientId: c.id, clientName: c.name, redirectUri, challenge, state: typeof q.state === "string" ? q.state : "" };
}

const withParams = (uri: string, params: Record<string, string>) => {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  return u.toString();
};

/** "Allow": a one-time code for the client, as the address to send the person back to. */
export function issueCode(db: DB, userId: string, req: AuthorizeRequest, now: Date): string {
  const code = secret();
  db.prepare("INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, challenge, expires_at) VALUES (?, ?, ?, ?, ?, ?)").run(
    sha256(code),
    req.clientId,
    userId,
    req.redirectUri,
    req.challenge,
    iso(new Date(now.getTime() + CODE_MS)),
  );
  return withParams(req.redirectUri, { code, state: req.state });
}

/** "Cancel": back to the client, which hears that the person said no. */
export const denyRedirect = (req: AuthorizeRequest) => withParams(req.redirectUri, { error: "access_denied", state: req.state });

function tokensFor(db: DB, grantId: string, now: Date) {
  const access = secret();
  const refresh = secret();
  const add = db.prepare("INSERT INTO oauth_tokens (token_hash, grant_id, kind, expires_at) VALUES (?, ?, ?, ?)");
  add.run(sha256(access), grantId, "access", iso(new Date(now.getTime() + ACCESS_SECONDS * 1000)));
  add.run(sha256(refresh), grantId, "refresh", iso(new Date(now.getTime() + REFRESH_DAYS * 86400_000)));
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: refresh, scope: "wishy" };
}

/** The token endpoint: a code (with its PKCE verifier) or a refresh token, for new tokens. */
export function exchange(db: DB, form: Record<string, unknown>, now: Date) {
  // Not in one transaction: a refused code has to stay used up, and a throw would roll that back.
  if (form.grant_type === "authorization_code") return redeemCode(db, form, now);
  return tx(db, () => {
    if (form.grant_type === "refresh_token") {
      const hash = sha256(String(form.refresh_token ?? ""));
      const row = db
        .prepare("SELECT t.grant_id, t.expires_at, g.client_id FROM oauth_tokens t JOIN oauth_grants g ON g.id = t.grant_id WHERE t.token_hash = ? AND t.kind = 'refresh'")
        .get(hash) as { grant_id: string; expires_at: string; client_id: string } | undefined;
      if (!row || row.expires_at <= iso(now)) throw new OAuthError("invalid_grant", "The refresh token has expired or was already used. Connect again.");
      if (form.client_id !== undefined && form.client_id !== row.client_id) throw new OAuthError("invalid_grant", "The refresh token was issued to a different client.");
      db.prepare("DELETE FROM oauth_tokens WHERE token_hash = ?").run(hash);
      return tokensFor(db, row.grant_id, now);
    }
    throw new OAuthError("unsupported_grant_type", "grant_type must be authorization_code or refresh_token.");
  });
}

/** A code for tokens. It's used up whether or not the rest checks out. */
function redeemCode(db: DB, form: Record<string, unknown>, now: Date) {
  const row = db.prepare("SELECT client_id, user_id, redirect_uri, challenge, expires_at FROM oauth_codes WHERE code_hash = ?").get(sha256(String(form.code ?? ""))) as
    | { client_id: string; user_id: string; redirect_uri: string; challenge: string; expires_at: string }
    | undefined;
  // One use only, whatever happens next.
  if (row) db.prepare("DELETE FROM oauth_codes WHERE code_hash = ?").run(sha256(String(form.code)));
  if (!row || row.expires_at <= iso(now)) throw new OAuthError("invalid_grant", "The code has expired or was already used.");
  if (form.client_id !== undefined && form.client_id !== row.client_id) throw new OAuthError("invalid_grant", "The code was issued to a different client.");
  if (form.redirect_uri !== undefined && form.redirect_uri !== row.redirect_uri) throw new OAuthError("invalid_grant", "redirect_uri doesn't match the one the code was issued for.");
  const verifier = String(form.code_verifier ?? "");
  if (createHash("sha256").update(verifier).digest("base64url") !== row.challenge) throw new OAuthError("invalid_grant", "code_verifier doesn't match the code_challenge.");
  return tx(db, () => {
    // Connecting the same app again replaces its old connection, so Settings lists it once.
    db.prepare("DELETE FROM oauth_grants WHERE user_id = ? AND client_id = ?").run(row.user_id, row.client_id);
    const grantId = newId();
    db.prepare("INSERT INTO oauth_grants (id, client_id, user_id, created_at) VALUES (?, ?, ?, ?)").run(grantId, row.client_id, row.user_id, iso(now));
    return tokensFor(db, grantId, now);
  });
}

/** The person an access token acts for, or undefined when it isn't (or is no longer) good. */
export function userForAccessToken(db: DB, token: string, now: Date): string | undefined {
  const row = db
    .prepare(
      `SELECT g.id AS grant_id, g.user_id, g.last_used_at FROM oauth_tokens t JOIN oauth_grants g ON g.id = t.grant_id JOIN users u ON u.id = g.user_id
       WHERE t.token_hash = ? AND t.kind = 'access' AND t.expires_at > ? AND u.kept = 0`,
    )
    .get(sha256(token), iso(now)) as { grant_id: string; user_id: string; last_used_at: string | null } | undefined;
  if (!row) return undefined;
  // "Last used" in Settings is to the day, so it's written at most once an hour.
  if (!row.last_used_at || now.getTime() - Date.parse(row.last_used_at) > 3600_000) db.prepare("UPDATE oauth_grants SET last_used_at = ? WHERE id = ?").run(iso(now), row.grant_id);
  return row.user_id;
}

/** The apps someone has let in, newest first. */
export function connectionsOf(db: DB, userId: string): Connection[] {
  return db
    .prepare(
      `SELECT g.id, c.name, g.created_at AS connectedAt, g.last_used_at AS lastUsedAt FROM oauth_grants g JOIN oauth_clients c ON c.id = g.client_id
       WHERE g.user_id = ? ORDER BY g.created_at DESC, g.rowid DESC`,
    )
    .all(userId) as unknown as Connection[];
}

/** Disconnects an app: its tokens stop working at once. Someone else's grant is the same as none. */
export function disconnect(db: DB, userId: string, grantId: string) {
  db.prepare("DELETE FROM oauth_grants WHERE id = ? AND user_id = ?").run(grantId, userId);
}

/** Disconnects every app someone let in, and one they've just allowed that hasn't traded its code for tokens yet. */
export function disconnectAll(db: DB, userId: string) {
  db.prepare("DELETE FROM oauth_codes WHERE user_id = ?").run(userId);
  db.prepare("DELETE FROM oauth_grants WHERE user_id = ?").run(userId);
}

/** Clears expired codes and tokens, grants nothing can use anymore, and clients that never got a grant. Run with the hourly sweep. */
export function sweepOAuth(db: DB, now: Date) {
  const t = iso(now);
  db.prepare("DELETE FROM oauth_codes WHERE expires_at <= ?").run(t);
  db.prepare("DELETE FROM oauth_tokens WHERE expires_at <= ?").run(t);
  db.prepare("DELETE FROM oauth_grants WHERE NOT EXISTS (SELECT 1 FROM oauth_tokens WHERE grant_id = oauth_grants.id)").run();
  db.prepare(`DELETE FROM oauth_clients WHERE created_at <= ? AND ${WAITING}`).run(iso(new Date(now.getTime() - 86400_000)));
}
