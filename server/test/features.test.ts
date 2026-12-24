import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

const titles = (view: { items: { title: string }[] }) => view.items.map((i) => i.title);

describe("adding several items at once", () => {
  it("adds them in the order given, above what's already there", async () => {
    const t = await family();
    const res = await t.frankie.call("POST", `/api/lists/${t.listId}/items/bulk`, {
      items: [{ title: "Socks", priceCents: 3000 }, { title: "Gloves" }, { title: "Hat", links: [{ url: "https://example.com/hat" }] }],
    });
    expect(res.status).toBe(200);
    expect(res.json.added).toBe(3);
    expect(titles(res.json.view)).toEqual(["Socks", "Gloves", "Hat", "AeroPress Go"]);
    expect(res.json.view.items[0].priceCents).toBe(3000);
  });

  it("adds none when one is bad, and says which", async () => {
    const t = await family();
    const res = await t.frankie.call("POST", `/api/lists/${t.listId}/items/bulk`, { items: [{ title: "Socks" }, { title: "" }] });
    expect(res.status).toBe(400);
    expect(res.json.error).toMatch(/^Item 2:/);
    expect(titles((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json)).toEqual(["AeroPress Go"]);
    expect((await t.frankie.call("POST", `/api/lists/${t.listId}/items/bulk`, { items: [] })).status).toBe(400);
    const many = Array.from({ length: 51 }, (_, i) => ({ title: `Thing ${i}` }));
    expect((await t.frankie.call("POST", `/api/lists/${t.listId}/items/bulk`, { items: many })).status).toBe(400);
  });

  it("is only for the list's owner", async () => {
    const t = await family();
    expect((await t.mum.call("POST", `/api/lists/${t.listId}/items/bulk`, { items: [{ title: "Sneaky" }] })).status).toBe(403);
    expect((await t.stranger.call("POST", `/api/lists/${t.listId}/items/bulk`, { items: [{ title: "Sneaky" }] })).status).toBe(404);
  });
});

describe("groups that share lists automatically", () => {
  const make = async (t: Awaited<ReturnType<typeof family>>) => {
    const id = (await t.frankie.call("POST", "/api/groups", { name: "Family", userIds: [t.mum.id, t.dad.id], autoShare: true })).json[0].id as string;
    // Each of them says yes: nobody's lists go to a group they were only put in.
    for (const who of [t.mum, t.dad]) expect((await who.call("POST", `/api/groups/${id}/join`)).status).toBe(200);
    return id;
  };

  it("doesn't share the lists of someone who was put in a group until they say yes", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    expect((await t.stranger.call("GET", `/api/lists/${t.listId}`)).status).toBe(404);
    const id = (await t.stranger.call("POST", "/api/groups", { name: "x", userIds: [], autoShare: true })).json[0].id as string;
    expect((await t.stranger.call("POST", `/api/groups/${id}/invite`, { email: "frankie@example.com" })).status).toBe(200);
    expect((await t.stranger.call("GET", `/api/lists/${t.listId}`)).status).toBe(404);
    // Frankie is asked, and sees the stranger's lists meanwhile.
    const { json: theirs } = await t.stranger.call("POST", "/api/lists", { title: "Wishes" });
    expect((await t.frankie.call("GET", "/api/groups")).json.find((g: { id: string }) => g.id === id)).toMatchObject({ asked: true });
    expect((await t.frankie.call("GET", `/api/lists/${theirs.id}`)).status).toBe(200);
    // Saving the group again doesn't count as their yes.
    await t.stranger.call("PUT", `/api/groups/${id}`, { name: "x", userIds: [t.frankie.id], autoShare: true });
    expect((await t.stranger.call("GET", `/api/lists/${t.listId}`)).status).toBe(404);
    expect((await t.frankie.call("POST", `/api/groups/${id}/join`)).status).toBe(200);
    expect((await t.stranger.call("GET", `/api/lists/${t.listId}`)).status).toBe(200);
    expect((await t.frankie.call("GET", "/api/groups")).json.find((g: { id: string }) => g.id === id)).not.toHaveProperty("asked");
  });

  it("shares each member's existing and new lists with the others", async () => {
    const t = await family();
    const { json: mumList } = await t.mum.call("POST", "/api/lists", { title: "Mum's wishes" });
    expect((await t.dad.call("GET", `/api/lists/${mumList.id}`)).status).toBe(404);
    await make(t);
    // Dad and Frankie can now see Mum's list, and Mum sees Dad's new list at once.
    expect((await t.dad.call("GET", `/api/lists/${mumList.id}`)).status).toBe(200);
    expect((await t.frankie.call("GET", `/api/lists/${mumList.id}`)).status).toBe(200);
    const { json: dadList } = await t.dad.call("POST", "/api/lists", { title: "Dad's wishes" });
    expect((await t.mum.call("GET", `/api/lists/${dadList.id}`)).status).toBe(200);
    expect((await t.stranger.call("GET", `/api/lists/${dadList.id}`)).status).toBe(404);
    const home = (await t.dad.call("GET", "/api/home")).json;
    expect(home.shared.map((l: { owner: { name: string } }) => l.owner.name).sort()).toEqual(["Frankie", "Mum"]);
  });

  it("never lets the owner see gifts on a list shared this way", async () => {
    const t = await family();
    await make(t);
    const { json: mumList } = await t.mum.call("POST", "/api/lists", { title: "Mum's wishes", revealOn: "2026-12-26" });
    const { json: added } = await t.mum.call("POST", `/api/lists/${mumList.id}/items`, { title: "Slippers" });
    expect((await t.dad.call("POST", `/api/items/${added.items[0].id}/claim`)).status).toBe(200);
    const owner = (await t.mum.call("GET", `/api/lists/${mumList.id}`)).json;
    expect(owner.seesGifts).toBe(false);
    // Dad is listed as someone it's shared with (that's not gift information), but not as getting anything.
    expect(owner.items[0].claims).toBeUndefined();
    expect(owner.offList).toBeUndefined();
    expect(JSON.stringify(owner)).not.toMatch(/claims|givers|bought|getting/);
  });

  it("keeps a list shared by hand when someone leaves, and removes the rest", async () => {
    const t = await family();
    const id = await make(t);
    // Frankie shared with Dad by hand before (the family helper did), so that survives.
    expect((await t.mum.call("POST", `/api/groups/${id}/leave`)).json).toEqual([]);
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).status).toBe(200);
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).status).toBe(200); // Frankie's invite stands
    const { json: dadList } = await t.dad.call("POST", "/api/lists", { title: "Dad's wishes" });
    expect((await t.mum.call("GET", `/api/lists/${dadList.id}`)).status).toBe(404);
    expect((await t.frankie.call("GET", `/api/lists/${dadList.id}`)).status).toBe(200);
    expect((await t.mum.call("POST", `/api/groups/${id}/leave`)).status).toBe(404);
  });

  it("stops sharing when the group is deleted or turned off, but not what was shared by hand", async () => {
    const t = await family();
    const id = await make(t);
    const { json: mumList } = await t.mum.call("POST", "/api/lists", { title: "Mum's wishes" });
    expect((await t.dad.call("GET", `/api/lists/${mumList.id}`)).status).toBe(200);
    await t.frankie.call("PUT", `/api/groups/${id}`, { name: "Family", userIds: [t.mum.id, t.dad.id], autoShare: false });
    expect((await t.dad.call("GET", `/api/lists/${mumList.id}`)).status).toBe(404);
    await t.frankie.call("PUT", `/api/groups/${id}`, { name: "Family", userIds: [t.mum.id, t.dad.id], autoShare: true });
    expect((await t.dad.call("GET", `/api/lists/${mumList.id}`)).status).toBe(200);
    await t.frankie.call("DELETE", `/api/groups/${id}`);
    expect((await t.dad.call("GET", `/api/lists/${mumList.id}`)).status).toBe(404);
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).status).toBe(200);
  });

  it("keeps group members on a list when the owner unchecks everyone, and says why", async () => {
    const t = await family();
    await make(t);
    const { json: mumList } = await t.mum.call("POST", "/api/lists", { title: "Mum's wishes" });
    const owner = (await t.mum.call("PUT", `/api/lists/${mumList.id}/viewers`, { userIds: [] })).json;
    expect(owner.people.map((p: { name: string; viaGroup?: string }) => [p.name, p.viaGroup])).toEqual([["Dad", "Family"], ["Frankie", "Family"]]);
    // Frankie shared with Mum and Dad by hand. Unchecking Dad hands him over to the group, which still covers him; Mum stays as she was.
    const mine = (await t.frankie.call("PUT", `/api/lists/${t.listId}/viewers`, { userIds: [t.mum.id] })).json;
    expect(mine.people.map((p: { name: string; viaGroup?: string }) => [p.name, p.viaGroup])).toEqual([["Dad", "Family"], ["Mum", undefined]]);
  });

  it("only the group's owner can change it", async () => {
    const t = await family();
    const id = await make(t);
    expect((await t.mum.call("PUT", `/api/groups/${id}`, { name: "Mine now", userIds: [t.dad.id] })).status).toBe(404);
    expect((await t.mum.call("DELETE", `/api/groups/${id}`)).status).toBe(404);
    const mine = (await t.mum.call("GET", "/api/groups")).json;
    expect(mine[0]).toMatchObject({ name: "Family", mine: false, autoShare: true, owner: { name: "Frankie" } });
  });
});

