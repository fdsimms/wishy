import { describe, expect, it } from "vitest";
import { ORIGIN, family, setup } from "./helpers.ts";
import type { JoinAnswer, PlanInvite, PlanSummary, PlanView } from "../../shared/plans.ts";

type T = ReturnType<typeof setup>;
type Call = (method: string, path: string, body?: unknown) => Promise<{ status: number; json: any }>;

/** A browser nobody is signed in on: it keeps the cookies it's given, like a real one. */
function browser(t: T, start: Record<string, string> = {}) {
  const jar = new Map(Object.entries(start));
  const call: Call = async (method, path, body) => {
    const res = await t.app.request(path, {
      method,
      headers: { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), Origin: ORIGIN, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      jar.set(pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1));
    }
    return { status: res.status, json: await res.json() };
  };
  return { call, jar };
}

const names = (v: PlanView) => v.people.map((p) => p.name);
const personIn = (v: PlanView, name: string) => v.people.find((p) => p.name === name)!;
const needIn = (v: PlanView, title: string) => v.needs.find((n) => n.title === title)!;
/** "Lasagna by Mum, Dad": what's being brought, and who by. */
const brought = (v: PlanView) => v.bringing.map((b) => `${b.qty > 1 ? `${b.qty} ` : ""}${b.what || v.needs.find((n) => n.id === b.needId)?.title} by ${b.by.map((id) => v.people.find((p) => p.id === id)!.name).join(", ")}`);

/** Frankie's potluck, on the day before it, with a way to look at it as anyone. */
async function potluck(over: Record<string, unknown> = {}) {
  const t = setup();
  const frankie = t.person("Frankie");
  const mum = t.person("Mum");
  const started = await frankie.call("POST", "/api/plans", { title: "Potluck at Mum's", startsOn: "2026-12-06", starter: "potluck", ...over });
  expect(started.status).toBe(200);
  const id = started.json.id as string;
  const see = async (who: { call: Call }) => (await who.call("GET", `/api/plans/${id}`)).json as PlanView;
  const link = (await see(frankie)).link!;
  const join = async (who: { call: Call }, body: unknown = {}) => (await who.call("POST", `/api/plan-links/${link}/join`, body)).json as JoinAnswer;
  const guest = async (name: string) => {
    const b = browser(t);
    expect(await join(b, { name })).toEqual({ id });
    return b;
  };
  return { ...t, frankie, mum, id, link, see, join, guest };
}

