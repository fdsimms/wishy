import type { DB } from "./db.ts";
import { type Email, planAskEmail, planChangesEmail, planReminderEmail } from "./mail.ts";
import { addDays } from "./occasions.ts";
import { askedOf, bringingBy, openNeeds, type PlanRow } from "./plans.ts";
import type { Push } from "./push.ts";
import { stopLink } from "./reminders.ts";
import { QUIET_MINUTES } from "./watching.ts";
import { planWhen } from "../../shared/planWhen.ts";

// What plans tell people, apart from the invitation (planRoutes.ts):
//
// - The organizer asked them to bring something.
// - For whoever is organizing: someone can't come, isn't bringing something after all, or said no to being asked. Only what's
//   still true when it's sent: something someone else has picked since isn't mentioned.
// - A few days before, once: when and where it is, what they said they'd bring, and what's still needed.
//
// The first two wait until nothing has changed for a few minutes (QUIET_MINUTES), so several are one email and a slip put
// right at once is none. The last two follow the "Stop reminder emails" switch. Someone here with only the link has no
// address to write to, so they see it when they open the plan. Nothing here says anything about gifts.

/** How long before a plan its reminder goes out. */
const REMIND_DAYS = 3;
const DAY = 86400_000;

interface Config {
  webUrl: string;
  tz: string;
}
interface Notices {
  emails: Email[];
  pushes: { userId: string; push: Push }[];
}

