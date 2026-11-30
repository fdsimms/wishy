import { openDb } from "../src/db.ts";
import { createApp } from "../src/app.ts";
import { LogMailer } from "../src/mail.ts";
import { createSession, createUser } from "../src/auth.ts";

export const WEB = "https://frankiesimms.com/wishy/";
export const ORIGIN = "https://frankiesimms.com";

/** A fresh app over an in-memory database, with a clock the test can move. */
export function setup(start = new Date(2026, 11, 1, 12)) {
  const db = openDb(":memory:");
  const mailer = new LogMailer(false);
  const clock = { now: start };
  const app = createApp(db, mailer, {
    webUrl: WEB,
    adminEmails: new Set(["admin@example.com"]),
    tz: "America/New_York",
    secureCookies: true,
    now: () => clock.now,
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