describe("starting a plan", () => {
  it("begins with a starter list, and whoever started it is coming", async () => {
    const p = await potluck();
    const v = await p.see(p.frankie);
    expect(names(v)).toEqual(["Frankie"]);
    expect(v).toMatchObject({ title: "Potluck at Mum's", startsOn: "2026-12-06", endsOn: "", organizer: true, guest: false, over: false, bringing: [], tooMuchLastTime: [] });
    expect(needIn(v, "Side dish")).toMatchObject({ qty: 3, left: 3, asks: true });
    expect(v.own.map((o) => o.title)).toEqual(["A spoon to serve your dish", "A container for leftovers"]);
  });

  it("can begin empty, with no day", async () => {
    const p = await potluck({ starter: "", startsOn: "" });
    expect(await p.see(p.frankie)).toMatchObject({ needs: [], own: [], startsOn: "", over: false });
  });

  it("refuses days that aren't right, and a name that's missing", async () => {
    const t = setup();
    const frankie = t.person("Frankie");
    for (const body of [{ title: "" }, { title: "Trip", startsOn: "2027-02-30" }, { title: "Trip", endsOn: "2027-06-13" }, { title: "Trip", startsOn: "2027-06-13", endsOn: "2027-06-11" }, { title: "Trip", starter: "party" }]) {
      expect((await frankie.call("POST", "/api/plans", body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await frankie.call("GET", "/api/plans")).json).toEqual([]);
  });

  it("needs an account", async () => {
    const t = setup();
    expect((await browser(t).call("POST", "/api/plans", { title: "Trip" })).status).toBe(401);
    expect((await browser(t).call("GET", "/api/plans")).status).toBe(401);
  });
});

describe("joining with the link", () => {
  it("takes only a name, and the browser is let back in", async () => {
    const p = await potluck();
    const jo = browser(p);
    const before = (await jo.call("GET", `/api/plan-links/${p.link}`)).json as PlanInvite;
    expect(before).toMatchObject({ title: "Potluck at Mum's", organizer: "Frankie", coming: 1, stillNeeded: 8, joined: false });
    expect((await jo.call("GET", `/api/plans/${p.id}`)).status).toBe(401);
    expect(await p.join(jo, { name: " Jo " })).toEqual({ id: p.id });
    const v = await p.see(jo);
    expect(v).toMatchObject({ guest: true, organizer: false });
    expect(names(v)).toEqual(["Frankie", "Jo"]);
    expect(personIn(v, "Jo")).toMatchObject({ byLink: true, yours: true });
    expect(v.me).toBe(personIn(v, "Jo").id);
    expect(((await jo.call("GET", `/api/plan-links/${p.link}`)).json as PlanInvite).joined).toBe(true);
    // Opening the link again doesn't add them twice.
    await p.join(jo, { name: "Joanna" });
    expect(names(await p.see(jo))).toEqual(["Frankie", "Jo"]);
  });

  it("gives everyone who joins a paper nobody else on the plan has", async () => {
    const p = await potluck();
    for (const name of ["Ana", "Bo", "Cy", "Di"]) await p.guest(name);
    const papers = (await p.see(p.frankie)).people.map((x) => x.paper);
    expect(new Set(papers).size).toBe(5);
  });

  it("lets someone signed in join as themselves, and puts it with their plans", async () => {
    const p = await potluck();
    expect((await p.mum.call("GET", `/api/plans/${p.id}`)).status).toBe(404);
    expect(await p.join(p.mum)).toEqual({ id: p.id });
    expect(await p.see(p.mum)).toMatchObject({ guest: false, organizer: false });
    const mine = (await p.mum.call("GET", "/api/plans")).json as PlanSummary[];
    expect(mine.map((x) => x.title)).toEqual(["Potluck at Mum's"]);
  });

  it("asks when the name is on the plan already, and lets the same person in from another device", async () => {
    const p = await potluck();
    const phone = await p.guest("Nana");
    const v = await p.see(phone);
    await phone.call("POST", `/api/plans/${p.id}/bringing`, { needId: needIn(v, "Dessert").id, what: "Pecan pie" });
    const tablet = browser(p);
    expect(await p.join(tablet, { name: "nana" })).toEqual({ sameName: "Nana", canBe: true });
    expect((await tablet.call("GET", `/api/plans/${p.id}`)).status).toBe(401);
    expect(await p.join(tablet, { name: "nana", same: true })).toEqual({ id: p.id });
    expect((await p.see(tablet)).me).toBe(v.me);
    expect(names(await p.see(phone))).toEqual(["Frankie", "Nana"]);
  });

  it("never lets a link stand in for someone with an account", async () => {
    const p = await potluck();
    const b = browser(p);
    for (const same of [undefined, true, false]) expect(await p.join(b, { name: "frankie", same })).toEqual({ sameName: "Frankie", canBe: false });
    expect((await b.call("GET", `/api/plans/${p.id}`)).status).toBe(401);
  });

  it("turns someone's place into their account's when they sign in and join", async () => {
    const p = await potluck();
    const b = await p.guest("Mum");
    const place = (await p.see(b)).me;
    b.jar.set("wishy_session", p.mum.cookie.split("=")[1]);
    const v = await p.see(b);
    expect(v).toMatchObject({ me: place, guest: false });
    expect(names(v)).toEqual(["Frankie", "Mum"]);
    expect(personIn(v, "Mum").byLink).toBeUndefined();
  });

  it("doesn't take over somebody else's place on a shared tablet", async () => {
    const p = await potluck();
    const tablet = await p.guest("Nana");
    tablet.jar.set("wishy_session", p.mum.cookie.split("=")[1]);
    expect(((await tablet.call("GET", `/api/plan-links/${p.link}`)).json as PlanInvite).joined).toBe(false);
    await p.join(tablet);
    const v = await p.see(tablet);
    expect(names(v)).toEqual(["Frankie", "Nana", "Mum"]);
    expect(v.me).toBe(personIn(v, "Mum").id);
  });

  it("stops working when it's turned off or changed, and whoever joined stays", async () => {
    const p = await potluck();
    const jo = await p.guest("Jo");
    expect((await jo.call("PUT", `/api/plans/${p.id}/link`, { on: false })).status).toBe(403);
    expect((await p.frankie.call("PUT", `/api/plans/${p.id}/link`, { on: false })).json.link).toBeNull();
    const late = browser(p);
    expect((await late.call("GET", `/api/plan-links/${p.link}`)).status).toBe(404);
    expect((await late.call("POST", `/api/plan-links/${p.link}/join`, { name: "Late" })).status).toBe(404);
    expect(names(await p.see(jo))).toEqual(["Frankie", "Jo"]);
    const fresh = (await p.frankie.call("PUT", `/api/plans/${p.id}/link`, { on: true })).json.link as string;
    expect(fresh).not.toBe(p.link);
    expect((await late.call("POST", `/api/plan-links/${fresh}/join`, { name: "Late" })).json).toEqual({ id: p.id });
  });

  it("goes on to the plan after signing in by email, and nowhere else", async () => {
    const p = await potluck();
    await p.app.request("/api/auth/start", { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ email: "mum@example.com", next: `join/${p.link}` }) });
    expect(p.mailer.sent.at(-1)!.text).toMatch(new RegExp(`#/signin/[\\w-]+/join/${p.link}\\n`));
    await p.app.request("/api/auth/start", { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ email: "mum@example.com", next: "join/x/../../evil?y" }) });
    expect(p.mailer.sent.at(-1)!.text).toMatch(/#\/signin\/[\w-]+\n/);
  });
});