const localDay = (now: Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
const localTime = (now: Date, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
const about = (plan: PlanRow, now: Date) => ({ title: plan.title, when: planWhen({ startsOn: plan.starts_on, endsOn: plan.ends_on, startsAt: plan.starts_at }, now), place: plan.place });
const isOver = (plan: PlanRow, today: string) => !!plan.starts_on && (plan.ends_on || plan.starts_on) < today;
const nameOf = (db: DB, userId: string) => (db.prepare("SELECT COALESCE(name, suggested_name, 'Someone') AS name FROM users WHERE id = ?").get(userId) as { name: string } | undefined)?.name ?? "Someone";

/** What's due to be told now, noted as told. Sending is the caller's. Run every few minutes. */
export function duePlanNotices(db: DB, config: Config, now: Date): Notices {
  const cutoff = new Date(now.getTime() - QUIET_MINUTES * 60_000).toISOString();
  const today = localDay(now, config.tz);
  const out: Notices = { emails: [], pushes: [] };
  const link = (plan: PlanRow) => `${config.webUrl}#/plan/${plan.id}`;
  const planOf = (id: string) => db.prepare("SELECT * FROM plans WHERE id = ?").get(id) as unknown as PlanRow;

  const asking = db
    .prepare("SELECT n.plan_id FROM plan_asks a JOIN plan_needs n ON n.id = a.need_id WHERE a.state = 'asked' AND a.told_at IS NULL GROUP BY n.plan_id HAVING MAX(a.created_at) <= ?")
    .all(cutoff) as { plan_id: string }[];
  for (const { plan_id } of asking) {
    const plan = planOf(plan_id);
    const asks = db
      .prepare(
        `SELECT a.id, a.qty, n.title, u.id AS user_id, u.email FROM plan_asks a JOIN plan_needs n ON n.id = a.need_id JOIN plan_people p ON p.id = a.person_id
           LEFT JOIN users u ON u.id = p.user_id AND u.kept = 0
         WHERE n.plan_id = ? AND a.state = 'asked' AND a.told_at IS NULL ORDER BY a.rowid`,
      )
      .all(plan_id) as { id: string; qty: number; title: string; user_id: string | null; email: string | null }[];
    for (const a of asks) db.prepare("UPDATE plan_asks SET told_at = ? WHERE id = ?").run(now.toISOString(), a.id);
    if (isOver(plan, today)) continue;
    const from = nameOf(db, plan.owner_id);
    for (const userId of new Set(asks.map((a) => a.user_id))) {
      if (!userId) continue;
      const theirs = asks.filter((a) => a.user_id === userId);
      const things = theirs.map((a) => (a.qty > 1 ? `${a.title} (${a.qty})` : a.title));
      out.emails.push(planAskEmail(theirs[0].email!, from, about(plan, now), things, link(plan)));
      out.pushes.push({ userId, push: { title: `${from} asked you to bring something`, body: `${plan.title}: ${things.join(", ")}`, url: link(plan) } });
    }
  }

  const changed = db.prepare("SELECT plan_id FROM plan_news GROUP BY plan_id HAVING MAX(created_at) <= ?").all(cutoff) as { plan_id: string }[];
  for (const { plan_id } of changed) {
    const plan = planOf(plan_id);
    const news = db
      .prepare("SELECT w.kind, w.who, w.need_id, n.title FROM plan_news w LEFT JOIN plan_needs n ON n.id = w.need_id WHERE w.plan_id = ? ORDER BY w.rowid")
      .all(plan_id) as { kind: "cant" | "drop" | "no"; who: string; need_id: string | null; title: string | null }[];
    const open = new Set(openNeeds(db, plan_id).map((n) => n.id));
    db.prepare("DELETE FROM plan_news WHERE plan_id = ?").run(plan_id);
    if (isOver(plan, today)) continue;
    const says = news
      .filter((n) => n.kind === "cant" || open.has(n.need_id!))
      .map((n) => (n.kind === "cant" ? `${n.who} can't come.` : n.kind === "no" ? `${n.title}: ${n.who} can't bring it.` : `${n.title}: ${n.who} isn't bringing it anymore.`));
    const changes = [...new Set(says)];
    if (!changes.length) continue;
    const { email, reminders } = db.prepare("SELECT email, reminders FROM users WHERE id = ?").get(plan.owner_id) as { email: string; reminders: number };
    if (reminders) out.emails.push(planChangesEmail(email, plan.title, changes, link(plan), stopLink(db, config.webUrl, plan.owner_id)));
    out.pushes.push({ userId: plan.owner_id, push: { title: plan.title, body: changes.length === 1 ? changes[0] : `${changes.length} changes`, url: link(plan) } });
  }
  return out;
}

/**
 * The reminders due now, recorded as sent: one for each person and each day a plan is on, so a plan that moves reminds
 * people again. Not to someone who only got on it in the last day, who has just seen all this. Run every hour, and only
 * sends from 9 in the morning, in the app's time zone.
 */
export function duePlanReminders(db: DB, config: Config, now: Date): Email[] {
  if (localTime(now, config.tz) < "09:00") return [];
  const today = localDay(now, config.tz);
  const plans = db.prepare("SELECT * FROM plans WHERE starts_on BETWEEN ? AND ?").all(today, addDays(today, REMIND_DAYS)) as unknown as PlanRow[];
  const out: Email[] = [];
  for (const plan of plans) {
    // It's started already.
    if (plan.starts_on === today && plan.starts_at && plan.starts_at <= localTime(now, config.tz)) continue;
    const kind = `plan:${plan.id}:${plan.starts_on}`;
    const people = db
      .prepare(
        `SELECT p.id, p.coming, u.id AS user_id, u.email, (SELECT x.user_id FROM plan_people x WHERE x.id = p.added_by) AS inviter FROM plan_people p JOIN users u ON u.id = p.user_id
         WHERE p.plan_id = ? AND p.coming != 'no' AND p.created_at <= ? AND u.kept = 0 AND u.name IS NOT NULL AND u.reminders = 1
           AND NOT EXISTS (SELECT 1 FROM reminders_sent s WHERE s.user_id = u.id AND s.kind = ?) ORDER BY p.created_at, p.rowid`,
      )
      .all(plan.id, new Date(now.getTime() - DAY).toISOString(), kind) as { id: string; coming: "yes" | "asked"; user_id: string; email: string; inviter: string | null }[];
    const needed = openNeeds(db, plan.id).map((n) => (n.open > 1 ? `${n.title} (${n.open})` : n.title));
    const days = Math.round((Date.parse(plan.starts_on) - Date.parse(today)) / DAY);
    const day = days === 0 ? "today" : days === 1 ? "tomorrow" : `on ${new Date(`${plan.starts_on}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })}`;
    for (const p of people) {
      const toPack = db
        .prepare("SELECT title FROM plan_own o WHERE plan_id = ? AND (for_id IS NULL OR for_id = ?) AND NOT EXISTS (SELECT 1 FROM plan_packed k WHERE k.own_id = o.id AND k.person_id = ?) ORDER BY sort, rowid")
        .all(plan.id, p.id, p.id) as { title: string }[];
      out.push(
        planReminderEmail(
          p.email,
          { ...about(plan, now), day },
          {
            ...(p.coming === "asked" ? { invitedBy: nameOf(db, p.inviter ?? plan.owner_id) } : {}),
            asked: { by: nameOf(db, plan.owner_id), things: askedOf(db, plan.id, p.id) },
            bringing: bringingBy(db, plan.id, p.id),
            toPack: p.coming === "asked" ? [] : toPack.map((o) => o.title),
            needed,
          },
          `${config.webUrl}#/plan/${plan.id}`,
          stopLink(db, config.webUrl, p.user_id),
        ),
      );
      db.prepare("INSERT INTO reminders_sent (user_id, kind, sent_at) VALUES (?, ?, ?)").run(p.user_id, kind, now.toISOString());
    }
  }
  return out;
}
