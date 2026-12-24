import type { Context, Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { DB } from "./db.ts";
import { HttpError } from "./errors.ts";
import * as plans from "./plans.ts";

// The routes for plans. They're added before the check for a signed-in user (app.ts), because someone can be on a plan
// with only its link: each one works out who's asking for itself, and server/src/plans.ts decides what they may do.

const COOKIE = "wishy_guest";
/** As long as a browser keeps a cookie: a trip can be planned most of a year ahead. */
const GUEST_DAYS = 390;

interface Deps {
  db: DB;
  secureCookies: boolean;
  now: () => Date;
  today: () => string;
  body: (c: Context) => Promise<Record<string, unknown>>;
  /** The signed-in account's id, if there is one. */
  userId: (c: Context) => string | undefined;
}

export function mountPlans(app: Pick<Hono, "get" | "post" | "put" | "patch" | "delete">, { db, secureCookies, now, today, body, userId }: Deps) {
  const at = () => now().toISOString();
  const visitor = (c: Context): plans.Visitor => ({ userId: userId(c), key: getCookie(c, COOKIE) });
  const signedIn = (c: Context): string => {
    const id = userId(c);
    if (!id) throw new HttpError(401, "Sign in to continue.");
    return id;
  };
  const planId = (c: Context) => c.req.param("id")!;
  const view = (c: Context) => c.json(plans.planView(db, visitor(c), planId(c), today()));

  // ----- the link, before joining -----
  app.get("/api/plan-links/:link", (c) => c.json(plans.planInvite(db, visitor(c), c.req.param("link"), today())));
  app.post("/api/plan-links/:link/join", async (c) => {
    const who = visitor(c);
    // One key for the browser, however many plans it's used to join.
    const key = who.key ?? plans.newGuestKey();
    const answer = plans.joinPlan(db, { ...who, key }, c.req.param("link"), await body(c), at());
    if (!who.userId && "id" in answer) setCookie(c, COOKIE, key, { httpOnly: true, secure: secureCookies, sameSite: "Lax", path: "/", maxAge: GUEST_DAYS * 86400 });
    return c.json(answer);
  });

  // ----- plans -----
  app.get("/api/plans", (c) => c.json(plans.plansOf(db, signedIn(c), today())));
  app.post("/api/plans", async (c) => c.json({ id: plans.startPlan(db, signedIn(c), await body(c), at()) }));
  app.get("/api/plans/:id", (c) => {
    plans.claimPlace(db, visitor(c), planId(c));
    return view(c);
  });
  app.patch("/api/plans/:id", async (c) => {
    plans.updatePlan(db, visitor(c), planId(c), await body(c));
    return view(c);
  });
  app.delete("/api/plans/:id", (c) => {
    plans.deletePlan(db, visitor(c), planId(c));
    return c.json({ ok: true });
  });
  app.put("/api/plans/:id/link", async (c) => {
    plans.setLink(db, visitor(c), planId(c), (await body(c)).on === true);
    return view(c);
  });

  // ----- who's coming -----
  app.post("/api/plans/:id/people", async (c) => {
    plans.addPerson(db, visitor(c), planId(c), await body(c), at());
    return view(c);
  });
  app.patch("/api/plans/:id/people/:personId", async (c) => {
    plans.updatePerson(db, visitor(c), planId(c), c.req.param("personId"), await body(c));
    return view(c);
  });
  app.delete("/api/plans/:id/people/:personId", (c) => {
    const who = visitor(c);
    const mine = plans.planView(db, who, planId(c), today()).me === c.req.param("personId");
    plans.removePerson(db, who, planId(c), c.req.param("personId"));
    // Someone who just left can't see it anymore.
    return mine ? c.json({ ok: true }) : view(c);
  });

  // ----- what we need, and who's bringing it -----
  app.post("/api/plans/:id/needs", async (c) => {
    plans.addNeed(db, visitor(c), planId(c), await body(c), at());
    return view(c);
  });
  app.patch("/api/plans/:id/needs/:needId", async (c) => {
    plans.updateNeed(db, visitor(c), planId(c), c.req.param("needId"), await body(c));
    return view(c);
  });
  app.delete("/api/plans/:id/needs/:needId", (c) => {
    plans.removeNeed(db, visitor(c), planId(c), c.req.param("needId"));
    return view(c);
  });
  app.post("/api/plans/:id/bringing", async (c) => {
    plans.bring(db, visitor(c), planId(c), await body(c), at());
    return view(c);
  });
  app.patch("/api/plans/:id/bringing/:bringingId", async (c) => {
    plans.updateBringing(db, visitor(c), planId(c), c.req.param("bringingId"), await body(c));
    return view(c);
  });
  app.post("/api/plans/:id/bringing/:bringingId/people", async (c) => {
    plans.bringToo(db, visitor(c), planId(c), c.req.param("bringingId"), await body(c));
    return view(c);
  });
  app.delete("/api/plans/:id/bringing/:bringingId/people/:personId", (c) => {
    plans.dontBring(db, visitor(c), planId(c), c.req.param("bringingId"), c.req.param("personId"));
    return view(c);
  });

  // ----- bring your own -----
  app.post("/api/plans/:id/own", async (c) => {
    plans.addOwn(db, visitor(c), planId(c), await body(c), at());
    return view(c);
  });
  app.delete("/api/plans/:id/own/:ownId", (c) => {
    plans.removeOwn(db, visitor(c), planId(c), c.req.param("ownId"));
    return view(c);
  });
  app.put("/api/plans/:id/own/:ownId/packed", async (c) => {
    plans.setPacked(db, visitor(c), planId(c), c.req.param("ownId"), await body(c));
    return view(c);
  });

  // ----- for next time -----
  app.post("/api/plans/:id/after", async (c) => {
    plans.addAfter(db, visitor(c), planId(c), await body(c), at());
    return view(c);
  });
  app.delete("/api/plans/:id/after/:afterId", (c) => {
    plans.removeAfter(db, visitor(c), planId(c), c.req.param("afterId"));
    return view(c);
  });
}