describe("what someone with only the link gets to", () => {
  it("is that plan, and nothing of Wishy: no lists, people, emails or accounts", async () => {
    const f = await family();
    const { id } = (await f.frankie.call("POST", "/api/plans", { title: "Potluck", starter: "potluck" })).json;
    const other = (await f.frankie.call("POST", "/api/plans", { title: "Surprise party" })).json.id;
    const link = ((await f.frankie.call("GET", `/api/plans/${id}`)).json as PlanView).link!;
    for (const who of [f.mum, f.dad]) await who.call("POST", `/api/plan-links/${link}/join`);
    // Mum is getting Frankie a gift, which nobody here may learn, Frankie least of all.
    await f.mum.call("POST", `/api/items/${f.itemId}/claim`, { status: "getting" });
    const jo = browser(f);
    await jo.call("POST", `/api/plan-links/${link}/join`, { name: "Jo" });

    for (const path of ["/api/me", "/api/home", "/api/shopping", "/api/people", "/api/groups", "/api/plans", `/api/lists/${f.listId}`, `/api/plans/${other}`]) {
      expect((await jo.call("GET", path)).status, path).toBe(401);
    }
    for (const who of [jo, f.frankie]) {
      const seen = JSON.stringify([(await who.call("GET", `/api/plans/${id}`)).json, (await who.call("GET", `/api/plan-links/${link}`)).json]);
      for (const secret of ["example.com", "AeroPress", "Christmas", "claim", "getting", f.listId, f.itemId, f.frankie.id, f.mum.id, f.dad.id]) expect(seen, secret).not.toContain(secret);
    }
    // Before joining, not even who's coming.
    const before = JSON.stringify((await browser(f).call("GET", `/api/plan-links/${link}`)).json);
    expect(before).toContain("Frankie");
    for (const name of ["Mum", "Dad", "Jo"]) expect(before).not.toContain(name);
  });

  it("doesn't make someone on the plan able to see or be given anyone's list", async () => {
    const f = await family();
    const { id } = (await f.frankie.call("POST", "/api/plans", { title: "Potluck" })).json;
    const link = ((await f.frankie.call("GET", `/api/plans/${id}`)).json as PlanView).link!;
    await f.stranger.call("POST", `/api/plan-links/${link}/join`);
    expect((await f.stranger.call("GET", `/api/lists/${f.listId}`)).status).toBe(404);
    expect((await f.stranger.call("GET", "/api/people")).json).toEqual([]);
    expect(((await f.frankie.call("GET", "/api/people")).json as { name: string }[]).map((x) => x.name)).not.toContain("Stranger");
  });

  it("lets them add to the list and change what they added, but not what others did", async () => {
    const p = await potluck();
    const jo = await p.guest("Jo");
    let v = (await jo.call("POST", `/api/plans/${p.id}/needs`, { title: "Paper plates", qty: "2" })).json as PlanView;
    expect(needIn(v, "Paper plates")).toMatchObject({ qty: 2, canChange: true });
    expect(needIn(v, "Dessert").canChange).toBe(false);
    v = (await jo.call("PATCH", `/api/plans/${p.id}/needs/${needIn(v, "Paper plates").id}`, { title: "Plates", note: "Paper ones" })).json;
    expect(needIn(v, "Plates")).toMatchObject({ note: "Paper ones", qty: 1 });
    expect((await jo.call("PATCH", `/api/plans/${p.id}/needs/${needIn(v, "Dessert").id}`, { title: "Nothing" })).status).toBe(403);
    expect((await jo.call("DELETE", `/api/plans/${p.id}/needs/${needIn(v, "Dessert").id}`)).status).toBe(403);
    expect((await jo.call("DELETE", `/api/plans/${p.id}/own/${v.own[0].id}`)).status).toBe(403);
    expect((await jo.call("PATCH", `/api/plans/${p.id}`, { title: "Jo's potluck" })).status).toBe(403);
    expect((await jo.call("DELETE", `/api/plans/${p.id}`)).status).toBe(403);
    expect((await jo.call("DELETE", `/api/plans/${p.id}/people/${personIn(v, "Frankie").id}`)).status).toBe(403);
    // Someone with an account helps look after the whole list.
    await p.join(p.mum);
    expect((await p.mum.call("PATCH", `/api/plans/${p.id}/needs/${needIn(v, "Dessert").id}`, { title: "Desserts", qty: 2, asks: true })).status).toBe(200);
    expect((await p.mum.call("PATCH", `/api/plans/${p.id}`, { title: "Mum's potluck" })).status).toBe(403);
  });
});

