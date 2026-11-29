import { serve } from "@hono/node-server";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { openDb } from "./db.ts";
import { createApp } from "./app.ts";
import { ensureAllSeasons } from "./actions.ts";
import { todayIn } from "./views.ts";
import { sendNewItemNotices } from "./watching.ts";
import { LogMailer, ResendMailer, type Mailer } from "./mail.ts";

const env = process.env;
const dbPath = env.DATABASE_PATH ?? "./data/wishy.db";
mkdirSync(dirname(dbPath), { recursive: true });

let mailer: Mailer;
if (env.RESEND_API_KEY) {
  mailer = new ResendMailer(env.RESEND_API_KEY, env.MAIL_FROM ?? "Wishy <wishy@frankiesimms.com>");
} else {
  console.warn("RESEND_API_KEY isn't set, so emails are printed here instead of sent.");
  mailer = new LogMailer();
}

const webUrl = env.WEB_URL ?? "http://localhost:5173/wishy/";
const tz = env.APP_TZ ?? "America/New_York";
const db = openDb(dbPath);
const app = createApp(db, mailer, {
  webUrl,
  adminEmails: new Set((env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)),
  tz,
  secureCookies: webUrl.startsWith("https:"),
});

// Everyone gets a list for the current Christmas, and on December 26 each one rolls over to the next
// year's, even for people who haven't opened the app. Checked now and every hour.
const ymdOf = (d: Date) => todayIn(tz, d);
const sweep = () => {
  try {
    const made = ensureAllSeasons(db, ymdOf(new Date()), ymdOf);
    if (made) console.log(`Made ${made} list${made === 1 ? "" : "s"} for the current Christmas.`);
  } catch (e) {
    console.error("Couldn't make this Christmas's lists:", e);
  }
};
sweep();
setInterval(sweep, 60 * 60 * 1000).unref();

// Emails to people watching a list, about what went on it. Every few minutes, since a list has to
// stay quiet for a while first (one email for a pile of new items, not one each).
const notify = () => sendNewItemNotices(db, mailer, { now: new Date(), webUrl }).catch((e) => console.error("Couldn't send new-item emails:", e));
setInterval(notify, 5 * 60 * 1000).unref();

const port = Number(env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => console.log(`Wishy API on http://localhost:${port}`));
