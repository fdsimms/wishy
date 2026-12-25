import type { DB } from "./db.ts";
import { HttpError } from "./errors.ts";
import { addDays } from "./occasions.ts";
import type { PlanRow } from "./plans.ts";
import { clock } from "../../shared/planWhen.ts";

// "Add to calendar" on a plan: a file any calendar app opens (iCalendar, RFC 5545). A phone opens it outside the app, in a
// browser that isn't signed in, so its address has a secret of its own instead of needing a cookie: one for each person on
// a plan (plan_people.calendar), sent only to them, and gone when they're off it.

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([;,])/g, "\\$1");

/** A line can be 75 bytes, and a longer one goes on after a line break and a space. Never cut inside a character. */
function fold(line: string): string {
  const out: string[] = [];
  let part = "";
  for (const ch of line) {
    if (Buffer.byteLength(part + ch) > 74) {
      out.push(part);
      part = "";
    }
    part += ch;
  }
  return [...out, part].join("\r\n ");
}

/**
 * The day with its time, or the days all through for a trip or a plan with no time. The time has no zone on purpose: it's
 * 3 PM where the plan is. A plan has no time it ends, so one that starts at 3 is put down for two hours.
 */
export function planCalendar(plan: Pick<PlanRow, "id" | "title" | "starts_on" | "ends_on" | "starts_at" | "place" | "details">, link: string, at: string): string {
  const d = (ymd: string) => ymd.replaceAll("-", "");
  const first = plan.starts_at && plan.ends_on ? `Starts at ${clock(plan.starts_at)} on the first day.` : "";
  const timed = plan.starts_at && !plan.ends_on;
  const when = timed
    ? [`DTSTART:${d(plan.starts_on)}T${plan.starts_at.replace(":", "")}00`, "DURATION:PT2H"]
    : [`DTSTART;VALUE=DATE:${d(plan.starts_on)}`, `DTEND;VALUE=DATE:${d(addDays(plan.ends_on || plan.starts_on, 1))}`];
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Wishy//Plans//EN",
      "BEGIN:VEVENT",
      `UID:plan-${plan.id}@wishy`,
      `DTSTAMP:${at.replace(/[-:]|\.\d+/g, "")}`,
      ...when,
      `SUMMARY:${esc(plan.title)}`,
      ...(plan.place ? [`LOCATION:${esc(plan.place)}`] : []),
      `DESCRIPTION:${esc([first, plan.details, `Who's coming and what to bring: ${link}`].filter(Boolean).join("\n\n"))}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .map(fold)
      .join("\r\n") + "\r\n"
  );
}

/** The plan someone's own calendar address is for. */
export function planOfCalendar(db: DB, secret: string): PlanRow {
  const plan = secret ? (db.prepare("SELECT p.* FROM plans p JOIN plan_people x ON x.plan_id = p.id WHERE x.calendar = ?").get(secret) as PlanRow | undefined) : undefined;
  if (!plan?.starts_on) throw new HttpError(404, "This plan isn't here anymore, or it has no date. Open the plan in Wishy to check.");
  return plan;
}
