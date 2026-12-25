import { describe, expect, it } from "vitest";
import { WEB } from "./helpers.ts";
import { type Call, askIn, browser, needIn, personIn, potluck } from "./planHelpers.ts";
import { duePlanNotices, duePlanReminders } from "../src/planNotices.ts";
import type { PlanView } from "../../shared/plans.ts";

const CONFIG = { webUrl: WEB, tz: "America/New_York" };
const MINUTE = 60_000;

/** Frankie's potluck with Mum and Jo (who has only the link) on it, and what's due to be told after `minutes`. */
async function start(over: Record<string, unknown> = {}) {
  const p = await potluck(over);
  await p.join(p.mum);
  const jo = await p.guest("Jo");
  const later = (minutes: number) => {
    p.clock.now = new Date(p.clock.now.getTime() + minutes * MINUTE);
    return duePlanNotices(p.db, CONFIG, p.clock.now);
  };
  const ask = async (name: string, title: string, qty = 1) => {
    const v = await p.see(p.frankie);
    return p.frankie.call("POST", `/api/plans/${p.id}/asks`, { asks: [{ needId: needIn(v, title).id, personId: personIn(v, name).id, qty }] });
  };
  const bring = async (who: { call: Call }, title: string, body: Record<string, unknown> = {}) => who.call("POST", `/api/plans/${p.id}/bringing`, { needId: needIn(await p.see(who), title).id, ...body });
  const drop = async (who: { call: Call }) => {
    const v = await p.see(who);
    return who.call("DELETE", `/api/plans/${p.id}/bringing/${v.bringing.find((b) => b.by.includes(v.me))!.id}/people/${v.me}`);
  };
  return { ...p, jo, later, ask, bring, drop };
}

describe("telling someone they've been asked to bring something", () => {
  it("is one email once the organizer has finished, and never says anyone's address", async () => {
    const p = await start({ startsAt: "15:00", place: "12 Elm Street" });
    await p.ask("Mum", "Main dish");
    expect(p.later(9)).toEqual({ emails: [], pushes: [] });
    await p.ask("Mum", "Side dish", 2);
    expect(p.later(9).emails).toEqual([]);
    const { emails, pushes } = p.later(2);
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ to: "mum@example.com", fromName: "Frankie", subject: "Can you bring 2 things to Potluck at Mum's?" });
    expect(emails[0].text).toContain("- Main dish\n- Side dish (2)\n\n- When: Sunday, December 6 at 3 PM\n- Where: 12 Elm Street");
    expect(emails[0].text).toContain(`${WEB}#/plan/${p.id}`);
    expect(JSON.stringify(emails[0])).not.toContain("frankie@example.com");
    expect(emails[0].replyTo).toBeUndefined();
    expect(pushes).toEqual([{ userId: p.mum.id, push: { title: "Frankie asked you to bring something", body: "Potluck at Mum's: Main dish, Side dish (2)", url: `${WEB}#/plan/${p.id}` } }]);
    expect(p.later(60).emails).toEqual([]);
  });

  it("says nothing once it's been answered or taken back, or to someone with only the link", async () => {
    const p = await start();
    await p.ask("Mum", "Main dish");
    await p.mum.call("POST", `/api/plans/${p.id}/asks/${askIn(await p.see(p.frankie), "Mum", "Main dish").id}/answer`, { yes: true });
    await p.ask("Mum", "Dessert");
    await p.frankie.call("DELETE", `/api/plans/${p.id}/asks/${askIn(await p.see(p.frankie), "Mum", "Dessert").id}`);
    await p.ask("Jo", "Drinks");
    expect(p.later(11)).toEqual({ emails: [], pushes: [] });
    // Jo sees it when they open the plan.
    expect(askIn(await p.see(p.jo), "Jo", "Drinks")).toBeTruthy();
  });
});

