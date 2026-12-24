import { describe, expect, it } from "vitest";
import { planIconFor } from "../../web/src/planIcon.tsx";
import { inviteMessage, nextPlan, planDates, saysAgain, saysBringing, saysNeeded, saysStillNeeded, saysYours } from "../../web/src/planText.ts";
import { parse } from "../../web/src/route.ts";
import { STARTERS } from "../../shared/plans.ts";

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
    const dates = (startsOn: string, endsOn = "") => planDates({ startsOn, endsOn }, now);
    expect(dates("")).toBe("");
    expect(dates("2027-02-07")).toBe("Sunday, February 7");
    expect(dates("2027-06-11", "2027-06-13")).toBe("Friday, June 11 to Sunday, June 13");
    expect(dates("2025-06-13", "2025-06-15")).toBe("Friday, June 13 to Sunday, June 15, 2025");
    expect(inviteMessage({ title: "Lake trip", startsOn: "", endsOn: "" }, "https://x/#/join/abc")).toBe("Lake trip. See who's coming and pick what you're bringing here: https://x/#/join/abc");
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
  const plan = (startsOn: string, over = false) => ({ startsOn, over });
  it("is the soonest one with a day that isn't over", () => {
    expect(nextPlan([plan("2027-02-07"), plan("2027-06-11"), plan(""), plan("2026-06-12", true)])?.startsOn).toBe("2027-02-07");
  });
  it("is never one with no day, or a past one", () => {
    expect(nextPlan([plan(""), plan("2026-06-12", true)])).toBeUndefined();
    expect(nextPlan([])).toBeUndefined();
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
