import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";
import { drawNames, mendNames } from "../src/draws.ts";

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

  describe("after people come or go", () => {
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const pairsOf = (t: Awaited<ReturnType<typeof withGroup>>) =>
      new Map((t.db.prepare("SELECT giver_id, receiver_id FROM draw_pairs").all() as { giver_id: string; receiver_id: string }[]).map((r) => [r.giver_id, r.receiver_id]));

    /** Frankie drew Mum, Mum drew Dad, Dad drew Sam and Sam drew Frankie, whatever came out of the hat. */
    const setRing = (t: Awaited<ReturnType<typeof withGroup>>) => {
      const ring = [t.frankie.id, t.mum.id, t.dad.id, t.samId];
      ring.forEach((g, i) => t.db.prepare("UPDATE draw_pairs SET receiver_id = ? WHERE giver_id = ?").run(ring[(i + 1) % 4], g));
    };

    it("gives everyone one person again, changing as few names as it can", () => {
      const ring = new Map([["a", "b"], ["b", "c"], ["c", "d"], ["d", "e"], ["e", "a"]]);
      const changes = (after: Map<string, string>) => [...after].filter(([g, r]) => ring.get(g) !== r).length;
      for (let i = 0; i < 100; i++) {
        // c left: only b, who had drawn c, gets a new name.
        const left = mendNames(["a", "b", "d", "e"], new Set(), ring)!;
        expect(left.get("b")).toBe("d");
        expect(changes(left)).toBe(1);
        // f joined: f and the one person who now has f.
        const joined = mendNames(["a", "b", "c", "d", "e", "f"], new Set(), ring)!;
        expect([...joined.values()].sort()).toEqual(["a", "b", "c", "d", "e", "f"]);
        expect(joined.get("f")).not.toBe("f");
        expect(changes(joined)).toBe(2);
        // c left, and b can't have d: someone else has to swap too.
        const kept = mendNames(["a", "b", "d", "e"], new Set(["b/d"]), ring)!;
        expect([...kept.values()].sort()).toEqual(["a", "b", "d", "e"]);
        expect(kept.get("b")).not.toBe("d");
        expect(changes(kept)).toBe(2);
      }
      expect(mendNames(["a", "b", "d", "e"], new Set(), ring, new Map([["b", "d"]]))!.get("b")).toBe("d");
      expect(mendNames(["a", "b", "c"], new Set(["a/b", "a/c"]), ring)).toBeNull();
    });

    it("tells whoever runs it when someone leaves, and mends it by emailing only who changed", async () => {
      const t = await withGroup();
      await t.frankie.call("PUT", `/api/groups/${t.groupId}/draw`, { budget: "About $50" });
      await tick();
      setRing(t);
      let before = t.mailer.sent.length;
      await t.dad.call("POST", `/api/groups/${t.groupId}/leave`);
      await tick();
      const told = t.mailer.sent.slice(before);
      expect(told.map((m) => m.to)).toEqual(["frankie@example.com"]);
      expect(told[0].subject).toContain("needs fixing");
      // Whoever runs it learns how many, not who had whom.
      expect(told[0].text).not.toContain("Mum");
      const [f] = (await t.frankie.call("GET", "/api/draws")).json;
      expect(f).toMatchObject({ missing: 1, drew: { id: t.mum.id } });
      expect(f.noName).toBeUndefined();
      const [m] = (await t.mum.call("GET", "/api/draws")).json;
      expect(m).toMatchObject({ noName: true, runBy: { name: "Frankie" } });
      expect(m.drew).toBeUndefined();
      expect(m.missing).toBeUndefined();
      expect(m.out).toBeUndefined();

      before = t.mailer.sent.length;
      const { json, status } = await t.frankie.call("POST", `/api/groups/${t.groupId}/draw`, { budget: "About $50", rules: [] });
      expect(status).toBe(200);
      expect(json[0].missing).toBe(0);
      expect(JSON.stringify(json[0]).match(/"drew"/g)!.length).toBe(1);
      await tick();
      const sent = t.mailer.sent.slice(before);
      expect(sent.map((x) => x.to).sort()).toEqual(["dad@example.com", "mum@example.com"]);
      expect(sent.find((x) => x.to === "mum@example.com")!.text).toContain("You're getting a gift for Sam");
      expect(sent.find((x) => x.to === "dad@example.com")!.subject).toContain("not in the Secret Santa");
      expect((await t.mum.call("GET", "/api/draws")).json[0].drew.id).toBe(t.samId);
    });

    it("says so when someone deletes their account", async () => {
      const t = await withGroup();
      await t.frankie.call("PUT", `/api/groups/${t.groupId}/draw`, {});
      setRing(t);
      await tick();
      const before = t.mailer.sent.length;
      await t.dad.call("DELETE", "/api/me", { confirm: true });
      await tick();
      expect(t.mailer.sent.slice(before).some((m) => m.to === "frankie@example.com" && m.subject.includes("needs fixing"))).toBe(true);
      expect((await t.mum.call("GET", "/api/draws")).json[0].noName).toBe(true);
    });

    it("gives someone who joined a name", async () => {
      const t = await withGroup();
      await t.frankie.call("PUT", `/api/groups/${t.groupId}/draw`, {});
      await t.frankie.call("POST", `/api/groups/${t.groupId}/invite`, { email: "nana@example.com", name: "Nana" });
      expect((await t.frankie.call("GET", "/api/draws")).json[0].missing).toBe(1);
      await tick();
      const before = t.mailer.sent.length;
      await t.frankie.call("POST", `/api/groups/${t.groupId}/draw`, {});
      await tick();
      expect(t.mailer.sent.length - before).toBe(2);
      expect(t.mailer.sent.slice(before).find((m) => m.to === "nana@example.com")!.text).not.toContain("replaces");
      expect(pairsOf(t).size).toBe(5);
    });

    it("leaves out whoever isn't taking part, and keeps them out", async () => {
      const t = await withGroup();
      const { json } = await t.frankie.call("PUT", `/api/groups/${t.groupId}/draw`, { out: [t.frankie.id] });
      expect(json[0]).toMatchObject({ drawn: true, missing: 0, out: [t.frankie.id] });
      expect(json[0].drew).toBeUndefined();
      expect(json[0].noName).toBeUndefined();
      const pairs = pairsOf(t);
      expect([...pairs.keys()].sort()).toEqual([t.mum.id, t.dad.id, t.samId].sort());
      expect([...pairs.values()]).not.toContain(t.frankie.id);
      // Not sent, they stay out.
      await t.frankie.call("PUT", `/api/groups/${t.groupId}/draw`, {});
      expect(pairsOf(t).has(t.frankie.id)).toBe(false);
      expect((await t.frankie.call("PUT", `/api/groups/${t.groupId}/draw`, { out: [t.frankie.id, t.mum.id] })).status).toBe(400);
    });

    it("can be drawn after someone in a pair has left, and mends only what was drawn", async () => {
      const t = await withGroup();
      expect((await t.frankie.call("POST", `/api/groups/${t.groupId}/draw`, {})).status).toBe(400);
      await t.frankie.call("PUT", `/api/groups/${t.groupId}/draw`, { rules: [[t.mum.id, t.dad.id]] });
      expect((await t.mum.call("POST", `/api/groups/${t.groupId}/draw`, {})).status).toBe(404);
      await t.dad.call("POST", `/api/groups/${t.groupId}/leave`);
      expect((await t.frankie.call("GET", "/api/draws")).json[0].rules).toEqual([]);
    });
  });
});
