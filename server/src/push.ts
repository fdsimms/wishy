import { Agent } from "node:https";
import { sendNotification } from "web-push";
import type { DB } from "./db.ts";
import { newId } from "./db.ts";
import { HttpError } from "./errors.ts";
import { mayConnect, publicLookup } from "./preview.ts";
import { DONE_BUYING, canView, getList, person } from "./views.ts";

// Notifications on a phone or browser that asked for them ("Notify this device" in the account menu).
// They say the same as the emails already do, to the same people: a watcher hears about new things on a
// list, and someone buying for a list hears about a new comment on it. Never the list's owner, and never
// anything about who is getting what. The message is encrypted to the device, so the push services
// (Apple, Google, Mozilla) that carry it can't read it.
//
// Where a device's notifications go is an address its browser gives, and any browser's service will do. The server connects to
// it through the same guard as a page someone pastes (preview.ts), so it's never an address on a private network.

export interface Push {
  title: string;
  body: string;
  /** Where tapping it goes, as a path under the web app (`#/list/<id>`). */
  url: string;
}

export interface PushSender {
  /** The key the browser needs to subscribe, or null when push isn't set up on this server. */
  publicKey: string | null;
  /** Sends to one device. Resolves false when the device is gone for good (the browser forgot it), so it can be dropped. */
  send(sub: { endpoint: string; p256dh: string; auth: string }, push: Push): Promise<boolean>;
}

const guarded = new Agent({ lookup: publicLookup });

/** The address a browser gave for its notifications, when it's one the server may connect to. */
function pushAddress(raw: string): URL | null {
  if (raw.length > 1000 || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  return url.protocol === "https:" && mayConnect(url) ? url : null;
}

/** Sends through the push services with this server's VAPID keys (`npx web-push generate-vapid-keys` makes a pair). */
export class WebPushSender implements PushSender {
  publicKey: string;
  private privateKey: string;
  private subject: string;
  constructor(publicKey: string, privateKey: string, subject: string) {
    this.publicKey = publicKey;
    this.privateKey = privateKey;
    this.subject = subject;
  }
  async send(sub: { endpoint: string; p256dh: string; auth: string }, push: Push): Promise<boolean> {
    // Checked again for one saved before this was, and dropped if it isn't one: nothing could ever be sent there.
    if (!pushAddress(sub.endpoint)) return false;
    try {
      await sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(push), {
        vapidDetails: { subject: this.subject, publicKey: this.publicKey, privateKey: this.privateKey },
        TTL: 24 * 3600,
        timeout: 10_000,
        agent: guarded,
      });
      return true;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) return false;
      throw e;
    }
  }
}

/** Used when no VAPID keys are set: push is off, and the app doesn't offer it. */
export class NoPush implements PushSender {
  publicKey = null;
  async send(): Promise<boolean> {
    return true;
  }
}

export function subscribe(db: DB, userId: string, body: Record<string, unknown>, now: string) {
  const keys = body.keys as Record<string, unknown> | undefined;
  const endpoint = body.endpoint;
  const p256dh = keys?.p256dh;
  const auth = keys?.auth;
  if (typeof endpoint !== "string" || typeof p256dh !== "string" || typeof auth !== "string" || !pushAddress(endpoint) || p256dh.length > 200 || auth.length > 100) {
    throw new HttpError(400, "Couldn't turn on notifications on this device. Try again.");
  }
  // The same device signing in as someone else becomes theirs, so the last person to turn it on is the one it tells.
  db.prepare(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
  ).run(newId(), userId, endpoint, p256dh, auth, now);
}

export function unsubscribe(db: DB, userId: string, endpoint: unknown) {
  if (typeof endpoint !== "string") throw new HttpError(400, "Couldn't turn off notifications on this device. Try again.");
  db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?").run(endpoint, userId);
}

/** Sends to every device a person has turned notifications on for, dropping any the browser has forgotten. A failure is logged and not retried. */
export async function notify(db: DB, sender: PushSender, userId: string, push: Push) {
  if (!sender.publicKey) return;
  const subs = db.prepare("SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?").all(userId) as { id: string; endpoint: string; p256dh: string; auth: string }[];
  for (const sub of subs) {
    try {
      if (!(await sender.send(sub, push))) db.prepare("DELETE FROM push_subscriptions WHERE id = ?").run(sub.id);
    } catch (e) {
      console.error("Couldn't send a notification:", e);
    }
  }
}

/**
 * Tells the people buying for a list that someone commented. That is whoever can see the list, other than the
 * commenter and the list's owner (who never gets comments), and who has a gift on it or is watching it.
 */
export async function notifyComment(db: DB, sender: PushSender, listId: string, commenterId: string, webUrl: string, today: string) {
  const list = getList(db, listId);
  if (!list || !sender.publicKey) return;
  const people = db
    .prepare(
      `SELECT DISTINCT user_id FROM (
         SELECT g.user_id FROM claims c JOIN claim_givers g ON g.claim_id = c.id WHERE c.list_id = ?
         UNION SELECT b.user_id FROM buying_status b WHERE b.list_id = ? AND b.watching_since IS NOT NULL AND NOT ${DONE_BUYING}
       )`,
    )
    .all(listId, listId, today) as { user_id: string }[];
  const who = person(db, commenterId).name;
  for (const { user_id } of people) {
    if (user_id === commenterId || user_id === list.owner_id || !canView(db, list, user_id)) continue;
    await notify(db, sender, user_id, { title: "New comment", body: `${who} commented on ${person(db, list.owner_id).name}'s list.`, url: `${webUrl}#/list/${listId}` });
  }
}
