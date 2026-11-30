import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

describe("exact items", () => {
  it("shows everyone that the owner only wants this exact one", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Boots", exact: true });
    const id = json.items.find((i: { title: string }) => i.title === "Boots").id;
    const seen = (await t.mum.call("GET", `/api/lists/${t.listId}`)).json.items.find((i: { id: string }) => i.id === id);
    expect(seen.exact).toBe(true);
  });

  it("keeps it when an out-of-date app edits the item without saying", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Boots", exact: true });
    const id = json.items.find((i: { title: string }) => i.title === "Boots").id;
    await t.frankie.call("PATCH", `/api/items/${id}`, { title: "Boots" });
    const view = (await t.frankie.call("GET", `/api/lists/${t.listId}`)).json;
    expect(view.items.find((i: { id: string }) => i.id === id).exact).toBe(true);
    await t.frankie.call("PATCH", `/api/items/${id}`, { title: "Boots", exact: false });
    const after = (await t.frankie.call("GET", `/api/lists/${t.listId}`)).json;
    expect(after.items.find((i: { id: string }) => i.id === id).exact).toBe(false);
  });

  it("refuses exact together with more than one person can get it", async () => {
    const t = await family();
    const res = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Boots", exact: true, openEnded: true });
    expect(res.status).toBe(400);
  });
});
