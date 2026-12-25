import { randomUUID } from "node:crypto";
import { INVITE_DAYS, SIGN_IN_MINUTES } from "./auth.ts";
import { PRONOUN_WORDS, type Pronouns } from "../../shared/pronouns.ts";

export interface Email {
  to: string;
  /** What sort of email it is ("price drop"), for the server's log. Never anything about who it's for or what's in it. */
  kind: string;
  subject: string;
  /** The plain version, for mail apps that don't show HTML (and for tests). */
  text: string;
  /** The same email laid out like the app: a heading, a big black button, the link written out under it. */
  html?: string;
  /**
   * For an email one person sends another through Wishy (an invite): their name, shown as the sender
   * ("Frankie (via Wishy)"), and their address, so a reply reaches them. Mail that looks like it's
   * from a person is far less likely to be sorted into Gmail's Promotions tab than mail from a brand.
   */
  fromName?: string;
  replyTo?: string;
}

/** "Frankie (via Wishy) <wishy@frankiesimms.com>", from "Wishy <wishy@frankiesimms.com>" and a name. */
export function senderFor(from: string, name?: string): string {
  if (!name) return from;
  const address = /<([^>]+)>/.exec(from)?.[1] ?? from;
  // Nothing that could break out of the header: no quotes, angle brackets, commas or line breaks.
  const clean = name.replace(/["<>,;\\\r\n]/g, "").trim().slice(0, 40);
  return clean ? `"${clean} (via Wishy)" <${address}>` : from;
}

export interface Mailer {
  send(email: Email): Promise<void>;
}

/**
 * Sends an email nobody is waiting on. One that fails is logged by its kind and never its subject: a subject can name a gift, and
 * whoever runs the server reads the log and has a wishlist too. Answers whether it was sent.
 */
export async function sendOrLog(mailer: Mailer, email: Email): Promise<boolean> {
  try {
    await mailer.send(email);
    return true;
  } catch (e) {
    console.error(`Couldn't send a "${email.kind}" email:`, e);
    return false;
  }
}

/** How far apart emails go, so many at once (everyone's gift to open, a reminder to the whole family) stay under the 10 requests a second Resend takes from one account. */
const GAP_MS = 125;
/** Tries for an email Resend didn't answer about, or had a problem with. */
const TRIES = 3;
/** The longest one waits for Resend to take more. Told to wait longer than this, the day's limit is probably used up. */
const LONGEST_WAIT_MS = 60_000;

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Sends through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email). Emails wait in line, and one
 * it doesn't take is tried again: most are noted as sent before they go (`told_at`, `reminders_sent`), so one that's
 * lost is lost for good.
 */
export class ResendMailer implements Mailer {
  apiKey: string;
  from: string;
  line: Promise<void> = Promise.resolve();
  nextAt = 0;
  constructor(apiKey: string, from: string) {
    this.apiKey = apiKey;
    this.from = from;
  }
  /** Resolves when it's this email's turn. */
  turn(): Promise<void> {
    this.line = this.line.then(async () => {
      while (Date.now() < this.nextAt) await sleep(this.nextAt - Date.now());
      this.nextAt = Date.now() + GAP_MS;
    });
    return this.line;
  }
  async send(email: Email) {
    const started = Date.now();
    // The same for every try, so one that went out before its answer was lost isn't sent twice.
    const key = randomUUID();
    let tries = 0;
    for (;;) {
      await this.turn();
      let res: Response;
      try {
        res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": key },
          body: JSON.stringify({
            from: senderFor(this.from, email.fromName),
            to: [email.to],
            subject: email.subject,
            text: email.text,
            html: email.html,
            ...(email.replyTo ? { reply_to: email.replyTo } : {}),
          }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch (e) {
        if (++tries >= TRIES) throw e;
        await sleep(tries * 1000);
        continue;
      }
      if (res.ok) return;
      const problem = new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
      if (res.status === 429) {
        // Too many: everyone in line waits, or they'd be refused too.
        const wait = (Number(res.headers.get("retry-after")) || 1) * 1000;
        if (Date.now() + wait - started > LONGEST_WAIT_MS) throw problem;
        this.nextAt = Math.max(this.nextAt, Date.now() + wait);
      } else {
        if (res.status < 500 || ++tries >= TRIES) throw problem;
        await sleep(tries * 1000);
      }
    }
  }
}

/** For local development and tests: keeps each email and prints it instead of sending it. */
export class LogMailer implements Mailer {
  sent: Email[] = [];
  print: boolean;
  constructor(print = true) {
    this.print = print;
  }
  async send(email: Email) {
    this.sent.push(email);
    if (this.print) console.log(`\n--- email to ${email.to}: ${email.subject}\n${email.text}\n---\n`);
  }
}

// ===== How an email looks =====
//
// Each email is written once, as a few blocks, and becomes both a plain-text and an HTML version, so
// the two never say different things. The HTML matches the app: a plain white page and one black button.
// Text is 17px (the app's body size), and the link is always written out under the button for mail apps
// that block buttons. Inline styles and a table, since that's what every mail app understands.

type Block =
  | { p: string }
  | { note: string }
  | { button: string; href: string }
  | { code: string }
  | { items: string[] };

const C = { bg: "#ffffff", ink: "#17181c", muted: "#5c5f68", soft: "#f0f0ed" };
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const FOOTER = "Wishy: wishlists for family and friends, with gifts kept a surprise.";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** `personal`: a note from one person to another (an invite), so no slogan under it. */
function compose(kind: string, to: string, subject: string, heading: string, blocks: Block[], personal = false): Email {
  const text = [
    heading,
    ...blocks.map((b) =>
      "p" in b ? b.p : "note" in b ? b.note : "button" in b ? `${b.button}:\n${b.href}` : "code" in b ? `    ${b.code}` : b.items.map((i) => `- ${i}`).join("\n"),
    ),
    ...(personal ? [] : [`--\n${FOOTER}`]),
  ].join("\n\n");

  const para = (t: string, color = C.ink, size = 17) => `<p style="margin:0 0 16px;font:400 ${size}px/1.5 ${FONT};color:${color}">${esc(t)}</p>`;
  const html = blocks
    .map((b) => {
      if ("p" in b) return para(b.p);
      if ("note" in b) return para(b.note, C.muted, 15);
      if ("code" in b)
        return `<p style="margin:0 0 16px;padding:12px 16px;background:${C.soft};border-radius:8px;font:600 28px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:6px;color:${C.ink};text-align:center">${esc(b.code)}</p>`;
      if ("items" in b)
        return `<ul style="margin:0 0 16px;padding-left:22px;font:400 17px/1.5 ${FONT};color:${C.ink}">${b.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
      return (
        `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 12px"><tr><td style="border-radius:8px;background:${C.ink}">` +
        `<a href="${esc(b.href)}" style="display:inline-block;padding:14px 28px;font:600 17px/1.2 ${FONT};color:#ffffff;text-decoration:none;border-radius:8px">${esc(b.button)}</a></td></tr></table>` +
        `<p style="margin:0 0 16px;font:400 13px/1.5 ${FONT};color:${C.muted}">If the button doesn't work, copy this into your browser:<br><a href="${esc(b.href)}" style="color:${C.ink};word-break:break-all">${esc(b.href)}</a></p>`
      );
    })
    .join("\n");

  return {
    to,
    kind,
    subject,
    text,
    html: `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px"><tr><td style="padding:8px 8px 0">
<p style="margin:0 0 20px;font:800 22px/1 ${FONT};letter-spacing:-0.03em;color:${C.ink}">Wishy</p>
<h1 style="margin:0 0 12px;font:700 26px/1.2 ${FONT};color:${C.ink}">${esc(heading)}</h1>
${html}
</td></tr></table>
${personal ? "" : `<p style="max-width:504px;margin:16px auto 0;text-align:left;font:400 13px/1.5 ${FONT};color:${C.muted}">${esc(FOOTER)}</p>`}
</td></tr></table>
</body></html>`,
  };
}

// ===== The emails =====

export function signInEmail(to: string, link: string, code: string): Email {
  return compose("sign-in", to, `Your Wishy sign-in code is ${code}`, "Sign in to Wishy", [
    { button: "Sign in", href: link },
    { p: "On a different device? Type this code on the sign-in page instead:" },
    { code },
    { note: `The link and the code each work once, for the next ${SIGN_IN_MINUTES} minutes. If you didn't ask to sign in, you can ignore this email.` },
  ]);
}

/** Tells someone their password was set, or changed when they had one, in case it wasn't them. */
export function passwordEmail(to: string, had: boolean, home: string): Email {
  const done = had ? "changed" : "set";
  return compose("password changed", to, `Your Wishy password was ${done}`, `Your password was ${done}`, [
    { p: `The password for your Wishy account was just ${done}. Everywhere else you were signed in to Wishy is now signed out, and any AI assistant you connected is disconnected.` },
    { p: "If this was you, there's nothing more to do." },
    { p: `If it wasn't you, open Wishy and get a sign-in link by email. Then tap the circle with your wrapping paper at the top of Home, choose "Change password" and pick a new one.` },
    { button: "Open Wishy", href: home },
  ]);
}

// Invites are notes from the person inviting, through Wishy: their name as the sender, replies to
// them, short, and with nothing that reads like an advert.

/** `forName`: whose list it is, when the person sharing it looks after it for them (a child's list). */
export function inviteEmail(to: string, fromName: string, listTitle: string, link: string, home: string, fromEmail?: string, forName?: string, pronouns: Pronouns = "they"): Email {
  const w = PRONOUN_WORDS[pronouns];
  const whose = forName ? `${forName}'s` : `${fromName}'s`;
  return {
    ...compose(
      "invite",
      to,
      `${fromName} shared a wishlist with you`,
      forName ? `${fromName} shared ${forName}'s wishlist with you` : `${fromName} shared ${w.possessive} wishlist with you`,
      [
        {
          p: forName
            ? `${fromName} shared ${forName}'s list "${listTitle}" with you on Wishy, so you can see what ${forName} would like and say what you're getting.`
            : `${fromName} shared ${w.possessive} list "${listTitle}" with you on Wishy, so you can see what ${w.subject}'d like and say what you're getting.`,
        },
        { button: `See ${whose} list`, href: link },
        { p: forName ? `${forName} won't see what you mark as bought. You have a list there too, for what you'd like.` : `${fromName} won't see what you mark as bought. You have a list there too, for what you'd like.` },
        { note: `The link signs you in and works once, in the next ${INVITE_DAYS} days. After that, go to ${home} and sign in with this email address.${fromEmail ? ` To reach ${fromName}, reply to this email.` : ""}` },
      ],
      true,
    ),
    fromName,
    replyTo: fromEmail,
  };
}

/** Offers someone the list a person has been keeping for them. Says nothing about gifts: only that the list is theirs to take. */
export function takeoverEmail(to: string, fromName: string, link: string, home: string, fromEmail?: string): Email {
  return {
    ...compose(
      "list offer",
      to,
      `${fromName} started a wishlist for you on Wishy`,
      `${fromName} started a wishlist for you`,
      [
        { p: `${fromName} started a wishlist for you on Wishy, so your family knows what you'd like. Open it to see it and make it yours.` },
        { button: "Open my list", href: link },
        { p: `You can change anything on it, and you choose who sees it.` },
        { note: `The link signs you in and works once, in the next ${INVITE_DAYS} days. After that, go to ${home} and sign in with this email address.${fromEmail ? ` To reach ${fromName}, reply to this email.` : ""}` },
      ],
      true,
    ),
    fromName,
    replyTo: fromEmail,
  };
}

export function groupInviteEmail(to: string, fromName: string, groupName: string, autoShare: boolean, link: string, home: string, fromEmail?: string, pronouns: Pronouns = "they"): Email {
  return {
    ...compose(
      "group invite",
      to,
      `${fromName} added you to "${groupName}" on Wishy`,
      `${fromName} added you to "${groupName}"`,
      [
        { p: `${fromName} added you to ${PRONOUN_WORDS[pronouns].possessive} group "${groupName}" on Wishy, for sharing wishlists.` },
        ...(autoShare ? [{ p: "Everyone in the group can see each other's lists. You'll see theirs right away. They'll see yours once you tap \"Join and share my lists\" on the home screen." }] : []),
        { button: "Open Wishy", href: link },
        { p: "When you mark something as bought on someone's list, only the other people buying for them can see it, never the person it's for." },
        {
          note: `The link signs you in and works once, in the next ${INVITE_DAYS} days. After that, go to ${home} and sign in with this email address. To leave the group, open "Groups and sharing" on Home.${fromEmail ? ` To reach ${fromName}, reply to this email.` : ""}`,
        },
      ],
      true,
    ),
    fromName,
    replyTo: fromEmail,
  };
}

export function listDeletedEmail(to: string, ownerName: string, listTitle: string, gifts: string[], shopping: string, pronouns: Pronouns = "they"): Email {
  const their = PRONOUN_WORDS[pronouns].possessive;
  return compose("list deleted", to, `${ownerName} deleted ${their} list "${listTitle}"`, `${ownerName} deleted ${their} list`, [
    { p: `${ownerName} deleted ${their} wishlist "${listTitle}" on Wishy, so it's gone from "Shopping" too. Here's what you'd marked on it, in case you need it:` },
    { items: gifts },
    { button: "Open your shopping", href: shopping },
  ]);
}

/** `kept`: the person's list was looked after by others, and one of them took it off Wishy. */
export function accountDeletedEmail(to: string, ownerName: string, lists: { list: string; gifts: string[] }[], shopping: string, kept = false, pronouns: Pronouns = "they"): Email {
  const their = PRONOUN_WORDS[pronouns].possessive;
  const several = lists.length > 1;
  const gone = `${several ? "s are" : " is"} gone, and the gifts you'd marked on ${several ? "them" : "it"} are gone from "Shopping". Here's what they were, in case you need them:`;
  return compose("account deleted", to, kept ? `${ownerName}'s wishlist was taken off Wishy` : `${ownerName} deleted ${their} Wishy account`, kept ? `${ownerName}'s list is gone` : `${ownerName} deleted ${their} account`, [
    { p: kept ? `${ownerName}'s wishlist was taken off Wishy by the person who looked after it, so the list${gone}` : `${ownerName} deleted ${their} Wishy account, so ${their} wishlist${gone}` },
    { items: lists.flatMap((l) => l.gifts.map((g) => (several ? `${g} (on "${l.list}")` : g))) },
    { button: "Open your shopping", href: shopping },
  ]);
}

/** `kind`: their first name, a new one because everyone's was drawn again, or a new one because someone came or went. */
/** "Secret Santa" at Christmas, and "name draw" the rest of the year. */
export const drawName = (occasion: string) => (occasion === "Christmas" ? "Secret Santa" : `${occasion} name draw`);

export function drawEmail(to: string, ownerName: string, groupName: string, occasion: string, receiver: string, budget: string, link: string, kind: "first" | "again" | "changed", fromEmail?: string): Email {
  return {
    ...compose(
      "name drawn",
      to,
      kind === "changed" ? `Your ${drawName(occasion)} name for "${groupName}" changed` : `${drawName(occasion)}: ${ownerName} drew names for "${groupName}"`,
      `You're getting a gift for ${receiver}`,
      [
        {
          p:
            kind === "changed"
              ? `${ownerName} changed who's in the ${drawName(occasion)} for "${groupName}" on Wishy, so you have a new name. You're getting a gift for ${receiver}. This replaces the name you had before.`
              : `${ownerName} ${kind === "again" ? "drew names again" : "drew names"} for "${groupName}" on Wishy. You're getting a gift for ${receiver}.${kind === "again" ? " This replaces the name you had before." : ""}`,
        },
        ...(budget ? [{ p: `What to spend: ${budget}` }] : []),
        { button: `See ${receiver}'s list`, href: link },
        { note: `Nobody else can see whose name you drew, not even ${ownerName}. You can find it again on Home in Wishy.` },
      ],
      true,
    ),
    fromName: ownerName,
    replyTo: fromEmail,
  };
}

/** To someone who had drawn a name and isn't taking part anymore, so they don't buy a gift nobody expects. */
export function drawDroppedEmail(to: string, ownerName: string, groupName: string, occasion: string, receiver: string, fromEmail?: string): Email {
  return {
    ...compose(
      "name drawing changed",
      to,
      `You're not in the ${drawName(occasion)} for "${groupName}" anymore`,
      `You don't need to get a gift for ${receiver}`,
      [{ p: `You're not taking part in ${ownerName}'s ${drawName(occasion)} for "${groupName}" on Wishy anymore. You had drawn ${receiver}. Someone else has that name now, or ${receiver} isn't taking part either.` }],
      true,
    ),
    fromName: ownerName,
    replyTo: fromEmail,
  };
}

/** To whoever runs a drawing, when someone in it left the group or Wishy and that left people without a name. */
export function drawBrokenEmail(to: string, leaver: string, groupName: string, occasion: string, link: string): Email {
  return compose("name drawing needs fixing", to, `Your ${drawName(occasion)} for "${groupName}" needs fixing`, `${leaver} isn't in "${groupName}" anymore`, [
    { p: `You drew names for "${groupName}", and ${leaver} has left since then. Someone in the group now has nobody to buy for, and someone has nobody buying for them.` },
    { p: `Open Wishy and tap "Fix the names" at the top of your home screen. As few people as possible get a new name, and only they are emailed.` },
    { button: "Open Wishy", href: link },
  ]);
}

// ===== Reminders (before an occasion, and each can be turned off) =====

const stopNote = (stop: string) => ({ note: `You get a few of these reminders before birthdays, Christmas, plans and other occasions. To stop them, open this link: ${stop}` });

export function emptyListEmail(to: string, listTitle: string, sharedWith: string, link: string, stop: string): Email {
  return compose("empty list reminder", to, "Your wishlist is empty", "Your list is empty", [
    { p: `You've shared your list "${listTitle}" with ${sharedWith}, but there's nothing on it yet. Add a few things you'd like, so they know what to get you.` },
    { button: "Add to my list", href: link },
    stopNote(stop),
  ]);
}

export function weeklyNewEmail(to: string, lists: { owner: string; items: string[] }[], link: string, stop: string): Email {
  const one = lists.length === 1;
  return compose("weekly new wishes", to, one ? `New on ${lists[0].owner}'s list` : `New wishes on ${lists.length} lists`, one ? `New on ${lists[0].owner}'s list` : "New on lists shared with you", [
    ...lists.flatMap((l) => [{ p: `${l.owner} added:` }, { items: l.items }]),
    { button: "Open Wishy", href: link },
    stopNote(stop),
  ]);
}

export function notBoughtEmail(to: string, gifts: { title: string; for: string; forName: string; date: string; made?: boolean }[], link: string, stop: string): Email {
  const n = gifts.length;
  // A gift the giver is making is started, not bought.
  const made = gifts.filter((g) => g.made).length;
  const done = made === 0 ? "bought" : made === n ? "started" : "bought or started";
  const it = n === 1 ? "it" : "them";
  const day = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  return compose("not bought yet reminder", to, `${n} ${n === 1 ? "gift" : "gifts"} you haven't ${done} yet`, "Coming up soon", [
    { p: `You said you're getting ${n === 1 ? "this gift" : "these gifts"}, but ${n === 1 ? "it isn't" : "they aren't"} marked as ${done} yet:` },
    // A day the giver picked has no name, and is the day the person finds out rather than the occasion.
    { items: gifts.map((g) => `${g.title}, for ${g.for}${g.forName ? ` (${g.forName}, ${day(g.date)})` : ""}`) },
    { p: `If you've ${done} ${it} already, mark ${it} as ${done} in "Shopping" so you can keep track.` },
    { button: "Open your shopping", href: link },
    stopNote(stop),
  ]);
}

/** Something to open in Wishy has come (openings.ts). It says who it's from and nothing else: never what it is, and never a code. */
export function openingEmail(to: string, from: string[], link: string): Email {
  const who = sentBy(from);
  return compose("something to open", to, `${who} sent you something to open`, `${who} sent you something to open`, [{ p: "It's wrapped and waiting for you on Wishy." }, { button: "Open it on Wishy", href: link }]);
}

/** Its giver asked Wishy to remind them. As careful as the first one. */
export function openingReminderEmail(to: string, from: string, link: string): Email {
  return compose("something to open reminder", to, `You still have something to open from ${from}`, `You still have something to open from ${from}`, [
    { p: `${from} asked us to remind you. It's wrapped and waiting for you on Wishy.` },
    { button: "Open it on Wishy", href: link },
  ]);
}

/** Someone put a gift card or voucher with yours. Says what it is, never its code or its link. */
export function cardAddedEmail(to: string, by: string, title: string, link: string): Email {
  return compose("gift card added", to, `${by} added "${title}" to your gift cards and vouchers`, `${by} added something for you to use`, [
    { p: `"${title}" is with your gift cards and vouchers on Wishy. Open it there to see how to use it, and to keep track of what's left.` },
    { button: "See it on Wishy", href: link },
  ]);
}

/** "Frankie", "Frankie and Dad", or "Someone" when whoever sent it has deleted their account. */
export const sentBy = (names: string[]) => (names.length === 0 ? "Someone" : names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** A price as an email or notification says it: $30, or $29.99. */
export const price = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;

/** A wish someone said they're getting costs less at its store today than they last knew (prices.ts). */
export function priceDropEmail(to: string, gift: { title: string; for: string; store: string; url: string }, now: number, was: number, link: string, stop: string): Email {
  return compose("price drop", to, `"${gift.title}" is ${price(now)} today`, "A gift you're getting costs less", [
    { p: `"${gift.title}", for ${gift.for}, is ${price(now)} at ${gift.store} today. It was ${price(was)}.` },
    { p: "Prices change often, so check the store's page before you buy." },
    { button: `Open ${gift.store}`, href: gift.url },
    { p: `Or open ${gift.for}'s list on Wishy: ${link}` },
    { note: `To stop these and Wishy's other reminders, open this link: ${stop}` },
  ]);
}

export function itemChangedEmail(to: string, ownerName: string, itemTitle: string, removed: boolean, link: string, pronouns: Pronouns = "they"): Email {
  const their = PRONOUN_WORDS[pronouns].possessive;
  return removed
    ? compose("wish changed", to, `${ownerName} took "${itemTitle}" off ${their} list`, `${ownerName} took something off ${their} list`, [
        { p: `${ownerName} removed "${itemTitle}" from ${their} wishlist. You'd marked it as a gift you're getting, so you may want to cancel or return it.` },
        { button: "Open your shopping", href: link },
      ])
    : compose("wish changed", to, `${ownerName} changed "${itemTitle}" on ${their} list`, `${ownerName} changed something on ${their} list`, [
        { p: `${ownerName} edited "${itemTitle}", which you've marked as a gift you're getting. Check the size, color or link before you buy or wrap it.` },
        { button: `Open ${ownerName}'s list`, href: link },
      ]);
}

/** Tells someone watching a list what went on it. Never mentions who is getting what: only what the owner added. */
export function newItemsEmail(to: string, ownerName: string, listTitle: string, titles: string[], link: string, pronouns: Pronouns = "they"): Email {
  const their = PRONOUN_WORDS[pronouns].possessive;
  const shown = titles.slice(0, 10);
  const more = titles.length - shown.length;
  const one = titles.length === 1;
  return compose(
    "new wishes",
    to,
    one ? `${ownerName} added "${titles[0]}" to ${their} list` : `${ownerName} added ${titles.length} wishes to ${their} list`,
    `${ownerName} added to ${their} list`,
    [
      { p: `${ownerName} added ${one ? "a wish" : `${titles.length} wishes`} to ${their} list "${listTitle}" on Wishy:` },
      { items: more > 0 ? [...shown, `and ${more} more`] : shown },
      { button: `Open ${ownerName}'s list`, href: link },
      { note: "You're getting this because you asked to hear about new wishes on this list. Open the list to stop these emails, or to say you're done buying." },
    ],
  );
}

// ===== Plans =====
//
// People on a plan may not know each other, so none of these has anyone's email address in it, not even to reply to.

/** What a plan is, when and where, as a line of its own: "Sunday, January 3 at 3 PM", "12 Elm Street". */
const whenAndWhere = (plan: { when: string; place: string }) => (plan.when || plan.place ? [{ items: [plan.when && `When: ${plan.when}`, plan.place && `Where: ${plan.place}`].filter(Boolean) }] : []);

export function planInviteEmail(to: string, fromName: string, plan: { title: string; when: string; place: string }, link: string, home: string): Email {
  return {
    ...compose(
      "plan invite",
      to,
      `${fromName} invited you to ${plan.title}`,
      `You're invited to ${plan.title}`,
      [
        { p: `${fromName} is asking if you can come.` },
        ...whenAndWhere(plan),
        { button: "Say if you're coming", href: link },
        { p: "You can also see who's coming and pick what you're bringing." },
        { note: `The link signs you in and works once, in the next ${INVITE_DAYS} days. After that, go to ${home} and sign in with this email address.` },
      ],
      true,
    ),
    fromName,
  };
}

/** The organizer asked them to bring something. */
export function planAskEmail(to: string, fromName: string, plan: { title: string; when: string; place: string }, things: string[], link: string): Email {
  return {
    ...compose(
      "plan ask",
      to,
      things.length === 1 ? `Can you bring this to ${plan.title}: ${things[0]}?` : `Can you bring ${things.length} things to ${plan.title}?`,
      `${fromName} asked you to bring something`,
      [{ p: `For ${plan.title}, ${fromName} is asking if you can bring:` }, { items: things }, ...whenAndWhere(plan), { button: "Answer", href: link }, { p: "If you can't, say so there, and it goes back on the list for someone else." }],
      true,
    ),
    fromName,
  };
}

/** For whoever is organizing: who can't come or isn't bringing something after all. */
export function planChangesEmail(to: string, title: string, changes: string[], link: string, stop: string): Email {
  return compose("plan changes", to, `Changes to ${title}`, `Changes to ${title}`, [
    { items: changes },
    { p: "Anything they were bringing is back on the list, so someone else can pick it." },
    { button: "Open the plan", href: link },
    { note: `You get this because you're organizing the plan. To stop emails like this and other reminders, open this link: ${stop}` },
  ]);
}

/** A few days before a plan: when and where, what they said they'd bring, and what's still needed. */
export function planReminderEmail(
  to: string,
  plan: { title: string; when: string; place: string; day: string },
  mine: { invitedBy?: string; asked: { by: string; things: string[] }; bringing: string[]; toPack: string[]; needed: string[] },
  link: string,
  stop: string,
): Email {
  const some = (list: string[]) => (list.length > 8 ? [...list.slice(0, 7), `and ${list.length - 7} more`] : list);
  const part = (title: string, list: string[]) => (list.length ? [{ p: title }, { items: some(list) }] : []);
  return compose("plan reminder", to, `${plan.title} is ${plan.day}`, `${plan.title} is ${plan.day}`, [
    ...whenAndWhere(plan),
    ...(mine.invitedBy ? [{ p: `${mine.invitedBy} invited you, and you haven't said if you're coming.` }] : []),
    ...part(`${mine.asked.by} asked if you can bring:`, mine.asked.things),
    ...part("You said you're bringing:", mine.bringing),
    ...part("You haven't checked these off your own packing yet:", mine.toPack),
    ...part("Still needed, if you can bring something:", mine.needed),
    { button: "Open the plan", href: link },
    stopNote(stop),
  ]);
}