describe("bringing things", () => {
  it("counts down what's still needed, and refuses one too many", async () => {
    const p = await potluck();
    await p.join(p.mum);
    const jo = await p.guest("Jo");
    const side = needIn(await p.see(jo), "Side dish").id;
    const bring = (who: { call: Call }, what: string) => who.call("POST", `/api/plans/${p.id}/bringing`, { needId: side, what });
    await bring(p.frankie, "Potato salad");
    await bring(p.mum, "Green beans");
    const v = (await bring(jo, "")).json as PlanView;
    expect(needIn(v, "Side dish").left).toBe(0);
    expect(brought(v)).toEqual(["Potato salad by Frankie", "Green beans by Mum", "Side dish by Jo"]);
    const more = await bring(p.mum, "Corn");
    expect(more).toMatchObject({ status: 409, json: { error: "Someone else just said they're bringing this. You can still bring something else." } });
  });

  it("makes more of the same thing one line, and lets it be changed or dropped", async () => {
    const p = await potluck({ starter: "camping" });
    const wood = needIn(await p.see(p.frankie), "Bundle of firewood").id;
    const post = (body: unknown) => p.frankie.call("POST", `/api/plans/${p.id}/bringing`, body);
    await post({ needId: wood });
    let v = (await post({ needId: wood })).json as PlanView;
    expect(brought(v)).toEqual(["2 Bundle of firewood by Frankie"]);
    expect((await post({ needId: wood, qty: 2 })).json.error).toBe("Only 1 more is needed. Change the number and try again.");
    const mine = v.bringing[0].id;
    expect((await p.frankie.call("PATCH", `/api/plans/${p.id}/bringing/${mine}`, { qty: 4 })).status).toBe(409);
    v = (await p.frankie.call("PATCH", `/api/plans/${p.id}/bringing/${mine}`, { qty: 3 })).json;
    expect(needIn(v, "Bundle of firewood").left).toBe(0);
    v = (await p.frankie.call("DELETE", `/api/plans/${p.id}/bringing/${mine}/people/${v.me}`)).json;
    expect(v.bringing).toEqual([]);
    expect(needIn(v, "Bundle of firewood").left).toBe(3);
  });

  it("takes something that wasn't on the list, and more than one person for it", async () => {
    const p = await potluck();
    await p.join(p.mum);
    const jo = await p.guest("Jo");
    expect((await jo.call("POST", `/api/plans/${p.id}/bringing`, { what: " " })).status).toBe(400);
    let v = (await jo.call("POST", `/api/plans/${p.id}/bringing`, { what: "Garlic bread" })).json as PlanView;
    const bread = v.bringing[0].id;
    v = (await p.mum.call("POST", `/api/plans/${p.id}/bringing/${bread}/people`, {})).json;
    expect(brought(v)).toEqual(["Garlic bread by Jo, Mum"]);
    // Only the people bringing it change it, and one of them stopping leaves the other.
    expect((await p.frankie.call("PATCH", `/api/plans/${p.id}/bringing/${bread}`, { what: "Bread" })).status).toBe(403);
    expect((await p.mum.call("DELETE", `/api/plans/${p.id}/bringing/${bread}/people/${personIn(v, "Jo").id}`)).status).toBe(403);
    v = (await jo.call("DELETE", `/api/plans/${p.id}/bringing/${bread}/people/${personIn(v, "Jo").id}`)).json;
    expect(brought(v)).toEqual(["Garlic bread by Mum"]);
  });

  it("keeps what someone is bringing when it comes off the list", async () => {
    const p = await potluck();
    const jo = await p.guest("Jo");
    let v = await p.see(jo);
    await jo.call("POST", `/api/plans/${p.id}/bringing`, { needId: needIn(v, "Bag of ice").id });
    v = (await p.frankie.call("DELETE", `/api/plans/${p.id}/needs/${needIn(v, "Bag of ice").id}`)).json;
    expect(needIn(v, "Bag of ice")).toBeUndefined();
    expect(v.bringing).toMatchObject([{ needId: null, what: "Bag of ice" }]);
  });

  it("refuses things from another plan", async () => {
    const p = await potluck();
    const other = (await p.frankie.call("POST", "/api/plans", { title: "Other", starter: "camping" })).json.id;
    const theirs = (await p.frankie.call("GET", `/api/plans/${other}`)).json as PlanView;
    const jo = await p.guest("Jo");
    expect((await jo.call("POST", `/api/plans/${p.id}/bringing`, { needId: theirs.needs[0].id })).status).toBe(404);
    expect((await p.frankie.call("PATCH", `/api/plans/${p.id}/needs/${theirs.needs[0].id}`, { title: "X" })).status).toBe(404);
    expect((await p.frankie.call("PUT", `/api/plans/${p.id}/own/${theirs.own[0].id}/packed`, { packed: true })).status).toBe(404);
    expect((await p.frankie.call("PATCH", `/api/plans/${p.id}/people/${theirs.me}`, { food: "x" })).status).toBe(404);
  });
});

