import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { sendNewItemNotices } from "../src/watching.ts";
import { WEB, family } from "./helpers.ts";
import { groupInviteEmail, inviteEmail, itemChangedEmail, listDeletedEmail, senderFor, signInEmail } from "../src/mail.ts";

describe("emails", () => {
  it("say the same thing in plain text and HTML, with the link in both", () => {
    const link = "https://frankiesimms.com/wishy/#/signin/abc123/list9";
    const mail = inviteEmail("mum@example.com", "Frankie", "Christmas 2026", link, "https://frankiesimms.com/wishy/");
    expect(mail.text).toContain(link);
    expect(mail.html).toContain(`href="${link}"`);
    for (const words of ["Frankie won't see what you mark as bought", "https://frankiesimms.com/wishy/"]) {
      expect(mail.text).toContain(words);
      expect(mail.html).toContain(words);
    }
    expect(signInEmail("a@example.com", link, "123456").html).toContain("123456");
    expect(listDeletedEmail("a@example.com", "Frankie", "Xmas", ["Socks", "Scarf"], link).html).toContain("<li>Socks</li><li>Scarf</li>");
  });

  it("refer to the list's person as they, she or he", () => {
    const link = "https://frankiesimms.com/wishy/#/list/1";
    expect(itemChangedEmail("a@example.com", "Mom", "Socks", true, link).subject).toBe('Mom took "Socks" off their list');
    expect(itemChangedEmail("a@example.com", "Mom", "Socks", true, link, "she").subject).toBe('Mom took "Socks" off her list');
    expect(itemChangedEmail("a@example.com", "Dad", "Socks", false, link, "he").subject).toBe('Dad changed "Socks" on his list');
    expect(listDeletedEmail("a@example.com", "Mom", "Xmas", [], link, "she").text).toContain("Mom deleted her wishlist");
    const invite = inviteEmail("a@example.com", "Dad", "Xmas", link, "https://x/", undefined, undefined, "he");
    expect(invite.text).toContain("Dad shared his list");
    expect(invite.text).toContain("what he'd like");
  });

  it("never put what people typed into the HTML as HTML", () => {
    const mail = itemChangedEmail("mum@example.com", '<img src=x onerror="alert(1)">', 'Socks & "things"', false, "https://frankiesimms.com/wishy/#/list/1");
    expect(mail.html).not.toContain("<img");
    expect(mail.html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(mail.html).toContain("Socks &amp; &quot;things&quot;");
    // The plain version is plain text, so it's left as typed.
    expect(mail.text).toContain('Socks & "things"');
  });

  it("come from the person inviting, through Wishy, and replies go to them", () => {
    const home = "https://frankiesimms.com/wishy/";
    for (const mail of [
      inviteEmail("mum@example.com", "Frankie", "Xmas", home + "#/signin/a", home, "frankie@example.com"),
      groupInviteEmail("mum@example.com", "Frankie", "Family", false, home + "#/signin/a", home, "frankie@example.com"),
    ]) {
      expect(mail).toMatchObject({ fromName: "Frankie", replyTo: "frankie@example.com" });
      expect(mail.text).toContain("To reach Frankie, reply to this email.");
      // A note from a person, not a newsletter: no slogan under it.
      expect(mail.text).not.toContain("with gifts kept a surprise");
      expect(mail.html).not.toContain("with gifts kept a surprise");
    }
    // Emails Wishy sends on its own behalf keep it.
    expect(signInEmail("a@example.com", home, "123456").text).toContain("with gifts kept a surprise");
    expect(signInEmail("a@example.com", home, "123456").fromName).toBeUndefined();
  });

  it("put the sender's name in the From line safely", () => {
    const from = "Wishy <wishy@frankiesimms.com>";
    expect(senderFor(from)).toBe(from);
    expect(senderFor(from, "Frankie")).toBe('"Frankie (via Wishy)" <wishy@frankiesimms.com>');
    expect(senderFor(from, 'Evil" <x@y.com>,\r\nBcc: z@z.com')).toBe('"Evil x@y.comBcc: z@z.com (via Wishy)" <wishy@frankiesimms.com>');
    expect(senderFor(from, '"<>')).toBe(from);
  });
});

describe("an email that can't be sent", () => {
  it("is logged by its kind, and never by its subject, which can name a gift", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    await t.dad.call("PUT", `/api/lists/${t.listId}/buying`, { watching: true });
    const logged: string[] = [];
    const log = vi.spyOn(console, "error").mockImplementation((...args) => void logged.push(args.map(String).join(" ")));
    try {
      t.mailer.send = async () => {
        throw new Error("no answer");
      };
      await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", priceCents: 3000, priority: "really" });
      await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Wool socks" });
      const later = new Date(t.clock.now.getTime() + 3600_000);
      expect(await sendNewItemNotices(t.db, t.mailer, { now: later, tz: "America/New_York", webUrl: WEB })).toBe(0);
    } finally {
      log.mockRestore();
    }
    expect(logged).toEqual([`Couldn't send a "wish changed" email: Error: no answer`, `Couldn't send a "new wishes" email: Error: no answer`]);
  });

  it("isn't logged any other way", () => {
    // LogMailer, in mail.ts, prints whole emails: it's for a computer with no email service set up.
    for (const file of readdirSync("server/src").filter((f) => f !== "mail.ts")) {
      for (const line of readFileSync(`server/src/${file}`, "utf8").split("\n")) if (/console\.\w+\(/.test(line)) expect(line, file).not.toMatch(/subject/);
    }
  });
});
