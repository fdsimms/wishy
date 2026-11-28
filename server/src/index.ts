import { serve } from "@hono/node-server";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { openDb } from "./db.ts";
import { createApp } from "./app.ts";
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
const app = createApp(openDb(dbPath), mailer, {
  webUrl,
  adminEmails: new Set((env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)),
  tz: env.APP_TZ ?? "America/New_York",
  secureCookies: webUrl.startsWith("https:"),
});

const port = Number(env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => console.log(`Wishy API on http://localhost:${port}`));
