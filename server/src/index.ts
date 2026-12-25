import { serve } from "@hono/node-server";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { openDb } from "./db.ts";
import { createApp } from "./app.ts";
import { ensureAllLists } from "./actions.ts";
import { todayIn } from "./views.ts";
import { sendNewItemNotices } from "./watching.ts";
import { LogMailer, ResendMailer, type Mailer, sendOrLog } from "./mail.ts";
import { sweepSignIns } from "./auth.ts";
import { dueReminders } from "./reminders.ts";
import { duePlanNotices, duePlanReminders } from "./planNotices.ts";
import { watchPrices } from "./prices.ts";
import { fetchPreview } from "./preview.ts";
import { fillPictures } from "./pictureFills.ts";
import { sweepPictures } from "./pictures.ts";
import { sweepCardPhotos } from "./cards.ts";
import { sweepOAuth } from "./oauth.ts";
import { backUp, DEFAULT_KEEP } from "./backups.ts";
import { NoPush, WebPushSender, type PushSender, notify as notifyDevices } from "./push.ts";
import { loadCodesKey } from "./codes.ts";
import { keepOpened, tellNewlyArrived } from "./openings.ts";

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

let push: PushSender = new NoPush();
if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
  push = new WebPushSender(env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, env.VAPID_SUBJECT ?? "mailto:wishy@frankiesimms.com");
} else {
  console.warn("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY aren't set, so notifications on phones are off.");
}

// Beside the database, on its volume. Without it nothing can be wrapped to open, and everything else works.
let codesKey: Buffer | null = null;
try {
  codesKey = loadCodesKey(join(dirname(dbPath), "codes.key"));
} catch (e) {
  console.error("Couldn't read or make the key for gifts to open in Wishy, so they're off:", e);
}

const webUrl = env.WEB_URL ?? "http://localhost:5173/wishy/";
const tz = env.APP_TZ ?? "America/New_York";
const port = Number(env.PORT ?? 8787);
const db = openDb(dbPath);
const app = createApp(db, mailer, {
  webUrl,
  apiUrl: (env.API_URL ?? `http://localhost:${port}`).replace(/\/$/, ""),
  adminEmails: new Set((env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)),
  tz,
  secureCookies: webUrl.startsWith("https:"),
  onFly: !!env.FLY_APP_NAME,
  push,
  codesKey,
});

try {
  keepOpened(db, codesKey);
} catch (e) {
  console.error("Couldn't put gifts opened before with their people's gift cards and vouchers:", e);
}

// Everyone has a list, even people who haven't opened the app. Reminder emails go out from here too. Checked now,
// every hour, and on any request when the last check was over an hour ago: fly.toml
// keeps this machine running, but if it's ever suspended it runs no timers. The Wake workflow requests
// /health as a backup, though GitHub skips most of its runs.
const ymdOf = (d: Date) => todayIn(tz, d);
let lastSweep = 0;
const sweep = () => {
  lastSweep = Date.now();
  try {
    const made = ensureAllLists(db);
    if (made) console.log(`Made ${made} list${made === 1 ? "" : "s"}.`);
  } catch (e) {
    console.error("Couldn't make missing lists:", e);
  }
  try {
    sweepPictures(db, new Date());
  } catch (e) {
    console.error("Couldn't clear unused pictures:", e);
  }
  try {
    sweepCardPhotos(db, new Date());
  } catch (e) {
    console.error("Couldn't clear unused photos of gift cards and vouchers:", e);
  }
  try {
    sweepOAuth(db, new Date());
  } catch (e) {
    console.error("Couldn't clear expired Claude connections:", e);
  }
  try {
    sweepSignIns(db, new Date());
  } catch (e) {
    console.error("Couldn't clear old sign-ins:", e);
  }
  // A copy of the database beside it, once a day (backups.ts). The check is every hour like the rest.
  try {
    const keep = Number(env.BACKUP_KEEP) > 0 ? Number(env.BACKUP_KEEP) : DEFAULT_KEEP;
    const made = backUp(db, join(dirname(dbPath), "backups"), ymdOf(new Date()), keep);
    if (made) console.log(`Backed up the database to ${made}.`);
  } catch (e) {
    console.error("Couldn't back up the database:", e);
  }
  // Reminder emails, checked every hour like the lists.
  try {
    for (const email of dueReminders(db, { webUrl, tz }, new Date())) void sendOrLog(mailer, email);
  } catch (e) {
    console.error("Couldn't work out reminder emails:", e);
  }
  try {
    for (const email of duePlanReminders(db, { webUrl, tz }, new Date())) void sendOrLog(mailer, email);
  } catch (e) {
    console.error("Couldn't work out reminder emails about plans:", e);
  }
  // Tell people about gifts to open whose day is today.
  try {
    tellNewlyArrived(db, mailer, push, { webUrl, tz }, new Date());
  } catch (e) {
    console.error("Couldn't tell people about gifts to open:", e);
  }
  // Every wish's price, read from its store once a day, to tell the people getting it about a drop (prices.ts). One sweep at a time.
  if (!readingPrices) {
    readingPrices = true;
    watchPrices(db, { now: new Date(), webUrl, tz, read: (url) => fetchPreview(url), push })
      .then((emails) => emails.forEach((email) => void sendOrLog(mailer, email)))
      .catch((e) => console.error("Couldn't check prices:", e))
      .finally(() => {
        readingPrices = false;
      });
  }
  // Pictures for wishes from before links brought their own (pictureFills.ts), until each has been tried once.
  if (!fillingPictures) {
    fillingPictures = true;
    fillPictures(db, fetchPreview)
      .then((n) => n && console.log(`Added ${n} picture${n === 1 ? "" : "s"} from store pages.`))
      .catch((e) => console.error("Couldn't add pictures from store pages:", e))
      .finally(() => {
        fillingPictures = false;
      });
  }
};
let readingPrices = false;
let fillingPictures = false;
sweep();
setInterval(sweep, 60 * 60 * 1000).unref();

// Emails to people watching a list, about what went on it. Every few minutes, since a list has to
// stay quiet for a while first (one email for a pile of new items, not one each). The same goes for what plans tell
// people: what they've been asked to bring, and for whoever is organizing, who can't come or isn't bringing something.
let lastNotify = 0;
const notify = () => {
  lastNotify = Date.now();
  sendNewItemNotices(db, mailer, { now: new Date(), tz, webUrl, push }).catch((e) => console.error("Couldn't send new-item emails:", e));
  try {
    const { emails, pushes } = duePlanNotices(db, { webUrl, tz }, new Date());
    for (const email of emails) void sendOrLog(mailer, email);
    for (const p of pushes) void notifyDevices(db, push, p.userId, p.push);
  } catch (e) {
    console.error("Couldn't tell people about changes to plans:", e);
  }
};
setInterval(notify, 5 * 60 * 1000).unref();

const fetch: typeof app.fetch = (req, ...rest) => {
  // A suspended machine runs no timers, so catch up on any request.
  if (Date.now() - lastSweep > 60 * 60 * 1000) sweep();
  if (Date.now() - lastNotify > 5 * 60 * 1000) notify();
  return app.fetch(req, ...rest);
};
serve({ fetch, port }, () => console.log(`Wishy API on http://localhost:${port}`));
