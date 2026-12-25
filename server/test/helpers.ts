import { createHash } from "node:crypto";
import { openDb } from "../src/db.ts";
import { type Config, createApp } from "../src/app.ts";
import { LogMailer } from "../src/mail.ts";
import { createSession, createUser } from "../src/auth.ts";

/**
 * Undoes the migration for gifts for any number of people (claim_also, claims.private), putting claims.also_list_id
 * back as it was, for a test that runs older migrations again.
 */
export const UNDO_GIFTS_FOR_MANY =
  "DROP TABLE claim_also; ALTER TABLE claims DROP COLUMN private; ALTER TABLE claims ADD COLUMN also_list_id TEXT REFERENCES lists(id) ON DELETE SET NULL; CREATE INDEX claims_also_list ON claims(also_list_id);";

/** Undoes the migration for plans, and the ones after it. */
export const UNDO_PLANS = "DROP TABLE item_listed; DROP TABLE card_photos; DROP TABLE card_people; DROP TABLE cards; DROP TABLE plan_news; DROP TABLE plan_asks; DROP TABLE openings; DROP TABLE item_owners; DROP TABLE plan_after; DROP TABLE plan_packed; DROP TABLE plan_own; DROP TABLE plan_bringers; DROP TABLE plan_bringing; DROP TABLE plan_needs; DROP TABLE plan_keys; DROP TABLE plan_people; DROP TABLE plans;";

/**
 * Undoes every migration after the one for gifts for any number of people, newest first, so a test that runs
 * older migrations again starts from a database that hasn't run them. AFTER_GIFTS_FOR_MANY is how many there are:
 * add a new migration's undo here, and count it, and every such test keeps working. (The one that empties price_checks
 * has nothing to undo.)
 */
export const UNDO_AFTER_GIFTS_FOR_MANY = UNDO_PLANS + " ALTER TABLE users DROP COLUMN birthday; ALTER TABLE users DROP COLUMN christmas; ALTER TABLE occasions DROP COLUMN on_date; ALTER TABLE occasions DROP COLUMN yearly; ALTER TABLE claims DROP COLUMN reveal_on; ALTER TABLE claims DROP COLUMN for_name; ALTER TABLE lists DROP COLUMN archived; ALTER TABLE buying_status DROP COLUMN done_until; ALTER TABLE draws DROP COLUMN name; DROP TABLE draw_out; ALTER TABLE users DROP COLUMN password_hash; ALTER TABLE users DROP COLUMN password_failures; ALTER TABLE users DROP COLUMN password_blocked_until; DROP TABLE price_drops_told; DROP TABLE price_checks; DROP TABLE settlements; DROP TABLE claim_put_in; ALTER TABLE users DROP COLUMN paper; ALTER TABLE users DROP COLUMN ribbon; DROP TABLE picture_fills;";
export const AFTER_GIFTS_FOR_MANY = 14;

export const WEB = "https://frankiesimms.com/wishy/";
export const ORIGIN = "https://frankiesimms.com";
export const API = "https://wishy-api.frankiesimms.com";