describe("inviting someone into a group by email", () => {
  it("adds a brand new person, emails them, and shares lists if the group does", async () => {
    const t = await family();
    const { json: made } = await t.frankie.call("POST", "/api/groups", { name: "Friends", userIds: [], autoShare: true });
    const id = made[0].id as string;
    expect(made[0].members).toEqual([]);
    const res = await t.frankie.call("POST", `/api/groups/${id}/invite`, { email: "Nana@Example.com", name: "Nana" });
    expect(res.status).toBe(200);
    expect(res.json[0].members.map((m: { name: string }) => m.name)).toEqual(["Nana"]);
    const mail = t.mailer.sent.at(-1)!;
    expect(mail.to).toBe("nana@example.com");
    expect(mail.text).toContain('"Friends"');
    expect(mail.text).toMatch(/signin\/[\w-]+/);
    // Frankie's list is shared with her through the group, and she can now sign in with the emailed link.
    const nana = (await t.app.request("/api/auth/verify", { method: "POST", headers: { Origin: "https://frankiesimms.com", "Content-Type": "application/json" }, body: JSON.stringify({ token: mail.text.match(/signin\/([\w-]+)/)![1] }) }));
    expect(nana.status).toBe(200);
    const cookie = nana.headers.get("set-cookie")!.split(";")[0];
    const list = await t.app.request(`/api/lists/${t.listId}`, { headers: { Cookie: cookie } });
    expect(list.status).toBe(200);
  });

  it("is only for the group's owner, and not for yourself", async () => {
    const t = await family();
    const id = (await t.frankie.call("POST", "/api/groups", { name: "Family", userIds: [t.mum.id] })).json[0].id as string;
    expect((await t.mum.call("POST", `/api/groups/${id}/invite`, { email: "nana@example.com" })).status).toBe(404);
    expect((await t.frankie.call("POST", `/api/groups/${id}/invite`, { email: "frankie@example.com" })).status).toBe(400);
    expect((await t.frankie.call("POST", `/api/groups/${id}/invite`, { email: "nope" })).status).toBe(400);
  });

  it("puts someone who already has an account in the group without a second account", async () => {
    const t = await family();
    const id = (await t.frankie.call("POST", "/api/groups", { name: "Family", userIds: [] })).json[0].id as string;
    const res = await t.frankie.call("POST", `/api/groups/${id}/invite`, { email: "stranger@example.com" });
    expect(res.json[0].members).toEqual([{ id: t.stranger.id, name: "Stranger", paper: "dots" }]);
  });
});

