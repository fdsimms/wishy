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
    const before = (await t.frankie.call("GET", `/api/lists/${t.listId}`)).json;
    expect(before.items[0].claims[0].thanked).toBe(false);
    await t.frankie.call("PUT", `/api/claims/${t.claimId}/thanked`, { thanked: true });
    const { json } = await t.frankie.call("PUT", `/api/claims/${t.scarfId}/thanked`, { thanked: true });
    expect(json.items[0].claims[0].thanked).toBe(true);
    expect(json.offList[0].thanked).toBe(true);
    const undone = (await t.frankie.call("PUT", `/api/claims/${t.scarfId}/thanked`, { thanked: false })).json;
    expect(undone.offList[0].thanked).toBe(false);
  });

  it("are the owner's alone", async () => {
    const t = await given();
    t.clock.now = new Date("2026-12-26T12:00:00Z");
    await t.frankie.call("PUT", `/api/claims/${t.claimId}/thanked`, { thanked: true });
    expect((await t.mum.call("PUT", `/api/claims/${t.claimId}/thanked`, { thanked: false })).status).toBe(404);
    expect(JSON.stringify((await t.mum.call("GET", `/api/lists/${t.listId}`)).json)).not.toContain("thanked");
  });
});
