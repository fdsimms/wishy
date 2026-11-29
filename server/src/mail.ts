export interface Email {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(email: Email): Promise<void>;
}

/** Sends through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email). */
export class ResendMailer implements Mailer {
  apiKey: string;
  from: string;
  constructor(apiKey: string, from: string) {
    this.apiKey = apiKey;
    this.from = from;
  }
  async send(email: Email) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: this.from, to: [email.to], subject: email.subject, text: email.text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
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

export function signInEmail(to: string, link: string, code: string): Email {
  return {
    to,
    subject: `Your Wishy sign-in code is ${code}`,
    text: `Here's your link to sign in to Wishy:\n\n${link}\n\nOn a different device? Type this code on the sign-in page instead: ${code}\n\nThe link and the code each work once, for the next 15 minutes. If you didn't ask to sign in, just ignore this email.`,
  };
}

export function inviteEmail(to: string, fromName: string, listTitle: string, link: string): Email {
  return {
    to,
    subject: `${fromName} shared a wishlist with you`,
    text: `${fromName} shared their list "${listTitle}" with you on Wishy.\n\nOpen this link to see it. It signs you in, too:\n\n${link}\n\nThe link works once, in the next 7 days. After that, you can sign in with your email address on the same page.\n\n${fromName} won't be able to see what you mark as bought.`,
  };
}

export function groupInviteEmail(to: string, fromName: string, groupName: string, autoShare: boolean, link: string): Email {
  return {
    to,
    subject: `${fromName} added you to a group on Wishy`,
    text: `${fromName} added you to their group "${groupName}" on Wishy, where families and friends keep Christmas wishlists.\n\n${
      autoShare ? "Everyone in the group can see each other's lists, so you'll see theirs and they'll see any list you make.\n\n" : ""
    }Open this link to sign in:\n\n${link}\n\nThe link works once, in the next 7 days. After that, you can sign in with your email address on the same page. You can leave the group any time from the home screen.\n\nWhen you mark something as bought on someone's list, only the other people buying for them can see it, never the person it's for.`,
  };
}

export function listDeletedEmail(to: string, ownerName: string, listTitle: string, gifts: string[]): Email {
  return {
    to,
    subject: `${ownerName} deleted their list "${listTitle}"`,
    text: `${ownerName} deleted their wishlist "${listTitle}" on Wishy, so it's gone from your shopping list too. Here's what you'd marked on it, in case you need it:\n\n${gifts.map((g) => `- ${g}`).join("\n")}`,
  };
}

export function itemChangedEmail(to: string, ownerName: string, itemTitle: string, removed: boolean, link: string): Email {
  return removed
    ? {
        to,
        subject: `${ownerName} took "${itemTitle}" off their list`,
        text: `${ownerName} removed "${itemTitle}" from their wishlist. You'd marked it as a gift you're getting, so you may want to cancel or return it.\n\nYour shopping list: ${link}`,
      }
    : {
        to,
        subject: `${ownerName} changed "${itemTitle}" on their list`,
        text: `${ownerName} edited "${itemTitle}", which you've marked as a gift you're getting. Check the size, color or link before you buy or wrap it.\n\nSee the list: ${link}`,
      };
}