describe("item pictures", () => {
  it("keeps an https picture through adding and editing, and drops anything else", async () => {
    const t = await family();
    const added = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Mug", image: "https://cdn.example.com/mug.jpg" });
    expect(added.json.items[0].image).toBe("https://cdn.example.com/mug.jpg");
    // A gifter sees the same picture.
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).json.items[0].image).toBe("https://cdn.example.com/mug.jpg");
    const id = added.json.items[0].id as string;
    for (const bad of ["http://cdn.example.com/mug.jpg", "javascript:alert(1)", "not a link", 5]) {
      const res = await t.frankie.call("PATCH", `/api/items/${id}`, { title: "Mug", image: bad });
      expect(res.json.items.find((i: { id: string }) => i.id === id).image).toBe("");
    }
    // The AeroPress, added without a picture, has none.
    expect(added.json.items.find((i: { title: string }) => i.title === "AeroPress Go").image).toBe("");
  });
});

describe("item icons", () => {
  it("keeps one emoji and drops anything else", async () => {
    const t = await family();
    const added = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Zelda", emoji: "🎮" });
    expect(added.json.items[0].emoji).toBe("🎮");
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).json.items[0].emoji).toBe("🎮");
    const id = added.json.items[0].id as string;
    for (const bad of ["abc", "<b>🎮</b>", "🎮".repeat(20), 7, "  "]) {
      const res = await t.frankie.call("PATCH", `/api/items/${id}`, { title: "Zelda", emoji: bad });
      expect(res.json.items.find((i: { id: string }) => i.id === id).emoji).toBe("");
    }
  });
});
