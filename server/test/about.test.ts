import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

const ABOUT = { sizes: "Shirt M, shoes 9", likes: "Birds, mystery novels", avoid: "Mugs" };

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

  it("can't be changed by someone else", async () => {
    const t = await family();
    expect((await t.mum.call("PUT", `/api/people/${t.frankie.id}/about`, ABOUT)).status).toBe(403);
  });

  it("can be changed by whoever looks after someone's list", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", "/api/kept", { name: "Lily" });
    expect((await t.frankie.call("PUT", `/api/people/${json.personId}/about`, { sizes: "2T" })).status).toBe(200);
    expect((await t.frankie.call("GET", `/api/lists/${json.listId}`)).json.about).toEqual({ sizes: "2T", likes: "", avoid: "" });
  });

  it("are kept short", async () => {
    const t = await family();
    expect((await t.frankie.call("PUT", `/api/people/${t.frankie.id}/about`, { sizes: "x".repeat(301) })).status).toBe(400);
  });
});
