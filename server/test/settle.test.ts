import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

/** Mum gets the AeroPress, Dad splits it with her, and it's marked bought. Returns the gift's id. */
async function split(t: Awaited<ReturnType<typeof family>>) {
  const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
  const claimId = json.items[0].claims[0].id as string;
  await t.dad.call("POST", `/api/claims/${claimId}/join`);
  await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought" });
  return claimId;
}
const owed = async (who: { call: (m: string, p: string) => Promise<{ json: any }> }) => (await who.call("GET", "/api/shopping")).json.owed.map((o: { person: { name: string }; cents: number }) => [o.person.name, o.cents]);

describe("settling up a split gift", () => {
  it("says who owes whom from what each person put in, and makes the total what they said", async () => {
    const t = await family();
    const claimId = await split(t);
    expect(await owed(t.mum)).toEqual([]);

    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought", putInCents: 8000 });
    expect(await owed(t.mum)).toEqual([["Dad", 4000]]);
    expect(await owed(t.dad)).toEqual([["Mum", -4000]]);

    await t.dad.call("PATCH", `/api/claims/${claimId}`, { status: "bought", putInCents: 2000 });
    expect(await owed(t.mum)).toEqual([["Dad", 3000]]);
    const gift = (await t.dad.call("GET", "/api/shopping")).json.gifts[0];
    expect(gift.paidCents).toBe(10000);
    expect(gift.myShareCents).toBe(5000);
    expect(gift.putIn.map((p: { person: { name: string }; cents: number }) => [p.person.name, p.cents]).sort()).toEqual([["Dad", 2000], ["Mum", 8000]]);
  });

  it("spreads it over everyone when three split", async () => {
    const t = await family();
    const gran = t.person("Gran");
    await t.frankie.call("POST", `/api/lists/${t.listId}/invite`, { email: "gran@example.com" });
    const claimId = await split(t);
    await gran.call("POST", `/api/claims/${claimId}/join`);
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought", putInCents: 9000 });
    expect(await owed(t.mum)).toEqual([["Dad", 3000], ["Gran", 3000]]);
    expect(await owed(gran)).toEqual([["Mum", -3000]]);
    expect(await owed(t.dad)).toEqual([["Mum", -3000]]);
  });

  it("is settled by either of them, once", async () => {
    const t = await family();
    const claimId = await split(t);
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought", putInCents: 8000 });
    const paid = await t.dad.call("POST", `/api/settle/${t.mum.id}`);
    expect(paid.status).toBe(200);
    expect(paid.json).toEqual([]);
    expect(await owed(t.mum)).toEqual([]);
    const again = await t.mum.call("POST", `/api/settle/${t.dad.id}`);
    expect(again.status).toBe(400);
    // A later change owes something new, on top of what was paid back.
    await t.dad.call("PATCH", `/api/claims/${claimId}`, { status: "bought", putInCents: 1000 });
    expect(await owed(t.dad)).toEqual([["Mum", 500]]);
  });

  it("takes what someone put in away with them when they stop splitting", async () => {
    const t = await family();
    const claimId = await split(t);
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought", putInCents: 6000 });
    await t.dad.call("PATCH", `/api/claims/${claimId}`, { status: "bought", putInCents: 2000 });
    await t.dad.call("POST", `/api/claims/${claimId}/leave`);
    expect(await owed(t.mum)).toEqual([]);
    expect((await t.mum.call("GET", "/api/shopping")).json.gifts[0].paidCents).toBe(6000);
  });

  it("only takes an amount on a bought gift someone is splitting", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const claimId = json.items[0].claims[0].id as string;
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought" });
    expect((await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought", putInCents: 4000 })).status).toBe(400);
    await t.dad.call("POST", `/api/claims/${claimId}/join`);
    expect((await t.dad.call("PATCH", `/api/claims/${claimId}`, { status: "getting", putInCents: 4000 })).status).toBe(400);
    // Moving it back to "getting" clears what was said.
    await t.dad.call("PATCH", `/api/claims/${claimId}`, { status: "bought", putInCents: 4000 });
    await t.dad.call("PATCH", `/api/claims/${claimId}`, { status: "getting" });
    expect(await owed(t.mum)).toEqual([]);
  });

  it("can't be settled by someone nothing is owed to", async () => {
    const t = await family();
    const claimId = await split(t);
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought", putInCents: 8000 });
    expect((await t.stranger.call("POST", `/api/settle/${t.mum.id}`)).status).toBe(400);
    expect((await t.frankie.call("POST", `/api/settle/${t.mum.id}`)).status).toBe(400);
    expect(await owed(t.mum)).toEqual([["Dad", 4000]]);
  });
});

describe("a giver who deletes their account", () => {
  it("takes what they put in out of the gift's total", async () => {
    const t = await family();
    const claimId = await split(t);
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { putInCents: 3000 });
    await t.dad.call("PATCH", `/api/claims/${claimId}`, { putInCents: 7000 });
    await t.dad.call("DELETE", "/api/me", { confirm: true });
    expect((await t.mum.call("GET", "/api/shopping")).json.gifts[0].paidCents).toBe(3000);
  });

  it("leaves no total when only they had said, whether they left the gift or Wishy", async () => {
    for (const leave of ["gift", "Wishy"]) {
      const t = await family();
      const claimId = await split(t);
      await t.dad.call("PATCH", `/api/claims/${claimId}`, { putInCents: 7000 });
      await (leave === "gift" ? t.dad.call("POST", `/api/claims/${claimId}/leave`) : t.dad.call("DELETE", "/api/me", { confirm: true }));
      expect((await t.mum.call("GET", "/api/shopping")).json.gifts[0].paidCents).toBeNull();
    }
  });
});
