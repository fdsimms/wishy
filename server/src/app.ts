import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { bodyLimit } from "hono/body-limit";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { DB } from "./db.ts";
import { HttpError } from "./errors.ts";
import { NoPush, notify, notifyComment, subscribe as pushSubscribe, unsubscribe as pushUnsubscribe, type PushSender } from "./push.ts";
import { type Mailer, sendOrLog, drawBrokenEmail, drawDroppedEmail, drawEmail, accountDeletedEmail, groupInviteEmail, inviteEmail, itemChangedEmail, listDeletedEmail, passwordEmail, signInEmail, takeoverEmail } from "./mail.ts";
import * as auth from "./auth.ts";
import * as act from "./actions.ts";
import { aboutsFor, alsoListsOf, giftableList, getList, canView, budgetsOf, doneBuyingFor, isCurrentGift, groupsOf, homeView, listView, partnerOf, peopleOf, person, pronounsOf, savedIdeasOf, shoppingView, todayIn, viewableList } from "./views.ts";
import { owedOf, settleUp } from "./settle.ts";
import { fetchPreview } from "./preview.ts";
import { MAX_PICTURE_BYTES, addPicture, pictureFor } from "./pictures.ts";
import { cancelDraw, drawsOf, drawsWith, needsMending, runDraw } from "./draws.ts";
import { OAuthError, checkAuthorize, connectionsOf, denyRedirect, disconnect, issueCode } from "./oauth.ts";
import { mountConnect } from "./connect.ts";
import { mountPlans } from "./planRoutes.ts";
import { addCard, addPhoto, cardsOf, dropCard, insideOf, photoOf, tellCardAdded, updateCard, useCard } from "./cards.ts";
import { insideFor, openIt, remindToOpen, tellNewlyArrived, wrapGift, wrapNew } from "./openings.ts";
import { PER_HOUR, clientOf, createLimiter } from "./limits.ts";
import type { Me, PriceCheck, ShoppingView } from "../../shared/types.ts";

export interface Config {
  /** Where the web app lives, e.g. https://frankiesimms.com/wishy/ (links in emails point here). */
  webUrl: string;
  /** Where this API is, e.g. https://wishy-api.frankiesimms.com: OAuth and the MCP endpoint name themselves with it. */
  apiUrl: string;
  /** Emails that can always sign in, which is how the first account gets made. Everyone else is invited. */
  adminEmails: Set<string>;
  /** The time zone a list's reveal date is in. */
  tz: string;
  secureCookies: boolean;
  /** Running on Fly, whose proxy says which connection a request came from (limits.ts). */
  onFly?: boolean;
  /** How often one connection can try to sign in (limits.ts). Only tests change it. */
  perHour?: Partial<typeof PER_HOUR>;
  now?: () => Date;
  /** Sends notifications to phones and browsers. Absent means push is off. */
  push?: PushSender;
  /** What's inside a gift to open in Wishy is encrypted with this (codes.ts). Without it, nothing can be wrapped or opened. */
  codesKey?: Buffer | null;
}

const COOKIE = "wishy_session";
type Env = { Variables: { user: auth.UserRow } };

