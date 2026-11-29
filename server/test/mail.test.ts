import { describe, expect, it } from "vitest";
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
