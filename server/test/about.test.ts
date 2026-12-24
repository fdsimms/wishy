import { describe, expect, it } from "vitest";
import { connectClaude, family } from "./helpers.ts";

const BLANK = { shirt: "", pants: "", shoes: "", jacket: "", ring: "", sizes: "", colors: "", interests: "", stores: "", likes: "", avoid: "" };
const ABOUT = { ...BLANK, shirt: "M", pants: "32 x 30", shoes: "9", ring: "7", colors: "Green", interests: "Birds, mystery novels", stores: "Target", avoid: "Mugs" };

describe("sizes and likes", () => {
  it("are saved by the person and shown to everyone who sees their list", async () => {
    const t = await family();
    expect((await t.frankie.call("PUT", `/api/people/${t.frankie.id}/about`, ABOUT)).status).toBe(200);
    expect((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json.about).toEqual(ABOUT);
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).json.about).toEqual(ABOUT);
    expect((await t.mum.call("GET", "/api/shopping")).json.about[t.frankie.id]).toEqual(ABOUT);
    // Nobody who doesn't know Frankie sees them.
    expect((await t.stranger.call("GET", "/api/shopping")).json.about).toEqual({});
  });

  it("are shown only to people who can see one of the person's lists, in the app and through an assistant", async () => {
    const t = await family();
    for (const p of [t.frankie, t.mum, t.dad]) await p.call("PUT", `/api/people/${p.id}/about`, { shirt: "M" });
    const shown = async (who: typeof t.mum) => {
      const claude = await connectClaude(t, who);
      const people = (await claude.tool("list_people")).data.people as { id: string; about?: unknown }[];
      const fromClaude = people.filter((p) => p.about).map((p) => p.id);
      expect(Object.keys((await who.call("GET", "/api/shopping")).json.about).sort()).toEqual(fromClaude.sort());
      return fromClaude;
    };
    // Mum and Dad both see Frankie's list, and not each other's. Frankie shares a list with them, and sees neither of theirs.
    expect(await shown(t.mum)).toEqual([t.frankie.id]);
    expect(await shown(t.dad)).toEqual([t.frankie.id]);
    expect(await shown(t.frankie)).toEqual([]);
    // They still know of each other, to split a gift or make a group.
    expect((await t.mum.call("GET", "/api/people")).json.map((p: { id: string }) => p.id)).toContain(t.dad.id);

    const { json: list } = await t.dad.call("POST", "/api/lists", { title: "Dad's list" });
    await t.dad.call("POST", `/api/lists/${list.id}/invite`, { email: "mum@example.com" });
    expect((await shown(t.mum)).sort()).toEqual([t.frankie.id, t.dad.id].sort());
    await t.dad.call("PUT", `/api/lists/${list.id}/viewers`, { userIds: [] });
    expect(await shown(t.mum)).toEqual([t.frankie.id]);
  });

  it("are shown to whoever looks after the person", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", "/api/kept", { name: "Lily" });
    await t.frankie.call("PUT", `/api/people/${json.personId}/about`, { sizes: "2T" });
    const shown = async () => (await t.frankie.call("GET", "/api/shopping")).json.about;
    expect(await shown()).toEqual({ [json.personId]: { ...BLANK, sizes: "2T" } });
    // Even with no list to see.
    expect((await t.frankie.call("DELETE", `/api/lists/${json.listId}`)).status).toBe(200);
    expect(await shown()).toEqual({ [json.personId]: { ...BLANK, sizes: "2T" } });
  });

  it("include how emails refer to a person, which saving sizes alone leaves as it was", async () => {
    const t = await family();
    const view = async () => (await t.mum.call("GET", `/api/lists/${t.listId}`)).json.pronouns;
    expect(await view()).toBe("they");
    await t.frankie.call("PUT", `/api/people/${t.frankie.id}/about`, { ...ABOUT, pronouns: "she" });
    expect(await view()).toBe("she");
    await t.frankie.call("PUT", `/api/people/${t.frankie.id}/about`, ABOUT);
    expect(await view()).toBe("she");
    // Anything else falls back to "they".
    await t.frankie.call("PUT", `/api/people/${t.frankie.id}/about`, { pronouns: "xyz" });
    expect(await view()).toBe("they");
  });

  it("can't be changed by someone else", async () => {
    const t = await family();
    expect((await t.mum.call("PUT", `/api/people/${t.frankie.id}/about`, ABOUT)).status).toBe(403);
  });

  it("can be changed by whoever looks after someone's list", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", "/api/kept", { name: "Lily" });
    expect((await t.frankie.call("PUT", `/api/people/${json.personId}/about`, { sizes: "2T" })).status).toBe(200);
    expect((await t.frankie.call("GET", `/api/lists/${json.listId}`)).json.about).toEqual({ ...BLANK, sizes: "2T" });
  });

  it("are kept short", async () => {
    const t = await family();
    expect((await t.frankie.call("PUT", `/api/people/${t.frankie.id}/about`, { sizes: "x".repeat(301) })).status).toBe(400);
    // A single size is shorter still.
    expect((await t.frankie.call("PUT", `/api/people/${t.frankie.id}/about`, { shirt: "x".repeat(41) })).status).toBe(400);
  });
});