export function createApp(db: DB, mailer: Mailer, config: Config) {
  const now = config.now ?? (() => new Date());
  const push = config.push ?? new NoPush();
  act.useClock(now);
  const webOrigin = new URL(config.webUrl).origin;
  const app = new Hono<Env>();
  const linkTo = (hash: string) => `${config.webUrl}#/${hash}`;

  /** Emails nobody is waiting on (a change notice): a failure is logged, never shown. */
  const sendQuietly = (email: Parameters<Mailer["send"]>[0]) => {
    void sendOrLog(mailer, email);
  };

  const perHour = { ...PER_HOUR, ...config.perHour };
  const limits = { emails: createLimiter(perHour.emails, now), codes: createLimiter(perHour.codes, now), passwords: createLimiter(perHour.passwords, now), apps: createLimiter(perHour.apps, now) };
  /** The internet connection a request came from. The socket is the Node server's, so there's none in a test. */
  const from = (c: Context) => clientOf(c.req.header("Fly-Client-IP"), (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket?.remoteAddress, !!config.onFly);

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
    if (err instanceof OAuthError) return c.json({ error: err.message }, 400);
    console.error(err);
    return c.json({ error: "Something went wrong on the server. Try again in a minute." }, 500);
  });

  app.get("/health", (c) => c.text("ok"));

  // Nothing the app sends is bigger than a picture.
  app.use("/api/*", bodyLimit({ maxSize: MAX_PICTURE_BYTES + 100_000, onError: () => { throw new HttpError(400, "That's too big to send. Try something smaller."); } }));
  app.use("/api/*", cors({ origin: webOrigin, credentials: true, allowMethods: ["GET", "POST", "PATCH", "PUT", "DELETE"], allowHeaders: ["Content-Type"] }));

  // The session cookie is SameSite=Lax, which still lets another frankiesimms.com subdomain send it.
  // So a request that changes anything has to come from the web app itself.
  app.use("/api/*", async (c, next) => {
    if (c.req.method !== "GET" && c.req.method !== "OPTIONS" && c.req.header("Origin") !== webOrigin) {
      throw new HttpError(403, "Something went wrong. Close this and try again.");
    }
    await next();
  });

  const issueQuietly = (userId: string) => {
    try {
      return auth.issueLoginToken(db, userId, now(), auth.SIGN_IN_MINUTES * 60_000);
    } catch (e) {
      if (e instanceof HttpError && e.status === 429) return undefined;
      throw e;
    }
  };
  const body = async (c: Context) => {
    try {
      const b = await c.req.json();
      return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };

  // The cookie is the only copy of the session, on purpose. One in the page's storage was tried and taken out (#140): any
  // script on the page could read it. If someone keeps being asked for a code, find out what they saw first.
  const startSession = (c: Context, userId: string) => {
    setCookie(c, COOKIE, auth.createSession(db, userId, now()), {
      httpOnly: true,
      secure: config.secureCookies,
      sameSite: "Lax",
      path: "/",
      maxAge: auth.SESSION_DAYS * 86400,
    });
  };

  // ===== signing in =====

  app.post("/api/auth/start", async (c) => {
    const b = await body(c);
    const email = auth.normalizeEmail(b.email);
    if (!limits.emails.take(from(c))) {
      throw new HttpError(429, "Too many sign-in emails were asked for from your internet connection. Wait an hour, then try again, or sign in with your password if you have one.");
    }
    // Signing in on the way to connecting Claude, or to a plan (joining it, or invited to it): the link goes on to that page
    // with the same request. Only those, so the email can't be made to send anyone anywhere else.
    const next = typeof b.next === "string" && b.next.length <= 2000 && /^(connect\?[\w.~%&=+-]*|(join|plan)\/[\w-]+)$/.test(b.next) ? `/${b.next}` : "";
    let user = auth.findUserByEmail(db, email);
    if (!user && config.adminEmails.has(email)) user = auth.createUser(db, email, now());
    // Someone whose list others look after never signs in.
    if (user?.kept) user = undefined;
    // Unknown addresses get the same answer, so the page doesn't say who has an account.
    // So does an address that's had too many emails this hour or today: saying so would tell anyone that it has an account.
    const issued = user ? issueQuietly(user.id) : undefined;
    if (user && issued) {
      const { token, code } = issued;
      try {
        await mailer.send(signInEmail(email, linkTo(`signin/${token}${next}`), code));
      } catch (e) {
        console.error("Couldn't send a sign-in email:", e);
        throw new HttpError(502, "Couldn't send the email. Try again in a minute.");
      }
    }
    return c.json({ ok: true });
  });

  app.post("/api/auth/verify", async (c) => {
    const b = await body(c);
    const withCode = () => {
      const email = auth.normalizeEmail(b.email);
      if (!limits.codes.take(from(c))) {
        throw new HttpError(429, "Too many codes that weren't right came from your internet connection. Tap the link in the newest email from Wishy instead, or wait an hour, then try again.");
      }
      const id = auth.redeemCode(db, email, String(b.code ?? ""), now());
      if (id) limits.codes.giveBack(from(c));
      return id;
    };
    const userId = typeof b.token === "string" ? auth.redeemToken(db, b.token, now()) : withCode();
    if (!userId) {
      throw new HttpError(
        401,
        typeof b.token === "string"
          ? "This sign-in link has expired or was already used. Enter your email to get a new one."
          : "That code isn't right, or it has expired. Check the newest email, or get a new code.",
      );
    }
    startSession(c, userId);
    return c.json({ ok: true });
  });

  app.post("/api/auth/password", async (c) => {
    const b = await body(c);
    const email = auth.normalizeEmail(b.email);
    if (!limits.passwords.take(from(c))) {
      throw new HttpError(429, "Too many passwords that weren't right came from your internet connection. Get a sign-in link by email instead, or wait an hour, then try again.");
    }
    const userId = await auth.checkPassword(db, email, b.password, now());
    if (!userId) throw new HttpError(401, "That email or password isn't right. Try again, or get a sign-in link by email.");
    limits.passwords.giveBack(from(c));
    startSession(c, userId);
    return c.json({ ok: true });
  });

  app.post("/api/auth/signout", (c) => {
    auth.endSession(db, getCookie(c, COOKIE));
    deleteCookie(c, COOKIE, { path: "/", secure: config.secureCookies });
    return c.json({ ok: true });
  });

  // "Stop these emails", from the link in a reminder. Works without signing in: the link is the person's own.
  app.post("/api/stop-reminders", async (c) => {
    const token = String((await body(c)).token ?? "");
    const { changes } = db.prepare("UPDATE users SET reminders = 0 WHERE reminder_token = ? AND reminder_token != ''").run(token);
    if (!changes) throw new HttpError(404, "This link doesn't work. To stop reminder emails, sign in to Wishy, tap the circle with your wrapping paper at the top of Home and choose \"Stop reminder emails\".");
    return c.json({ ok: true });
  });

  // Before the check for a signed-in user: someone can be on a plan with only its link.
  mountPlans(app as unknown as Hono, {
    db,
    secureCookies: config.secureCookies,
    now,
    today: () => todayIn(config.tz, now()),
    body,
    userId: (c) => auth.sessionUser(db, getCookie(c, COOKIE), now())?.id,
    known: (userId) => {
      const groups = groupsOf(db, userId).map((g) => ({ id: g.id, name: g.name, all: [g.owner, ...g.members].filter((p) => p.id !== userId) }));
      // Someone whose list others look after never signs in, so they're added (`canAdd`) rather than invited.
      const people = new Map([...groups.flatMap((g) => g.all), ...peopleOf(db, userId).filter((p) => !p.kept)].map((p) => [p.id, { id: p.id, name: p.name, paper: p.paper, ribbon: p.ribbon }]));
      return { people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)), groups: groups.map((g) => ({ id: g.id, name: g.name, people: [...new Set(g.all.map((p) => p.id))] })) };
    },
    mailer,
    push,
    webUrl: config.webUrl,
  });

  // Everything below needs a signed-in user.
  app.use("/api/*", async (c, next) => {
    const user = auth.sessionUser(db, getCookie(c, COOKIE), now());
    if (!user) return c.json({ error: "Sign in to continue." }, 401);
    c.set("user", user);
    await next();
  });

  const me = (c: Context<Env>) => c.get("user");
  const today = () => todayIn(config.tz, now());
  const viewOf = (listId: string, userId: string) => {
    const list = getList(db, listId);
    if (!list || !canView(db, list, userId)) throw new HttpError(404, "This list doesn't exist, or it hasn't been shared with you.");
    return listView(db, list, userId, today());
  };

  app.get("/api/me", (c) => {
    const u = me(c);
    const out: Me = { ...person(db, u.id), email: u.email, named: !!u.name, suggestedName: u.suggested_name ?? undefined, tourSeen: !!u.tour_seen_at, reminders: u.reminders !== 0, hasPassword: !!u.has_password };
    const myList = act.onlyListOf(db, u.id);
    if (myList) out.myList = myList;
    return c.json(out);
  });

  app.patch("/api/me", async (c) => {
    const name = act.text((await body(c)).name, "Your name", 40, true);
    db.prepare("UPDATE users SET name = ? WHERE id = ?").run(name, me(c).id);
    return c.json({ ok: true });
  });

  // The tour of how Wishy works opens by itself until it's been closed once (it can be opened again from the menu).
  app.post("/api/me/tour", (c) => {
    db.prepare("UPDATE users SET tour_seen_at = ? WHERE id = ?").run(now().toISOString(), me(c).id);
    return c.json({ ok: true });
  });

  app.put("/api/me/password", async (c) => {
    const u = me(c);
    await auth.setPassword(db, u.id, (await body(c)).password, getCookie(c, COOKIE));
    sendQuietly(passwordEmail(u.email, !!u.has_password, config.webUrl));
    return c.json({ ok: true });
  });

  app.put("/api/me/reminders", async (c) => {
    db.prepare("UPDATE users SET reminders = ? WHERE id = ?").run((await body(c)).on ? 1 : 0, me(c).id);
    return c.json({ ok: true });
  });

  // Deleting your own account. The body must say so ({ confirm: true }), so nothing deletes one by accident.
  app.delete("/api/me", async (c) => {
    if ((await body(c)).confirm !== true) throw new HttpError(400, "Confirm that you want to delete your account.");
    const u = me(c);
    const name = u.name || u.email.split("@")[0];
    const pronouns = pronounsOf(db, u.id);
    const draws = drawsWith(db, u.id, today());
    const told = act.deleteAccount(db, u.id, today(), now().toISOString());
    tellRunners(draws, name);
    for (const [email, lists] of told) sendQuietly(accountDeletedEmail(email, name, lists, linkTo("shopping"), false, pronouns));
    deleteCookie(c, COOKIE, { path: "/", secure: config.secureCookies });
    // Says nothing about whether anyone had marked gifts on their lists.
    return c.json({ ok: true });
  });

  app.get("/api/home", (c) => {
    // Everyone has a list; opening the app is when a new person gets theirs.
    act.ensureList(db, me(c).id);
    return c.json(homeView(db, me(c).id, today()));
  });
  app.get("/api/shopping", (c) => {
    // Gifts still to give, and what you gave before, kept apart.
    const all = shoppingView(db, me(c).id);
    const out: ShoppingView = { gifts: all.filter((g) => isCurrentGift(g, today())), past: all.filter((g) => !isCurrentGift(g, today())).sort((a, b) => (b.revealOn ?? "").localeCompare(a.revealOn ?? "")), budgets: budgetsOf(db, me(c).id), saved: savedIdeasOf(db, me(c).id), about: aboutsFor(db, me(c).id), owed: owedOf(db, me(c).id), doneFor: doneBuyingFor(db, me(c).id, today()) };
    return c.json(out);
  });
  // "Paid back" on Shopping: whatever is owed between you and this person is settled.
  app.post("/api/settle/:personId", (c) => {
    settleUp(db, me(c).id, c.req.param("personId"), now());
    return c.json(owedOf(db, me(c).id));
  });
  app.put("/api/budgets/:personId", async (c) => {
    act.setBudget(db, me(c).id, c.req.param("personId"), await body(c));
    return c.json(budgetsOf(db, me(c).id));
  });

  app.get("/api/groups", (c) => c.json(groupsOf(db, me(c).id)));
  app.post("/api/groups", async (c) => {
    act.saveGroup(db, me(c).id, null, await body(c));
    return c.json(groupsOf(db, me(c).id));
  });
  app.put("/api/groups/:id", async (c) => {
    act.saveGroup(db, me(c).id, c.req.param("id"), await body(c));
    return c.json(groupsOf(db, me(c).id));
  });
  // Invites someone by email straight into a group, no list needed first.
  app.post("/api/groups/:id/invite", async (c) => {
    const owner = me(c);
    const group = act.ownedGroup(db, owner.id, c.req.param("id"));
    const b = await body(c);
    const email = auth.normalizeEmail(b.email);
    if (!email.includes("@")) throw new HttpError(400, "Type their email address first.");
    if (email === owner.email.toLowerCase()) throw new HttpError(400, "That's your own email address. Type someone else's.");
    const name = act.text(b.name, "Their name", 40) || null;
    const user = auth.findUserByEmail(db, email) ?? auth.createUser(db, email, now(), { invitedBy: owner.id, suggestedName: name });
    if (user.kept) throw new HttpError(400, "That address can't be invited.");
    act.addGroupMember(db, owner.id, group.id, user.id);
    const { token } = auth.issueLoginToken(db, user.id, now(), auth.INVITE_DAYS * 86400_000, me(c).id);
    try {
      await mailer.send(groupInviteEmail(email, owner.name || owner.email, group.name, !!group.auto_share, linkTo(`signin/${token}`), config.webUrl, owner.email, pronounsOf(db, owner.id)));
    } catch (e) {
      console.error("Couldn't send a group invite:", e);
      throw new HttpError(502, `${email} is in the group, but the email didn't send. Ask them to sign in at ${config.webUrl} with that address.`);
    }
    return c.json(groupsOf(db, owner.id));
  });
  // Drawing names in a group. Every answer is only the asker's own name drawn.
  app.get("/api/draws", (c) => c.json(drawsOf(db, me(c).id, today())));
  const draw = async (c: Context<Env>, mend: boolean) => {
    const u = me(c);
    const ownerName = u.name || u.email.split("@")[0];
    const { group, occasion, budget, named, dropped, hadName } = runDraw(db, u.id, c.req.param("id")!, await body(c), today(), now().toISOString(), mend);
    const emailOf = (id: string) => {
      const to = db.prepare("SELECT email, kept FROM users WHERE id = ?").get(id) as { email: string; kept: number };
      return to.kept ? null : to.email;
    };
    const replyTo = (id: string) => (id === u.id ? undefined : u.email);
    for (const [giver, receiver] of named) {
      const to = emailOf(giver);
      if (!to) continue;
      const listId = giftableListFor(giver, receiver);
      const kind = !hadName.has(giver) ? "first" : mend ? "changed" : "again";
      sendQuietly(drawEmail(to, ownerName, group.name, occasion.name, person(db, receiver).name, budget, listId ? linkTo(`list/${listId}`) : config.webUrl, kind, replyTo(giver)));
    }
    for (const [giver, receiver] of dropped) {
      const to = emailOf(giver);
      if (to) sendQuietly(drawDroppedEmail(to, ownerName, group.name, occasion.name, person(db, receiver).name, replyTo(giver)));
    }
    return c.json(drawsOf(db, u.id, today()));
  };
  // PUT gives everyone a new name. POST mends a drawing after people came or went, changing as few names as it can.
  app.put("/api/groups/:id/draw", (c) => draw(c, false));
  app.post("/api/groups/:id/draw", (c) => draw(c, true));
  /** Emails whoever runs each of these drawings that someone in it has gone, if that left anyone without a name. */
  const tellRunners = (draws: ReturnType<typeof drawsWith>, leaver: string) => {
    for (const d of draws) {
      if (!needsMending(db, d.groupId, today())) continue;
      const { email } = db.prepare("SELECT email FROM users WHERE id = ?").get(d.owner) as { email: string };
      sendQuietly(drawBrokenEmail(email, leaver, d.group, d.occasion, config.webUrl));
    }
  };
  app.delete("/api/groups/:id/draw", (c) => {
    cancelDraw(db, me(c).id, c.req.param("id"), today());
    return c.json(drawsOf(db, me(c).id, today()));
  });

  app.post("/api/groups/:id/join", (c) => {
    act.joinGroup(db, me(c).id, c.req.param("id"));
    return c.json(groupsOf(db, me(c).id));
  });
  app.post("/api/groups/:id/leave", (c) => {
    const u = me(c);
    const draws = drawsWith(db, u.id, today()).filter((d) => d.groupId === c.req.param("id"));
    act.leaveGroup(db, u.id, c.req.param("id"));
    tellRunners(draws, u.name || u.email.split("@")[0]);
    return c.json(groupsOf(db, me(c).id));
  });
  app.delete("/api/groups/:id", (c) => {
    act.deleteGroup(db, me(c).id, c.req.param("id"));
    return c.json(groupsOf(db, me(c).id));
  });

  // "Fill in": the item's name and price from its store page.
  // Pictures people add to their items. Added as the raw bytes of one JPEG; shown only to people who can see an item that uses it.
  app.post("/api/pictures", async (c) => {
    const length = Number(c.req.header("Content-Length") ?? 0);
    if (length > MAX_PICTURE_BYTES) throw new HttpError(400, "That picture is too big. Try a smaller one.");
    return c.json({ image: addPicture(db, me(c).id, new Uint8Array(await c.req.arrayBuffer()), now()) });
  });

  app.get("/api/pictures/:id", (c) => {
    const bytes = pictureFor(db, me(c).id, c.req.param("id"));
    // The address changes whenever the picture does, so it can be kept for good, but only by the person's own browser.
    return c.body(bytes, 200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" });
  });

  app.post("/api/preview", async (c) => c.json(await fetchPreview(String((await body(c)).url ?? ""))));
  // "Check price now" on a wish: what its link says today. Changes nothing, and any link the person can already see.
  app.post("/api/items/:id/check", async (c) => {
    const url = act.checkableLink(db, me(c).id, c.req.param("id"));
    try {
      const p = await fetchPreview(url);
      return c.json({ priceCents: p.priceCents, ...(p.available === undefined ? {} : { available: p.available }) } satisfies PriceCheck);
    } catch {
      throw new HttpError(400, "Couldn't read the store's page. Some stores block this, so open the link to check.");
    }
  });
  // Notifications on this device. The key is null when the server has no VAPID keys, and the app doesn't offer them then.
  app.get("/api/push/key", (c) => c.json({ publicKey: push.publicKey }));
  app.post("/api/push/subscribe", async (c) => {
    pushSubscribe(db, me(c).id, await body(c), now().toISOString());
    return c.json({ ok: true });
  });
  app.post("/api/push/unsubscribe", async (c) => {
    pushUnsubscribe(db, me(c).id, (await body(c)).endpoint);
    return c.json({ ok: true });
  });
  app.get("/api/people", (c) => c.json(peopleOf(db, me(c).id)));

  // ===== lists =====

  app.post("/api/lists", async (c) => c.json({ id: act.createList(db, me(c).id, await body(c)) }));
  app.get("/api/lists/:id", (c) => {
    const view = viewOf(c.req.param("id"), me(c).id);
    if (!view.isOwner) act.markRead(db, view.id, me(c).id);
    return c.json(view);
  });
  app.put("/api/lists/:id/order", async (c) => {
    act.reorderItems(db, me(c).id, c.req.param("id"), (await body(c)).itemIds, today());
    return c.json(viewOf(c.req.param("id"), me(c).id));
  });
  const afterComment = (listId: string, commenterId: string) => {
    notifyComment(db, push, listId, commenterId, config.webUrl, today()).catch((e) => console.error("Couldn't send comment notifications:", e));
  };
  app.post("/api/lists/:id/comments", async (c) => {
    act.addComment(db, me(c).id, c.req.param("id"), await body(c));
    afterComment(c.req.param("id"), me(c).id);
    return c.json(viewOf(c.req.param("id"), me(c).id));
  });
  app.delete("/api/comments/:id", (c) => {
    const listId = act.deleteComment(db, me(c).id, c.req.param("id"));
    return c.json(viewOf(listId, me(c).id));
  });
  app.patch("/api/lists/:id", async (c) => {
    act.updateList(db, me(c).id, c.req.param("id"), await body(c));
    return c.json(viewOf(c.req.param("id"), me(c).id));
  });
  app.delete("/api/lists/:id", (c) => {
    const { list, giftsByEmail } = act.deleteList(db, me(c).id, c.req.param("id"));
    // The list's person, who may not be the one deleting it (someone who looks after it).
    const name = person(db, list.owner_id).name;
    for (const [email, gifts] of giftsByEmail) sendQuietly(listDeletedEmail(email, name, list.title, gifts, linkTo("shopping"), pronounsOf(db, list.owner_id)));
    // Says nothing about whether anyone had marked gifts: the owner mustn't learn that.
    return c.json({ ok: true });
  });
  app.put("/api/lists/:id/viewers", async (c) => {
    act.setViewers(db, me(c).id, c.req.param("id"), (await body(c)).userIds);
    return c.json(viewOf(c.req.param("id"), me(c).id));
  });

  app.post("/api/lists/:id/invite", async (c) => {
    const owner = me(c);
    const list = act.ownedList(db, c.req.param("id"), owner.id);
    const b = await body(c);
    const email = auth.normalizeEmail(b.email);
    if (email === owner.email.toLowerCase()) throw new HttpError(400, "That's your own email address. Type someone else's.");
    const name = act.text(b.name, "Their name", 40) || null;
    const user = auth.findUserByEmail(db, email) ?? auth.createUser(db, email, now(), { invitedBy: owner.id, suggestedName: name });
    if (user.kept) throw new HttpError(400, "That address can't be invited.");
    act.addViewer(db, list.id, user.id);
    const { token } = auth.issueLoginToken(db, user.id, now(), auth.INVITE_DAYS * 86400_000, me(c).id);
    try {
      const forName = list.owner_id === owner.id ? undefined : person(db, list.owner_id).name;
      await mailer.send(inviteEmail(email, owner.name || owner.email, list.title, linkTo(`signin/${token}/${list.id}`), config.webUrl, owner.email, forName, pronounsOf(db, owner.id)));
    } catch (e) {
      console.error("Couldn't send an invite:", e);
      throw new HttpError(502, `Your list is shared with ${email}, but the email didn't send. Ask them to sign in at ${config.webUrl} with that address.`);
    }
    return c.json(viewOf(list.id, owner.id));
  });

  app.put("/api/claims/:id/thanked", async (c) => {
    const listId = act.setThanked(db, me(c).id, c.req.param("id"), (await body(c)).thanked, today());
    return c.json(viewOf(listId, me(c).id));
  });

  // Sizes and likes: your own, or those of someone whose list you look after.
  app.put("/api/people/:id/about", async (c) => {
    act.setAbout(db, me(c).id, c.req.param("id"), await body(c));
    return c.json({ ok: true });
  });

  // Wrapping paper: your own, or that of someone whose list you look after.
  app.put("/api/people/:id/paper", async (c) => {
    act.setPaper(db, me(c).id, c.req.param("id"), await body(c));
    return c.json({ ok: true });
  });

  // ===== people whose lists others look after =====

  app.post("/api/kept", async (c) => c.json(act.addKept(db, me(c).id, await body(c))));
  app.patch("/api/kept/:id", async (c) => {
    act.renameKept(db, me(c).id, c.req.param("id"), await body(c));
    return c.json({ ok: true });
  });
  app.put("/api/kept/:id/keepers", async (c) => {
    act.setKeepers(db, me(c).id, c.req.param("id"), (await body(c)).userIds);
    return c.json({ ok: true });
  });
  // Offer a kept list to the person it's for. They take it over by accepting it once signed in.
  app.post("/api/kept/:id/invite", async (c) => {
    const keeper = me(c);
    const email = auth.normalizeEmail((await body(c)).email);
    const who = act.offerKept(db, keeper.id, c.req.param("id"), email);
    const user = auth.findUserByEmail(db, email) ?? auth.createUser(db, email, now(), { invitedBy: keeper.id, suggestedName: who.name });
    const { token } = auth.issueLoginToken(db, user.id, now(), auth.INVITE_DAYS * 86400_000, me(c).id);
    try {
      await mailer.send(takeoverEmail(email, keeper.name || keeper.email, linkTo(`signin/${token}`), config.webUrl, keeper.email));
    } catch (e) {
      console.error("Couldn't send an offer:", e);
      throw new HttpError(502, `The list is offered to ${email}, but the email didn't send. Ask them to sign in at ${config.webUrl} with that address.`);
    }
    return c.json({ ok: true });
  });
  app.delete("/api/kept/:id/invite", (c) => {
    act.cancelKeptOffer(db, me(c).id, c.req.param("id"));
    return c.json({ ok: true });
  });
  app.post("/api/offers/:id/accept", (c) => {
    act.acceptKept(db, me(c).id, c.req.param("id"));
    return c.json({ ok: true });
  });
  app.post("/api/offers/:id/decline", (c) => {
    act.declineKept(db, me(c).id, c.req.param("id"));
    return c.json({ ok: true });
  });
  app.delete("/api/kept/:id", (c) => {
    const { name, told } = act.removeKept(db, me(c).id, c.req.param("id"), today());
    for (const [email, lists] of told) sendQuietly(accountDeletedEmail(email, name, lists, linkTo("shopping"), true));
    return c.json({ ok: true });
  });

  // ===== items =====

  app.post("/api/lists/:id/items", async (c) => {
    act.addItem(db, me(c).id, c.req.param("id"), await body(c));
    return c.json(viewOf(c.req.param("id"), me(c).id));
  });

  app.post("/api/lists/:id/items/bulk", async (c) => {
    const n = act.addItems(db, me(c).id, c.req.param("id"), (await body(c)).items);
    return c.json({ added: n, view: viewOf(c.req.param("id"), me(c).id) });
  });

  /** The name of the person whose list it is, for emails about it. */
  const giftableListFor = (giver: string, receiver: string) => giftableList(db, giver, receiver);
  const ownerName = (listId: string) => person(db, getList(db, listId)!.owner_id).name;
  const ownerPronouns = (listId: string) => pronounsOf(db, getList(db, listId)!.owner_id);

  // Whoever is getting an item hears that it changed, or came off the list for them. The MCP's item tools send these too.
  const afterItemChange = ({ item, claimers, dropped }: ReturnType<typeof act.updateItem>) => {
    const gone = new Set(dropped.map((u) => u.id));
    for (const u of claimers) {
      sendQuietly(gone.has(u.id) ? itemChangedEmail(u.email, ownerName(item.list_id), item.title, true, linkTo("shopping"), ownerPronouns(item.list_id)) : itemChangedEmail(u.email, ownerName(item.list_id), item.title, false, linkTo(`list/${viewableList(db, u.id, item.list_id, item.also_list_id)}`), ownerPronouns(item.list_id)));
    }
  };
  const afterItemRemoved = ({ item, claimers }: ReturnType<typeof act.removeItem>) => {
    for (const u of claimers) sendQuietly(itemChangedEmail(u.email, ownerName(item.list_id), item.title, true, linkTo("shopping"), ownerPronouns(item.list_id)));
  };

  app.patch("/api/items/:id", async (c) => {
    const result = act.updateItem(db, me(c).id, c.req.param("id"), await body(c), today());
    afterItemChange(result);
    return c.json(viewOf(result.listId, me(c).id));
  });

  app.delete("/api/items/:id", (c) => {
    const result = act.removeItem(db, me(c).id, c.req.param("id"), today());
    afterItemRemoved(result);
    return c.json(viewOf(result.listId, me(c).id));
  });

  // ===== gifts =====
  // Each answers with the list as the gifter now sees it, so the screen shows anyone else's claim too.

  // The list to answer with: the one a gift is on, or for a gift on several lists, the first of them this person can see.
  const claimList = (claimId: string, userId: string) => {
    const row = db.prepare("SELECT list_id FROM claims WHERE id = ?").get(claimId) as { list_id: string } | undefined;
    return row && viewableList(db, userId, row.list_id, ...alsoListsOf(db, claimId));
  };
  // Your gift is still yours to change on Shopping once its list isn't shared with you anymore. There's no list to answer
  // with then, and a 404 would say the change wasn't made when it was.
  const listOrOk = (listId: string, userId: string) => (canView(db, getList(db, listId)!, userId) ? viewOf(listId, userId) : { ok: true });

  app.post("/api/items/:id/claim", async (c) => {
    act.claimItem(db, me(c).id, c.req.param("id"), await body(c), today());
    const row = db.prepare("SELECT list_id, also_list_id FROM items WHERE id = ?").get(c.req.param("id")) as { list_id: string; also_list_id: string | null };
    return c.json(viewOf(viewableList(db, me(c).id, row.list_id, row.also_list_id), me(c).id));
  });

  app.post("/api/claims/:id/join", (c) => {
    act.joinClaim(db, me(c).id, c.req.param("id"));
    return c.json(viewOf(claimList(c.req.param("id"), me(c).id)!, me(c).id));
  });

  app.post("/api/claims/:id/leave", (c) => {
    const listId = claimList(c.req.param("id"), me(c).id);
    act.leaveClaim(db, me(c).id, c.req.param("id"), today());
    return c.json(listOrOk(listId!, me(c).id));
  });

  app.patch("/api/claims/:id", async (c) => {
    act.updateClaim(db, me(c).id, c.req.param("id"), await body(c), today());
    return c.json(listOrOk(claimList(c.req.param("id"), me(c).id)!, me(c).id));
  });

  // Something to open in Wishy (openings.ts). What's inside only ever travels in the answers to the two POSTs below that
  // ask for it, never to a GET: the app keeps the answers to those on the device (web/src/offline.ts).
  const telling = { webUrl: config.webUrl, tz: config.tz };

  app.post("/api/lists/:id/wrapped", async (c) => {
    wrapNew(db, config.codesKey, me(c).id, c.req.param("id"), await body(c), today());
    // One for today is told about now, rather than at the next hourly check.
    tellNewlyArrived(db, mailer, push, telling, now());
    return c.json(viewOf(c.req.param("id"), me(c).id));
  });

  app.put("/api/claims/:id/inside", async (c) => {
    wrapGift(db, config.codesKey, me(c).id, c.req.param("id"), await body(c), today());
    tellNewlyArrived(db, mailer, push, telling, now());
    return c.json(listOrOk(claimList(c.req.param("id"), me(c).id)!, me(c).id));
  });

  app.post("/api/claims/:id/inside", (c) => c.json({ inside: insideFor(db, config.codesKey, me(c).id, c.req.param("id")) }));

  app.post("/api/claims/:id/open", (c) => {
    const { inside, first, byId } = openIt(db, config.codesKey, me(c).id, c.req.param("id"), today());
    if (first && byId) void notify(db, push, byId, { title: "Your gift was opened", body: `${person(db, me(c).id).name} opened what you wrapped.`, url: linkTo("shopping") });
    return c.json({ inside });
  });

  app.post("/api/claims/:id/remind", async (c) => {
    await remindToOpen(db, mailer, push, telling, me(c).id, c.req.param("id"), today());
    return c.json({ ok: true });
  });

  // Gift cards and vouchers to use later (cards.ts). How to use one is only in the answer to the POST that asks for it, for
  // the same reason as above. Everything else answers with the person's own page of them.
  app.get("/api/cards", (c) => c.json(cardsOf(db, me(c).id)));

  app.post("/api/cards", async (c) => {
    tellCardAdded(db, mailer, push, config.webUrl, me(c).id, addCard(db, config.codesKey, me(c).id, await body(c)));
    return c.json(cardsOf(db, me(c).id));
  });

  app.patch("/api/cards/:id", async (c) => {
    tellCardAdded(db, mailer, push, config.webUrl, me(c).id, updateCard(db, config.codesKey, me(c).id, c.req.param("id"), await body(c), today()));
    return c.json(cardsOf(db, me(c).id));
  });

  app.post("/api/cards/:id/use", async (c) => {
    useCard(db, me(c).id, c.req.param("id"), (await body(c)).amount, today());
    return c.json(cardsOf(db, me(c).id));
  });

  app.post("/api/cards/:id/inside", (c) => c.json(insideOf(db, config.codesKey, me(c).id, c.req.param("id"))));

  // A photo of one, which can show its code: added as the raw bytes of one JPEG, and shown only in the answer to a POST.
  app.post("/api/card-photos", async (c) => c.json({ id: addPhoto(db, config.codesKey, me(c).id, new Uint8Array(await c.req.arrayBuffer()), now()) }));

  app.post("/api/cards/:id/photos/:photoId", (c) => {
    const bytes = photoOf(db, config.codesKey, me(c).id, c.req.param("id"), c.req.param("photoId"));
    return c.body(bytes, 200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  });

  app.delete("/api/cards/:id", (c) => {
    dropCard(db, me(c).id, c.req.param("id"));
    return c.json(cardsOf(db, me(c).id));
  });

  // Partners: two people who can put an item on both their lists. One asks, the other accepts.
  app.post("/api/partner", async (c) => {
    act.requestPartner(db, me(c).id, String((await body(c)).personId ?? ""));
    return c.json({ partner: partnerOf(db, me(c).id) ?? null });
  });
  app.post("/api/partner/accept", (c) => {
    act.acceptPartner(db, me(c).id);
    return c.json({ partner: partnerOf(db, me(c).id) ?? null });
  });
  app.delete("/api/partner", (c) => {
    act.endPartner(db, me(c).id, today());
    return c.json({ partner: null });
  });

  // Your own choices about a list: emails about new things, and being done buying. Never visible to anyone else.
  app.put("/api/lists/:id/buying", async (c) => {
    act.setBuying(db, me(c).id, c.req.param("id"), await body(c), today());
    return c.json(viewOf(c.req.param("id"), me(c).id));
  });

  app.post("/api/lists/:id/offlist", async (c) => {
    act.addOffList(db, me(c).id, c.req.param("id"), await body(c), today());
    return c.json(viewOf(c.req.param("id"), me(c).id));
  });

  // Ideas you keep just for yourself. Every one of these answers with your own saved ideas and nobody else's.
  app.post("/api/saved", async (c) => {
    act.addSaved(db, me(c).id, await body(c));
    return c.json(savedIdeasOf(db, me(c).id));
  });
  app.patch("/api/saved/:id", async (c) => {
    act.updateSaved(db, me(c).id, c.req.param("id"), await body(c));
    return c.json(savedIdeasOf(db, me(c).id));
  });
  app.delete("/api/saved/:id", (c) => {
    act.removeSaved(db, me(c).id, c.req.param("id"));
    return c.json(savedIdeasOf(db, me(c).id));
  });
  app.post("/api/saved/:id/get", async (c) => {
    act.getSaved(db, me(c).id, c.req.param("id"), today(), await body(c));
    return c.json(savedIdeasOf(db, me(c).id));
  });
  app.post("/api/lists/:id/ideas", async (c) => {
    act.addIdea(db, me(c).id, c.req.param("id"), await body(c));
    return c.json(viewOf(c.req.param("id"), me(c).id));
  });

  const ideaList = (ideaId: string) => {
    const row = db.prepare("SELECT list_id FROM ideas WHERE id = ?").get(ideaId) as { list_id: string } | undefined;
    if (!row) throw new HttpError(404, "That idea isn't there anymore. Someone may have just taken it.");
    return row.list_id;
  };

  app.delete("/api/ideas/:id", (c) => {
    const listId = ideaList(c.req.param("id"));
    act.removeIdea(db, me(c).id, c.req.param("id"));
    return c.json(viewOf(listId, me(c).id));
  });

  app.post("/api/ideas/:id/take", async (c) => {
    const listId = ideaList(c.req.param("id"));
    act.takeIdea(db, me(c).id, c.req.param("id"), today(), await body(c));
    return c.json(viewOf(listId, me(c).id));
  });

  // ===== Claude (MCP), Settings, Advanced =====
  // The Connect page: which app is asking, then Allow or Cancel. Both answer with where to send the person next.
  app.get("/api/oauth/request", (c) => {
    const req = checkAuthorize(db, c.req.query());
    return c.json({ clientName: req.clientName, host: new URL(req.redirectUri).host });
  });
  app.post("/api/oauth/answer", async (c) => {
    const b = await body(c);
    const req = checkAuthorize(db, b.query && typeof b.query === "object" ? (b.query as Record<string, unknown>) : {});
    return c.json({ redirect: b.allow === true ? issueCode(db, me(c).id, req, now()) : denyRedirect(req) });
  });
  app.get("/api/connections", (c) => c.json(connectionsOf(db, me(c).id)));
  app.delete("/api/connections/:id", (c) => {
    disconnect(db, me(c).id, c.req.param("id"));
    return c.json(connectionsOf(db, me(c).id));
  });

  mountConnect(app, db, { apiUrl: config.apiUrl, webUrl: config.webUrl, now, deps: { db, today, now, viewOf, afterItemChange, afterItemRemoved, afterComment }, mayRegister: (c) => limits.apps.take(from(c)) });

  return app;
}