describe("people who don't join themselves", () => {
  it("lets whoever added them, and the organizer, say what they're bringing", async () => {
    const p = await potluck();
    await p.join(p.mum);
    const jo = await p.guest("Jo");
    let v = (await p.mum.call("POST", `/api/plans/${p.id}/people`, { name: "Grandpa" })).json as PlanView;
    const grandpa = personIn(v, "Grandpa");
    expect(grandpa).toMatchObject({ added: true, yours: true, packs: true });
    const rolls = { what: "Rolls", personId: grandpa.id };
    expect((await jo.call("POST", `/api/plans/${p.id}/bringing`, rolls)).status).toBe(403);
    v = (await p.frankie.call("POST", `/api/plans/${p.id}/bringing`, rolls)).json;
    expect(brought(v)).toEqual(["Rolls by Grandpa"]);
    // The organizer can't see what they've packed: that's for whoever added them.
    expect(personIn(v, "Grandpa")).toMatchObject({ yours: true, removable: true });
    expect(personIn(v, "Grandpa").packs).toBeUndefined();
    expect((await p.mum.call("POST", `/api/plans/${p.id}/people`, { name: "grandpa" })).status).toBe(409);
  });

  it("hands them their own place when they do join", async () => {
    const p = await potluck();
    let v = (await p.frankie.call("POST", `/api/plans/${p.id}/people`, { name: "Grandpa" })).json as PlanView;
    const place = personIn(v, "Grandpa").id;
    const b = browser(p);
    expect(await p.join(b, { name: "Grandpa" })).toEqual({ sameName: "Grandpa", canBe: true });
    await p.join(b, { name: "Grandpa", same: true });
    expect((await p.see(b)).me).toBe(place);
    // From then on they speak for themselves.
    expect((await p.frankie.call("POST", `/api/plans/${p.id}/bringing`, { what: "Rolls", personId: place })).status).toBe(403);
  });

  it("adds someone whose list you look after, and only you", async () => {
    const p = await potluck();
    await p.join(p.mum);
    const made = await p.frankie.call("POST", "/api/kept", { name: "Ellie" });
    expect(made.status).toBe(200);
    const [ellie] = (await p.see(p.frankie)).canAdd;
    expect(ellie.name).toBe("Ellie");
    expect((await p.see(p.mum)).canAdd).toEqual([]);
    expect((await p.mum.call("POST", `/api/plans/${p.id}/people`, { keptId: ellie.id })).status).toBe(403);
    expect((await p.mum.call("POST", `/api/plans/${p.id}/people`, { keptId: p.frankie.id })).status).toBe(403);
    const v = (await p.frankie.call("POST", `/api/plans/${p.id}/people`, { keptId: ellie.id })).json as PlanView;
    expect(personIn(v, "Ellie")).toMatchObject({ added: true, packs: true });
    expect(v.canAdd).toEqual([]);
    // Nobody but whoever looks after them is sent their account.
    expect(JSON.stringify(await p.see(p.mum))).not.toContain(ellie.id);
  });
});

