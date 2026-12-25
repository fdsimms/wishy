import { describe, expect, it } from "vitest";
import { planIconFor } from "../../web/src/planIcon.tsx";
import { inviteMessage, linesIn, nextPlan, placeLink, saysAgain, saysAsked, saysBringing, saysCount, saysNeeded, saysStillNeeded, saysYours, thingsIn, tooLong } from "../../web/src/planText.ts";
import { parse } from "../../web/src/route.ts";
import { STARTERS } from "../../shared/plans.ts";
import { planWhen } from "../../shared/planWhen.ts";

const people = [{ id: "a", name: "Frankie" }, { id: "b", name: "Theo" }, { id: "c", name: "Jo" }];
const view = { me: "a", over: false, people };

describe("a plan's words", () => {
  it("says who's bringing something, you first", () => {
    const says = (by: string[], qty = 1, over = false) => saysBringing({ by, qty }, { ...view, over });
    expect(says(["a"])).toBe("You're bringing it");
    expect(says(["c"])).toBe("Jo is bringing it");
    expect(says(["c"], 2)).toBe("Jo is bringing 2");
    expect(says(["b", "a"])).toBe("You and Theo are bringing it");
    expect(says(["b", "c", "a"])).toBe("You, Theo and Jo are bringing it");
    expect(says(["c"], 1, true)).toBe("Jo brought it");
    expect(says(["b", "a"], 2, true)).toBe("You and Theo brought 2");
  });

  it("says what's still needed", () => {
    expect(saysNeeded({ qty: 1, left: 1 }, false)).toBe("Nobody yet");
    expect(saysNeeded({ qty: 3, left: 3 }, false)).toBe("3 needed");
    expect(saysNeeded({ qty: 3, left: 2 }, false)).toBe("2 more needed");
    expect(saysNeeded({ qty: 3, left: 1 }, true)).toBe("1 more was needed");
    expect(saysNeeded({ qty: 1, left: 1 }, true)).toBe("Nobody said they'd bring it");
  });

  it("says the day or days, with the year only when it's far off", () => {
    const now = new Date(2026, 11, 24);
    const dates = (startsOn: string, endsOn = "", startsAt = "") => planWhen({ startsOn, endsOn, startsAt }, now);
    expect(dates("")).toBe("");
    expect(dates("2027-02-07")).toBe("Sunday, February 7");
    expect(dates("2027-06-11", "2027-06-13")).toBe("Friday, June 11 to Sunday, June 13");
    expect(dates("2025-06-13", "2025-06-15")).toBe("Friday, June 13 to Sunday, June 15, 2025");
    expect(dates("2027-02-07", "", "15:00")).toBe("Sunday, February 7 at 3 PM");
    expect(dates("2027-02-07", "", "00:30")).toBe("Sunday, February 7 at 12:30 AM");
    expect(dates("2027-06-11", "2027-06-13", "12:05")).toBe("Friday, June 11 at 12:05 PM to Sunday, June 13");
  });

  it("goes with its link in a message, with when and where on lines of their own", () => {
    const trip = { title: "Lake trip", startsOn: "", endsOn: "", startsAt: "", place: "" };
    const last = "See who's coming and pick what you're bringing here: https://x/#/join/abc";
    expect(inviteMessage(trip, "https://x/#/join/abc")).toBe(`Lake trip\n${last}`);
    const y = new Date().getFullYear();
    expect(inviteMessage({ ...trip, startsOn: `${y}-02-07`, startsAt: "15:00", place: "12 Elm Street" }, "https://x/#/join/abc")).toMatch(/^Lake trip\nWhen: [A-Z][a-z]+, February 7 at 3 PM\nWhere: 12 Elm Street\nSee who's coming/);
  });

  it("opens a map of the place, or the link when it's one", () => {
    expect(placeLink("12 Elm Street, Springfield")).toBe("https://www.google.com/maps/search/?api=1&query=12%20Elm%20Street%2C%20Springfield");
    expect(placeLink("https://meet.example.com/abc")).toBe("https://meet.example.com/abc");
    expect(placeLink("javascript:alert(1)")).toMatch(/^https:\/\/www\.google\.com\//);
  });

  it("says what's needed, then who hasn't answered, then that there's nothing left", () => {
    const need = (left: number) => ({ id: "n", title: "Chairs", note: "", qty: 6, left, asks: false, canChange: true });
    const ask = (more = {}) => ({ id: "q", needId: "n", personId: "b", qty: 4, ...more });
    expect(saysCount({ needs: [need(2)], asks: [ask()] })).toBe("2 still needed");
    expect(saysCount({ needs: [need(0)], asks: [ask()] })).toBe("Waiting for 1 answer");
    expect(saysCount({ needs: [need(0)], asks: [ask({ no: true })] })).toBe("We have everything");
    // A plan as an older answer kept on the device has it.
    expect(saysCount({ needs: [need(0)] })).toBe("We have everything");
    expect(saysAsked(ask(), [need(0)])).toBe("Chairs (4)");
    expect(saysAsked(ask({ qty: 1 }), [need(0)])).toBe("Chairs");
  });
});

describe("adding several at once", () => {
  it("takes a list as it was typed or pasted from anywhere", () => {
    expect(linesIn("- Ice\n\n  * Paper plates \r\n1. Cups\n2) Napkins\n- [ ] Forks\n[x] Knives\n☐ Spoons\n• 2 liters of soda")).toEqual(["Ice", "Paper plates", "Cups", "Napkins", "Forks", "Knives", "Spoons", "2 liters of soda"]);
    expect(linesIn(" \n\n")).toEqual([]);
  });
  it("reads how many with an x, and leaves other numbers alone", () => {
    expect(thingsIn("Chairs x6\n6x chairs\n3 x tents\nCups, x 20\n7-Up\n2 liters of soda\nBox 12\nIce x0\nx2")).toEqual([
      { title: "Chairs", qty: 6 },
      { title: "chairs", qty: 6 },
      { title: "tents", qty: 3 },
      { title: "Cups", qty: 20 },
      { title: "7-Up", qty: 1 },
      { title: "2 liters of soda", qty: 1 },
      { title: "Box 12", qty: 1 },
      { title: "Ice x0", qty: 1 },
      { title: "x2", qty: 1 },
    ]);
  });
  it("says which line is too long", () => {
    expect(tooLong(["Ice", "x".repeat(80)])).toBe("");
    expect(tooLong(["Ice", `Please bring ${"x".repeat(80)}`])).toBe('This line is too long: "Please bring xxxxxxxxxxxxxxxxxxxxxxxxxxx…". Make it 80 letters or fewer, or put each thing on its own line.');
  });
});

describe("starting the same again", () => {
  it("says which one, and what was forgotten", () => {
    expect(saysAgain({ startsOn: "2026-06-12", copies: { forgot: 2 } })).toBe("The list from June 2026, plus the 2 things you forgot");
    expect(saysAgain({ startsOn: "2026-06-12", copies: { forgot: 1 } })).toBe("The list from June 2026, plus the thing you forgot");
    expect(saysAgain({ startsOn: "", copies: { forgot: 0 } })).toBe("The same list");
  });
});

describe("your next plan on Home", () => {
  const plan = (startsOn: string, over = false, coming?: "asked" | "no") => ({ startsOn, over, coming });
  it("is the soonest one with a day that isn't over", () => {
    expect(nextPlan([plan("2027-02-07"), plan("2027-06-11"), plan(""), plan("2026-06-12", true)])?.startsOn).toBe("2027-02-07");
  });
  it("is never one with no day, or a past one", () => {
    expect(nextPlan([plan(""), plan("2026-06-12", true)])).toBeUndefined();
    expect(nextPlan([])).toBeUndefined();
  });
  it("is never one you can't come to, or haven't answered", () => {
    expect(nextPlan([plan("2027-02-07", false, "asked"), plan("2027-03-07", false, "no"), plan("2027-06-11")])?.startsOn).toBe("2027-06-11");
  });
  it("says what you're bringing and what's still needed", () => {
    expect(saysYours([])).toBe("");
    expect(saysYours(["Chili"])).toBe("You're bringing Chili");
    expect(saysYours(["Chili", "Ice", "Cups"])).toBe("You're bringing Chili, Ice and Cups");
    expect(saysYours(["Chili", "Ice", "Cups", "Plates"])).toBe("You're bringing Chili, Ice and 2 more things");
    expect(saysStillNeeded(0)).toBe("");
    expect(saysStillNeeded(1)).toBe("1 thing is still needed");
    expect(saysStillNeeded(5)).toBe("5 things are still needed");
  });
});

describe("a plan's addresses", () => {
  it("reads each of its pages, and a sign-in link on the way to one", () => {
    expect(parse("#/plans")).toEqual({ name: "plans" });
    expect(parse("#/plans/new")).toEqual({ name: "startplan", again: undefined });
    expect(parse("#/plans/new/p1")).toEqual({ name: "startplan", again: "p1" });
    expect(parse("#/plan/p1")).toEqual({ name: "plan", id: "p1" });
    expect(parse("#/plan/p1/after")).toEqual({ name: "planafter", id: "p1" });
    expect(parse("#/join/tok-en_1")).toEqual({ name: "join", link: "tok-en_1" });
    expect(parse("#/signin/abc/join/tok-en_1")).toEqual({ name: "signin", token: "abc", next: "join/tok-en_1" });
    expect(parse("#/plan/p1/edit")).toEqual({ name: "planedit", id: "p1" });
    expect(parse("#/signin/abc/plan/p1")).toEqual({ name: "signin", token: "abc", next: "plan/p1" });
  });
});

describe("the drawing beside something on a plan", () => {
  it("is what the name says it is", () => {
    const names = {
      "Bag of ice": "ice",
      "Green beans": "bowl",
      "Pecan pie": "cake",
      "6 folding chairs": "seat",
      "Tent for 4": "tent",
      "Hand truck": "truck",
      "Bundle of firewood": "flame",
      "Card games": "dice",
      "Toolbox": "tools",
      "Moving blankets": "blanket",
      "A surprise": "basket",
    };
    expect(Object.fromEntries(Object.keys(names).map((n) => [n, planIconFor(n)]))).toEqual(names);
  });

  it("falls back to what the list calls it", () => {
    expect(planIconFor("Grandma's recipe", "Dessert")).toBe("cake");
    expect(planIconFor("", "Main dish")).toBe("pot");
  });

  it("is known for everything a new plan starts with", () => {
    for (const s of STARTERS) for (const n of s.needs) expect(planIconFor(n.title), n.title).not.toBe("basket");
  });
});
