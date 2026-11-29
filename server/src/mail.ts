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
    text: `Open this link to sign in to Wishy:\n\n${link}\n\nOr type this code on the sign-in page: ${code}\n\nThe link and code work once, for the next 15 minutes. If you didn't ask to sign in, you can ignore this email.`,
  };
}

export function inviteEmail(to: string, fromName: string, listTitle: string, link: string): Email {
  return {
    to,
    subject: `${fromName} shared a wishlist with you`,
    text: `${fromName} shared their list "${listTitle}" on Wishy with you.\n\nOpen this link to see it:\n\n${link}\n\nThe link signs you in and works once in the next 7 days. After that, sign in with your email address at the same page.\n\n${fromName} can't see what you mark as bought.`,
  };
}

export function groupInviteEmail(to: string, fromName: string, groupName: string, autoShare: boolean, link: string): Email {
  return {
    to,
    subject: `${fromName} added you to a group on Wishy`,
    text: `${fromName} added you to their group "${groupName}" on Wishy, where families and friends keep Christmas wishlists.\n\n${
      autoShare ? "Everyone in the group can see each other's lists, so you'll see theirs and they'll see any list you make.\n\n" : ""
    }Open this link to sign in:\n\n${link}\n\nThe link works once in the next 7 days. After that, sign in with your email address at the same page. You can leave the group any time from the home screen.\n\nNobody can see what you mark as bought on someone else's list, except the others who are buying for them.`,
  };
}

export function listDeletedEmail(to: string, ownerName: string, listTitle: string, gifts: string[]): Email {
  return {
    to,
    subject: `${ownerName} deleted their list "${listTitle}"`,
    text: `${ownerName} deleted their wishlist "${listTitle}" on Wishy, so it's gone from your shopping too. Here's what you'd marked on it, for your own records:\n\n${gifts.map((g) => `- ${g}`).join("\n")}`,
  };
}

export function itemChangedEmail(to: string, ownerName: string, itemTitle: string, removed: boolean, link: string): Email {
  return removed
    ? {
        to,
        subject: `${ownerName} took "${itemTitle}" off their list`,
        text: `${ownerName} removed "${itemTitle}" from their wishlist. You'd said you were getting it, so you may want to cancel or return it.\n\nYour shopping list: ${link}`,
      }
    : {
        to,
        subject: `${ownerName} changed "${itemTitle}" on their list`,
        text: `${ownerName} edited "${itemTitle}", which you said you're getting. Check the size, color or link before you buy it or wrap it.\n\nSee the list: ${link}`,
      };
}
