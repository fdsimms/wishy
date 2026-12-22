import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

async function given() {
  const t = await family();
  const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
  const claimId = json.items[0].claims[0].id as string;
  await t.dad.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Scarf" });
  const { json: dv } = await t.dad.call("GET", `/api/lists/${t.listId}`);
  return { ...t, claimId, scarfId: dv.offList[0].id as string };
}

describe("thank-you notes", () => {
  it("can't be ticked before the reveal date, and say nothing about whether there's a gift", async () => {
    const t = await given();
    const res = await t.frankie.call("PUT", `/api/claims/${t.claimId}/thanked`, { thanked: true });
    expect(res).toEqual({ status: 404, json: { error: "That gift isn't there anymore." } });
    expect((await t.frankie.call("PUT", "/api/claims/nope/thanked", { thanked: true })).json).toEqual(res.json);
    expect(JSON.stringify((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json)).not.toContain("thanked");
  });

  it("are ticked off by the owner after the reveal date, for gifts on and off the list", async () => {
    const t = await given();
    t.clock.now = new Date("2026-12-26T12:00:00Z");
    const thanked = (json: { received: { claimId: string; thanked: boolean }[] }) => Object.fromEntries(json.received.map((g) => [g.claimId, g.thanked]));
    const before = (await t.frankie.call("GET", `/api/lists/${t.listId}`)).json;
    expect(thanked(before)).toEqual({ [t.claimId]: false, [t.scarfId]: false });
    await t.frankie.call("PUT", `/api/claims/${t.claimId}/thanked`, { thanked: true });
    const { json } = await t.frankie.call("PUT", `/api/claims/${t.scarfId}/thanked`, { thanked: true });
    expect(thanked(json)).toEqual({ [t.claimId]: true, [t.scarfId]: true });
    const undone = (await t.frankie.call("PUT", `/api/claims/${t.scarfId}/thanked`, { thanked: false })).json;
    expect(thanked(undone)).toEqual({ [t.claimId]: true, [t.scarfId]: false });
  });

  it("are the owner's alone", async () => {
    const t = await given();
    t.clock.now = new Date("2026-12-26T12:00:00Z");
    await t.frankie.call("PUT", `/api/claims/${t.claimId}/thanked`, { thanked: true });
    expect((await t.mum.call("PUT", `/api/claims/${t.claimId}/thanked`, { thanked: false })).status).toBe(404);
    expect(JSON.stringify((await t.mum.call("GET", `/api/lists/${t.listId}`)).json)).not.toContain("thanked");
  });
});