describe("telling the organizer what changed", () => {
  it("is who can't come, who isn't bringing something after all and who said no, in one email", async () => {
    const p = await start();
    await p.bring(p.jo, "Main dish");
    await p.bring(p.mum, "Dessert");
    await p.ask("Mum", "Drinks");
    await p.mum.call("POST", `/api/plans/${p.id}/asks/${askIn(await p.see(p.frankie), "Mum", "Drinks").id}/answer`, { yes: false });
    await p.drop(p.mum);
    await p.jo.call("PUT", `/api/plans/${p.id}/coming`, { coming: false });
    const { emails, pushes } = p.later(11);
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ to: "frankie@example.com", subject: "Changes to Potluck at Mum's" });
    expect(emails[0].text).toContain("- Drinks: Mum can't bring it.\n- Dessert: Mum isn't bringing it anymore.\n- Jo can't come.\n- Main dish: Jo isn't bringing it anymore.\n");
    expect(emails[0].text).toContain("#/stop-reminders/");
    expect(emails[0].text).not.toContain("mum@example.com");
    expect(pushes).toEqual([{ userId: p.frankie.id, push: { title: "Potluck at Mum's", body: "4 changes", url: `${WEB}#/plan/${p.id}` } }]);
    expect(p.later(60).emails).toEqual([]);
  });

  it("leaves out what was put right, and what the organizer did", async () => {
    const p = await start();
    // Put right by the same person.
    await p.bring(p.mum, "Main dish");
    await p.drop(p.mum);
    await p.bring(p.mum, "Main dish");
    await p.jo.call("PUT", `/api/plans/${p.id}/coming`, { coming: false });
    await p.jo.call("PUT", `/api/plans/${p.id}/coming`, { coming: true });
    // By somebody else.
    await p.bring(p.jo, "Dessert");
    await p.drop(p.jo);
    await p.bring(p.mum, "Dessert");
    // By the organizer.
    await p.bring(p.frankie, "Drinks");
    await p.drop(p.frankie);
    await p.frankie.call("DELETE", `/api/plans/${p.id}/people/${personIn(await p.see(p.frankie), "Jo").id}`);
    expect(p.later(11)).toEqual({ emails: [], pushes: [] });
  });

  it("still names someone who left", async () => {
    const p = await start();
    await p.bring(p.mum, "Main dish");
    await p.mum.call("DELETE", `/api/plans/${p.id}/people/${(await p.see(p.mum)).me}`);
    expect(p.later(11).emails[0].text).toContain("- Mum can't come.\n- Main dish: Mum isn't bringing it anymore.\n");
  });

  it("sends no email to an organizer who turned reminders off, or about a plan that's over", async () => {
    const p = await start();
    p.db.prepare("UPDATE users SET reminders = 0 WHERE id = ?").run(p.frankie.id);
    await p.mum.call("PUT", `/api/plans/${p.id}/coming`, { coming: false });
    const quiet = p.later(11);
    expect(quiet.emails).toEqual([]);
    expect(quiet.pushes).toHaveLength(1);
    p.db.prepare("UPDATE users SET reminders = 1 WHERE id = ?").run(p.frankie.id);
    p.clock.now = new Date("2026-12-07T17:00:00Z");
    await p.jo.call("PUT", `/api/plans/${p.id}/coming`, { coming: false });
    expect(p.later(11)).toEqual({ emails: [], pushes: [] });
  });
});

describe("a few days before a plan", () => {
  const due = (p: { db: Parameters<typeof duePlanReminders>[0] }, at: string) => duePlanReminders(p.db, CONFIG, new Date(at));

  it("says when and where, what they're bringing and what's still needed, once", async () => {
    const p = await start({ startsAt: "15:00", place: "12 Elm Street" });
    await p.bring(p.mum, "Main dish", { what: "Lasagna" });
    await p.ask("Mum", "Drinks");
    const mums = await p.see(p.mum);
    await p.mum.call("PUT", `/api/plans/${p.id}/own/${mums.own[0].id}/packed`, { personId: mums.me, packed: true });
    // Four days before, and before 9 on the day it's due.
    expect(due(p, "2026-12-02T17:00:00Z")).toEqual([]);
    expect(due(p, "2026-12-03T13:59:00Z")).toEqual([]);
    const emails = due(p, "2026-12-03T14:00:00Z");
    // Jo has only the link, so there's no address to write to.
    expect(emails.map((e) => e.to)).toEqual(["frankie@example.com", "mum@example.com"]);
    const mum = emails[1];
    expect(mum.subject).toBe("Potluck at Mum's is on Sunday");
    expect(mum.text).toContain("- When: Sunday, December 6 at 3 PM\n- Where: 12 Elm Street");
    expect(mum.text).toContain("Frankie asked if you can bring:\n\n- Drinks");
    expect(mum.text).toContain("You said you're bringing:\n\n- Lasagna");
    expect(mum.text).toContain("You haven't checked these off your own packing yet:\n\n- A container for leftovers");
    expect(mum.text).toMatch(/Still needed, if you can bring something:\n\n- Side dish \(3\)\n- Dessert/);
    expect(mum.text).toContain("#/stop-reminders/");
    expect(mum.text).not.toContain("frankie@example.com");
    expect(due(p, "2026-12-04T14:00:00Z")).toEqual([]);
    // Moving it reminds people again.
    await p.frankie.call("PATCH", `/api/plans/${p.id}`, { title: "Potluck at Mum's", startsOn: "2026-12-12" });
    expect(due(p, "2026-12-11T14:00:00Z").map((e) => e.subject)).toEqual(["Potluck at Mum's is tomorrow", "Potluck at Mum's is tomorrow"]);
  });

  it("asks someone who hasn't answered, and leaves alone who can't come, turned them off, or just got on it", async () => {
    const p = await start();
    const dad = p.person("Dad");
    const nana = p.person("Nana");
    p.db.prepare("UPDATE users SET invited_by = ? WHERE id IN (?, ?)").run(p.frankie.id, dad.id, nana.id);
    await p.invite(dad);
    await p.mum.call("PUT", `/api/plans/${p.id}/coming`, { coming: false });
    p.db.prepare("UPDATE users SET reminders = 0 WHERE id = ?").run(p.frankie.id);
    p.clock.now = new Date("2026-12-04T10:00:00Z");
    await p.invite(nana);
    const emails = due(p, "2026-12-04T15:00:00Z");
    expect(emails.map((e) => e.to)).toEqual(["dad@example.com"]);
    expect(emails[0].text).toContain("Frankie invited you, and you haven't said if you're coming.");
    expect(emails[0].text).not.toContain("packing");
  });

  it("isn't sent on the day once it has started, or for a plan with no day", async () => {
    const late = await start({ startsOn: "2026-12-03", startsAt: "09:30" });
    expect(due(late, "2026-12-03T14:45:00Z")).toEqual([]);
    expect(due(late, "2026-12-03T14:15:00Z")[0].subject).toBe("Potluck at Mum's is today");
    expect(due(await start({ startsOn: "" }), "2026-12-03T15:00:00Z")).toEqual([]);
  });
});