/** A fresh app over an in-memory database, with a clock the test can move. `over` changes its settings. */
export function setup(start = new Date(2026, 11, 1, 12), over: Partial<Config> = {}) {
  const db = openDb(":memory:");
  const mailer = new LogMailer(false);
  const clock = { now: start };
  const app = createApp(db, mailer, {
    webUrl: WEB,
    apiUrl: API,
    adminEmails: new Set(["admin@example.com"]),
    tz: "America/New_York",
    secureCookies: true,
    now: () => clock.now,
    codesKey: Buffer.alloc(32, 7),
    ...over,
  });

  /** A signed-in person: `call` sends a request with their session cookie, as the web app would. */
  const person = (name: string) => {
    const user = createUser(db, `${name.toLowerCase()}@example.com`, clock.now, { name });
    const cookie = `wishy_session=${createSession(db, user.id, clock.now)}`;
    const call = async (method: string, path: string, body?: unknown) => {
      const res = await app.request(path, {
        method,
        headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const json = await res.json();
      return { status: res.status, json };
    };
    return { ...user, call, cookie };
  };

  return { db, app, mailer, clock, person };
}

/** Frankie's list, shared with Mum and Dad, with one item on it. */
export async function family() {
  const t = setup();
  const frankie = t.person("Frankie");
  const mum = t.person("Mum");
  const dad = t.person("Dad");
  const stranger = t.person("Stranger");
  const { json: created } = await frankie.call("POST", "/api/lists", { title: "Christmas 2026", revealOn: "2026-12-26" });
  const listId = created.id as string;
  // Frankie invites them by email, which is how people get connected.
  await frankie.call("POST", `/api/lists/${listId}/invite`, { email: "mum@example.com" });
  await frankie.call("POST", `/api/lists/${listId}/invite`, { email: "dad@example.com" });
  const { json: view } = await frankie.call("POST", `/api/lists/${listId}/items`, {
    title: "AeroPress Go",
    priceCents: 4000,
    priority: "really",
    links: [{ url: "https://www.rei.com/product/aeropress-go" }],
  });
  const itemId = view.items[0].id as string;
  return { ...t, frankie, mum, dad, stranger, listId, itemId };
}

export const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
export const VERIFIER = "a-pkce-code-verifier-that-is-long-enough-to-pass-0123456789";

/**
 * Connects Claude to someone's account the way claude.ai does: registers, sends them to authorize, they
 * tap Allow on the Connect page, and the code is traded for tokens. `tool` calls an MCP tool with them.
 */
export async function connectClaude(t: ReturnType<typeof setup>, who: ReturnType<ReturnType<typeof setup>["person"]>) {
  const reg = await t.app.request("/oauth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_name: "Claude", redirect_uris: [CALLBACK], token_endpoint_auth_method: "none" }),
  });
  const clientId = ((await reg.json()) as { client_id: string }).client_id;
  const query = {
    response_type: "code",
    client_id: clientId,
    redirect_uri: CALLBACK,
    code_challenge: createHash("sha256").update(VERIFIER).digest("base64url"),
    code_challenge_method: "S256",
    state: "st8",
  };
  const answer = await who.call("POST", "/api/oauth/answer", { query, allow: true });
  const code = new URL(answer.json.redirect).searchParams.get("code")!;
  const tokens = await token(t, { grant_type: "authorization_code", code, code_verifier: VERIFIER, client_id: clientId, redirect_uri: CALLBACK });
  const access = tokens.json.access_token as string;
  return { clientId, query, tokens: tokens.json, tool: (name: string, args: Record<string, unknown> = {}) => mcpTool(t, access, name, args) };
}

export async function token(t: ReturnType<typeof setup>, form: Record<string, string>) {
  const res = await t.app.request("/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString() });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

export async function mcpRequest(t: ReturnType<typeof setup>, access: string, method: string, params: Record<string, unknown> = {}) {
  return t.app.request("/mcp", {
    method: "POST",
    headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

/** A tool's answer: `text` as Claude reads it, `data` parsed when it's JSON, `error` when the tool refused. */
export async function mcpTool(t: ReturnType<typeof setup>, access: string, name: string, args: Record<string, unknown> = {}) {
  const res = await mcpRequest(t, access, "tools/call", { name, arguments: args });
  const body = (await res.json()) as { result?: { isError?: boolean; content: { text: string }[] }; error?: unknown };
  if (!body.result) throw new Error(`MCP error: ${JSON.stringify(body)}`);
  const text = body.result.content.map((c) => c.text).join("\n");
  let data: any;
  try {
    data = JSON.parse(text.slice(text.indexOf("{")));
  } catch {}
  return { text, data, error: !!body.result.isError, status: res.status };
}
