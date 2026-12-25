import { describe, expect, it } from "vitest";
import { giftYear, longDate } from "../../web/src/occasionDates.ts";

describe("how a day is said", () => {
  // The day after Christmas, the next one is nearly a year away, and "December 25" reads as the one that was yesterday.
  it("gives the year when it isn't this one", () => {
    const now = new Date(2026, 11, 26, 9);
    expect(longDate("2026-12-31", now)).toBe("December 31");
    expect(longDate("2027-12-25", now)).toBe("December 25, 2027");
    expect(longDate("2027-01-02", now)).toBe("January 2, 2027");
    expect(longDate("2025-12-25", now)).toBe("December 25, 2025");
  });
});

describe("the year a gift was for", () => {
  it("is the occasion's own, not the day after's", () => {
    expect(giftYear({ forName: "Birthday", revealOn: "2027-01-01" })).toBe("2026");
    expect(giftYear({ forName: "Christmas", revealOn: "2026-12-26" })).toBe("2026");
  });

  it("is the day's own when it was opened on the day, or the giver picked the day", () => {
    expect(giftYear({ forName: "New Year", revealOn: "2027-01-01", opening: { opened: true } })).toBe("2027");
    expect(giftYear({ forName: "", revealOn: "2027-01-01" })).toBe("2027");
    expect(giftYear({ forName: "Christmas", revealOn: null })).toBe("");
  });
});