describe("adding a plan to a calendar", () => {
  const file = async (p: Awaited<ReturnType<typeof start>>, who: { call: Call }) => {
    const v: PlanView = await p.see(who);
    // Opened outside the app, with nobody signed in.
    const res = await p.app.request(`/api/plan-calendar/${v.calendar}.ics`);
    return { status: res.status, type: res.headers.get("Content-Type"), lines: (await res.text()).replaceAll("\r\n ", "").split("\r\n") };
  };

  it("has the day, the time and the place", async () => {
    const p = await start({ title: "Ribs; chips, and dip", startsAt: "15:00", place: "12 Elm Street, Springfield", details: "Park on the street.\nBring a chair." });
    const { status, type, lines } = await file(p, p.jo);
    expect(status).toBe(200);
    expect(type).toBe("text/calendar; charset=utf-8");
    expect(lines).toEqual([
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Wishy//Plans//EN",
      "BEGIN:VEVENT",
      `UID:plan-${p.id}@wishy`,
      expect.stringMatching(/^DTSTAMP:\d{8}T\d{6}Z$/),
      "DTSTART:20261206T150000",
      "DURATION:PT2H",
      "SUMMARY:Ribs\\; chips\\, and dip",
      "LOCATION:12 Elm Street\\, Springfield",
      `DESCRIPTION:Park on the street.\\nBring a chair.\\n\\nWho's coming and what to bring: ${WEB}#/plan/${p.id}`,
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ]);
  });

  it("is all day with no time, and every day of a trip", async () => {
    const day = await start();
    expect((await file(day, day.mum)).lines).toEqual(expect.arrayContaining(["DTSTART;VALUE=DATE:20261206", "DTEND;VALUE=DATE:20261207"]));
    const trip = await start({ startsOn: "2026-12-30", endsOn: "2027-01-02", startsAt: "15:00" });
    expect((await file(trip, trip.mum)).lines).toEqual(expect.arrayContaining(["DTSTART;VALUE=DATE:20261230", "DTEND;VALUE=DATE:20270103", "SUMMARY:Potluck at Mum's"]));
    expect((await file(trip, trip.mum)).lines.find((l) => l.startsWith("DESCRIPTION"))).toContain("Starts at 3 PM on the first day.");
  });

  it("never has a line too long for a calendar app, or cuts a letter in half", async () => {
    const p = await start({ details: "Crème brûlée 🍮 ".repeat(20) });
    const text = await (await p.app.request(`/api/plan-calendar/${(await p.see(p.mum)).calendar}.ics`)).text();
    expect(Math.max(...text.split("\r\n").map((l) => Buffer.byteLength(l)))).toBeLessThanOrEqual(75);
    expect(text).not.toContain("\uFFFD");
    expect(text.replaceAll("\r\n ", "")).toContain("Crème brûlée 🍮 Crème");
  });

  it("is each person's own address, and stops when they're off the plan or it has no day", async () => {
    const p = await start();
    const mums = (await p.see(p.mum)).calendar;
    expect((await p.see(p.jo)).calendar).not.toBe(mums);
    const get = async () => (await browser(p).call("GET", `/api/plan-calendar/nothing.ics`)).status;
    expect(await get()).toBe(404);
    await p.mum.call("DELETE", `/api/plans/${p.id}/people/${(await p.see(p.mum)).me}`);
    expect((await p.app.request(`/api/plan-calendar/${mums}.ics`)).status).toBe(404);
    await p.frankie.call("PATCH", `/api/plans/${p.id}`, { title: "Potluck", startsOn: "" });
    expect((await file(p, p.jo)).status).toBe(404);
  });
});