describe("bring your own", () => {
  it("is each person's own: nobody is sent what anyone else has packed, or a thing only for them", async () => {
    const p = await potluck({ starter: "camping" });
    await p.join(p.mum);
    const jo = await p.guest("Jo");
    let v = await p.see(jo);
    const lamp = v.own.find((o) => o.title === "Headlamp")!.id;
    v = (await jo.call("PUT", `/api/plans/${p.id}/own/${lamp}/packed`, { packed: true })).json;
    expect(v.own.find((o) => o.id === lamp)!.packed).toEqual([v.me]);
    v = (await jo.call("POST", `/api/plans/${p.id}/own`, { title: "Medicine", forId: v.me })).json;
    const medicine = v.own.find((o) => o.title === "Medicine")!.id;
    for (const who of [p.frankie, p.mum]) {
      const theirs = await p.see(who);
      expect(theirs.own.every((o) => !o.packed.length)).toBe(true);
      expect(JSON.stringify(theirs)).not.toContain("Medicine");
      expect((await who.call("DELETE", `/api/plans/${p.id}/own/${medicine}`)).status).toBe(404);
      expect((await who.call("PUT", `/api/plans/${p.id}/own/${lamp}/packed`, { packed: true, personId: v.me })).status).toBe(403);
      expect((await who.call("POST", `/api/plans/${p.id}/own`, { title: "Book", forId: v.me })).status).toBe(403);
    }
    v = (await jo.call("PUT", `/api/plans/${p.id}/own/${lamp}/packed`, { packed: false })).json;
    expect(v.own.find((o) => o.id === lamp)!.packed).toEqual([]);
  });
});

