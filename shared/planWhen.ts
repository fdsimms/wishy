// When a plan is, in words: on its pages (web/src/planText.ts) and in its emails (server/src/planNotices.ts), so they
// never say it two ways. The dates and times are the plan's own ("2027-06-11", "15:00"), never a moment in a time zone.

const day = (ymd: string, year: boolean) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", ...(year ? { year: "numeric" } : {}) });
};

/** "3 PM" or "3:30 PM", from "15:00" or "15:30". */
export function clock(at: string): string {
  const [h, m] = at.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

/**
 * "Sunday, February 7 at 3 PM", or "Friday, June 11 to Sunday, June 13". The year is only said when it isn't this one or
 * the next. "" with no day.
 */
export function planWhen({ startsOn, endsOn, startsAt }: { startsOn: string; endsOn: string; startsAt?: string }, now = new Date()): string {
  if (!startsOn) return "";
  const away = Number(startsOn.slice(0, 4)) - now.getFullYear();
  const year = away < 0 || away > 1;
  const at = startsAt ? ` at ${clock(startsAt)}` : "";
  return endsOn ? `${day(startsOn, false)}${at} to ${day(endsOn, year)}` : `${day(startsOn, year)}${at}`;
}
