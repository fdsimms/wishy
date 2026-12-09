import { describe, expect, it } from "vitest";
import { parsePreview } from "../src/preview.ts";
import { family } from "./helpers.ts";

// "Check price now" on a wish reads its link again for today's price and stock. It changes nothing, and
// only for someone who can already see the wish.

describe("what a page says about stock", () => {
  const ld = (availability: string) => `<script type="application/ld+json">{"@type":"Product","name":"Mug","offers":{"price":"12","availability":"https://schema.org/${availability}"}}</script>`;
  it("reads schema.org availability", () => {
    expect(parsePreview(ld("InStock")).available).toBe(true);
    expect(parsePreview(ld("OutOfStock")).available).toBe(false);
    expect(parsePreview(ld("SoldOut")).available).toBe(false);
  });
  it("reads Open Graph availability, and says nothing when the page doesn't", () => {
    expect(parsePreview(`<title>X</title><meta property="product:availability" content="out of stock">`).available).toBe(false);
    expect(parsePreview(`<title>X</title><meta property="og:availability" content="instock">`).available).toBe(true);
    expect("available" in parsePreview(`<title>X</title>`)).toBe(false);
  });
  it("counts a page as available when any offer is in stock", () => {
    const html = `<script type="application/ld+json">{"@type":"Product","name":"Tee","offers":[{"price":"9","availability":"OutOfStock"},{"price":"9","availability":"InStock"}]}</script>`;
    expect(parsePreview(html).available).toBe(true);
  });
});

describe("checking a wish's link", () => {
  it("is refused for a wish with no link", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Socks" });
    const socks = json.items.find((i: { title: string }) => i.title === "Socks").id;
    const res = await t.mum.call("POST", `/api/items/${socks}/check`);
    expect(res.status).toBe(400);
    expect(res.json.error).toBe("This wish doesn't have a link to check.");
  });

  it("is refused as 'not there' for someone the list isn't shared with", async () => {
    const t = await family();
    const res = await t.stranger.call("POST", `/api/items/${t.itemId}/check`);
    expect(res.status).toBe(404);
  });

  it("is refused as 'not there' for a wish kept from you, and for a draft", async () => {
    const t = await family();
    const kept = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "House thing", links: [{ url: "https://example.com/a" }], audience: [t.mum.id] });
    const keptId = kept.json.items.find((i: { title: string }) => i.title === "House thing").id;
    const draft = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Idea", links: [{ url: "https://example.com/b" }], draft: true });
    const draftId = draft.json.items.find((i: { title: string }) => i.title === "Idea").id;
    for (const id of [keptId, draftId]) {
      const res = await t.dad.call("POST", `/api/items/${id}/check`);
      expect(res.status).toBe(404);
      expect(res.json.error).toBe("That wish isn't on the list anymore.");
    }
  });
});