describe("leaving", () => {
  it("makes what only they were bringing needed again, and takes along whoever they added", async () => {
    const p = await potluck();
    const jo = await p.guest("Jo");
    let v = (await jo.call("POST", `/api/plans/${p.id}/people`, { name: "Kit" })).json as PlanView;
    await jo.call("POST", `/api/plans/${p.id}/bringing`, { needId: needIn(v, "Dessert").id, what: "Pie" });
    v = (await jo.call("POST", `/api/plans/${p.id}/bringing`, { what: "Bread" })).json;
    const bread = v.bringing.find((b) => b.what === "Bread")!.id;
    await p.frankie.call("POST", `/api/plans/${p.id}/bringing/${bread}/people`, {});
    expect((await jo.call("DELETE", `/api/plans/${p.id}/people/${v.me}`)).json).toEqual({ ok: true });
    expect((await jo.call("GET", `/api/plans/${p.id}`)).status).toBe(401);
    v = await p.see(p.frankie);
    expect(names(v)).toEqual(["Frankie"]);
    expect(needIn(v, "Dessert").left).toBe(1);
    expect(brought(v)).toEqual(["Bread by Frankie"]);
  });

  it("isn't for the organizer, who can take anyone else off or delete it", async () => {
    const p = await potluck();
    const jo = await p.guest("Jo");
    const v = await p.see(p.frankie);
    expect((await p.frankie.call("DELETE", `/api/plans/${p.id}/people/${v.me}`)).status).toBe(403);
    expect(names((await p.frankie.call("DELETE", `/api/plans/${p.id}/people/${personIn(v, "Jo").id}`)).json)).toEqual(["Frankie"]);
    expect((await jo.call("GET", `/api/plans/${p.id}`)).status).toBe(401);
    expect((await p.frankie.call("DELETE", `/api/plans/${p.id}`)).status).toBe(200);
    expect((await p.frankie.call("GET", "/api/plans")).json).toEqual([]);
    for (const table of ["plan_people", "plan_needs", "plan_own", "plan_keys"]) expect((p.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n, table).toBe(0);
  });

  it("gives a plan to the next person when its organizer deletes their account", async () => {
    const p = await potluck();
    await p.guest("Jo");
    await p.join(p.mum);
    const dessert = needIn(await p.see(p.frankie), "Dessert").id;
    await p.frankie.call("POST", `/api/plans/${p.id}/bringing`, { needId: dessert, what: "Pie" });
    const alone = (await p.frankie.call("POST", "/api/plans", { title: "Just me" })).json.id;
    expect((await p.frankie.call("DELETE", "/api/me", { confirm: true })).status).toBe(200);
    const v = await p.see(p.mum);
    expect(v.organizer).toBe(true);
    expect(names(v)).toEqual(["Jo", "Mum"]);
    expect(needIn(v, "Dessert").left).toBe(1);
    expect(p.db.prepare("SELECT 1 FROM plans WHERE id = ?").get(alone)).toBeUndefined();
  });

  it("moves someone's place to their account when they take over the list kept for them", async () => {
    const p = await potluck();
    const kept = (await p.frankie.call("POST", "/api/kept", { name: "Nana" })).json;
    const [nana] = (await p.see(p.frankie)).canAdd;
    let v = (await p.frankie.call("POST", `/api/plans/${p.id}/people`, { keptId: nana.id })).json as PlanView;
    await p.frankie.call("POST", `/api/plans/${p.id}/bringing`, { what: "Rolls", personId: personIn(v, "Nana").id });
    const { movePlans } = await import("../src/plans.ts");
    // Mum had joined herself too, so there are two places to make into one.
    await p.join(p.mum);
    movePlans(p.db, nana.id, p.mum.id);
    v = await p.see(p.mum);
    expect(names(v)).toEqual(["Frankie", "Mum"]);
    expect(brought(v)).toEqual(["Rolls by Mum"]);
    expect(kept).toBeTruthy();
  });
});

describe("the same as last time", () => {
  it("copies the list and what was forgotten, says what there was too much of, and leaves out who came and what they brought", async () => {
    const p = await potluck({ title: "Lake trip", starter: "camping", startsOn: "2026-11-20", endsOn: "2026-11-22" });
    await p.frankie.call("POST", "/api/kept", { name: "Ellie" });
    await p.frankie.call("POST", `/api/plans/${p.id}/people`, { keptId: (await p.see(p.frankie)).canAdd[0].id });
    await p.join(p.mum);
    const jo = await p.guest("Jo");
    let v = await p.see(p.frankie);
    expect(v.over).toBe(true);
    await p.frankie.call("POST", `/api/plans/${p.id}/own`, { title: "Stuffed rabbit", forId: personIn(v, "Ellie").id });
    await p.frankie.call("POST", `/api/plans/${p.id}/own`, { title: "Camera", forId: v.me });
    await jo.call("POST", `/api/plans/${p.id}/bringing`, { what: "Hammock" });
    const after = (who: { call: Call }, kind: string, what: string) => who.call("POST", `/api/plans/${p.id}/after`, { kind, what });
    await after(jo, "forgot", "Bug spray");
    await after(p.mum, "forgot", "bug  spray");
    await after(p.mum, "forgot", "cooler");
    await after(p.mum, "extra", "Hot dog buns");
    expect((await after(p.mum, "other", "x")).status).toBe(400);
    v = await p.see(p.mum);
    expect(v.after.map((a) => [a.kind, a.what, a.by, a.canRemove])).toEqual([["forgot", "Bug spray", "Jo", true], ["forgot", "bug  spray", "you", true], ["forgot", "cooler", "you", true], ["extra", "Hot dog buns", "you", true]]);
    expect((await jo.call("DELETE", `/api/plans/${p.id}/after/${v.after[3].id}`)).status).toBe(403);

    const [last] = (await p.frankie.call("GET", "/api/plans")).json as PlanSummary[];
    expect(last.copies).toEqual({ needs: 7, own: 6, forgot: 3 });
    const again = (await p.frankie.call("POST", "/api/plans", { title: "Lake trip", again: p.id })).json.id;
    const next = (await p.frankie.call("GET", `/api/plans/${again}`)).json as PlanView;
    expect(next.needs.map((n) => n.title)).toEqual([...v.needs.map((n) => n.title), "Bug spray"]);
    expect(needIn(next, "Bug spray").note).toBe("Forgotten last time");
    expect(needIn(next, "Bundle of firewood")).toMatchObject({ qty: 3, left: 3 });
    expect(next.tooMuchLastTime).toEqual(["Hot dog buns"]);
    expect(names(next)).toEqual(["Frankie", "Ellie"]);
    expect(next.own.map((o) => [o.title, o.forId && next.people.find((x) => x.id === o.forId)!.name])).toContainEqual(["Stuffed rabbit", "Ellie"]);
    expect(next.own.map((o) => [o.title, o.forId])).toContainEqual(["Camera", next.me]);
    expect(next.bringing).toEqual([]);
    expect(next.link).not.toBe(p.link);

    // Someone else who was there can start it again too, without anyone's own things. Someone who wasn't can't.
    const mums = (await p.mum.call("POST", "/api/plans", { title: "Lake trip", again: p.id })).json.id;
    const theirs = (await p.mum.call("GET", `/api/plans/${mums}`)).json as PlanView;
    expect(names(theirs)).toEqual(["Mum"]);
    expect(JSON.stringify(theirs)).not.toMatch(/rabbit|Camera/);
    expect((await p.person("Dad").call("POST", "/api/plans", { title: "Lake trip", again: p.id })).status).toBe(404);
  });

  it("is over the day after its last day, where the family is", async () => {
    const p = await potluck({ startsOn: "2026-12-04", endsOn: "2026-12-06" });
    // 11 PM on the last day in New York is already the next day in UTC.
    p.clock.now = new Date("2026-12-07T04:00:00Z");
    expect((await p.see(p.frankie)).over).toBe(false);
    p.clock.now = new Date("2026-12-07T05:30:00Z");
    expect((await p.see(p.frankie)).over).toBe(true);
  });

  it("lists what's coming up first, then no day yet, then the past, newest first", async () => {
    const t = setup();
    const frankie = t.person("Frankie");
    for (const [title, startsOn] of [["Old", "2025-06-01"], ["Someday", ""], ["June", "2027-06-11"], ["Recent", "2026-11-01"], ["Tomorrow", "2026-12-02"]]) await frankie.call("POST", "/api/plans", { title, startsOn });
    expect(((await frankie.call("GET", "/api/plans")).json as PlanSummary[]).map((x) => x.title)).toEqual(["Tomorrow", "June", "Someday", "Recent", "Old"]);
  });
});

describe("what someone can't eat", () => {
  it("is for everyone on the plan, and only they change it", async () => {
    const p = await potluck();
    const jo = await p.guest("Jo");
    const v = await p.see(jo);
    await jo.call("PATCH", `/api/plans/${p.id}/people/${v.me}`, { food: "Nuts" });
    expect(personIn(await p.see(p.frankie), "Jo").food).toBe("Nuts");
    expect((await jo.call("PATCH", `/api/plans/${p.id}/people/${personIn(v, "Frankie").id}`, { food: "Cheese" })).status).toBe(403);
    // Someone without an account can fix their name here, but not to somebody else's.
    expect((await jo.call("PATCH", `/api/plans/${p.id}/people/${v.me}`, { name: "Frankie" })).status).toBe(409);
    expect(names((await jo.call("PATCH", `/api/plans/${p.id}/people/${v.me}`, { name: "Joanna" })).json)).toEqual(["Frankie", "Joanna"]);
  });
});
