import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";
import { drawNames } from "../src/draws.ts";

async function withGroup() {
  const t = await family();
  // Frankie invites Sam too, then makes a group of four.
  await t.frankie.call("POST", `/api/lists/${t.listId}/invite`, { email: "sam@example.com", name: "Sam" });
  const sam = t.db.prepare("SELECT id FROM users WHERE email = 'sam@example.com'").get() as { id: string };
  const { json: groups } = await t.frankie.call("POST", "/api/groups", { name: "Family", userIds: [t.mum.id, t.dad.id, sam.id] });
  return { ...t, groupId: groups[0].id as string, samId: sam.id };
}

describe("drawing names", () => {
  it("gives everyone one other person, never themselves, and keeps pairs apart", () => {
    const people = ["a", "b", "c", "d"];
    for (let i = 0; i < 200; i++) {
      const pairs = drawNames(people, new Set(["a/b"]))!;
      expect([...pairs.values()].sort()).toEqual(people);
      for (const [g, r] of pairs) {
        expect(r).not.toBe(g);
        expect([g, r].sort().join("/")).not.toBe("a/b");
      }
    }
    expect(drawNames(["a", "b", "c"], new Set(["a/b", "a/c"]))).toBeNull();
  });

  it("tells each person only whom they drew, by email and in the app", async () => {
    const t = await withGroup();
    const before = t.mailer.sent.length;
    const { status, json } = await t.frankie.call("PUT", `/api/groups/${t.groupId}/draw`, { budget: "About $50", rules: [[t.mum.id, t.dad.id]] });
    expect(status).toBe(200);
    await new Promise((r) => setTimeout(r, 0));
    const sent = t.mailer.sent.slice(before);
    expect(sent.map((m) => m.to).sort()).toEqual(["dad@example.com", "frankie@example.com", "mum@example.com", "sam@example.com"]);
    expect(sent[0].text).toContain("What to spend: About $50");

    const frankie = json[0];
    expect(frankie).toMatchObject({ group: { name: "Family" }, mine: true, drawn: true, budget: "About $50" });
    expect(frankie.rules.map((r: { name: string }[]) => r.map((p) => p.name).sort())).toEqual([["Dad", "Mum"]]);
    const drew = new Map<string, string>();
    for (const p of [t.frankie, t.mum, t.dad]) {
      const [d] = (await p.call("GET", "/api/draws")).json;
      expect(d.drew.id).not.toBe(p.id);
      drew.set(p.id, d.drew.id);
      // Nobody's answer says whom anyone else drew, or the rules unless they run it.
      const raw = JSON.stringify(d);
      if (p !== t.frankie) expect(d.rules).toBeUndefined();
      expect(raw.match(/"drew"/g)!.length).toBe(1);
    }
    expect(drew.get(t.mum.id)).not.toBe(t.dad.id);
    expect(drew.get(t.dad.id)).not.toBe(t.mum.id);
    // Frankie's own list is one Mum can open.
    if (drew.get(t.mum.id) === t.frankie.id) expect((await t.mum.call("GET", "/api/draws")).json[0].drew.listId).toBe(t.listId);
  });

  it("is run only by whoever made the group, and needs three people", async () => {
    const t = await withGroup();
    expect((await t.mum.call("PUT", `/api/groups/${t.groupId}/draw`, {})).status).toBe(404);
    expect((await t.mum.call("GET", "/api/draws")).json).toEqual([]);
    const { json: small } = await t.frankie.call("POST", "/api/groups", { name: "Two", userIds: [t.mum.id] });
    const two = small.find((g: { name: string }) => g.name === "Two").id;
    expect((await t.frankie.call("PUT", `/api/groups/${two}/draw`, {})).status).toBe(400);
  });

  it("refuses pairs that leave no way to draw", async () => {
    const t = await withGroup();
    const rules = [[t.frankie.id, t.mum.id], [t.frankie.id, t.dad.id], [t.frankie.id, t.samId]];
    expect((await t.frankie.call("PUT", `/api/groups/${t.groupId}/draw`, { rules })).status).toBe(400);
  });

  it("can be drawn again or called off", async () => {
    const t = await withGroup();
    await t.frankie.call("PUT", `/api/groups/${t.groupId}/draw`, {});
    const before = t.mailer.sent.length;
    await t.frankie.call("PUT", `/api/groups/${t.groupId}/draw`, {});
    await new Promise((r) => setTimeout(r, 0));
    expect(t.mailer.sent.slice(before)[0].text).toContain("drew names again");
    const { json } = await t.frankie.call("DELETE", `/api/groups/${t.groupId}/draw`);
    expect(json[0].drawn).toBe(false);
    expect((await t.mum.call("GET", "/api/draws")).json).toEqual([]);
  });
});
