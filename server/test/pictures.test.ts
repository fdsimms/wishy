import { describe, expect, it } from "vitest";
import { family, ORIGIN } from "./helpers.ts";

// People can add a photo to an item. It's shown only to people who can see the item.

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

async function withPicture() {
  const t = await family();
  const asRaw = (p: { cookie: string }, method: string, path: string, body?: Uint8Array) =>
    t.app.request(path, { method, headers: { Cookie: p.cookie, Origin: ORIGIN }, body });
  const up = await asRaw(t.frankie, "POST", "/api/pictures", JPEG);
  const { image } = (await up.json()) as { image: string };
  const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Camera", image });
  const itemId = json.items.find((i: { title: string }) => i.title === "Camera").id as string;
  return { ...t, asRaw, image, itemId };
}

describe("pictures", () => {
  it("are kept and shown on the item to the owner and the people the list is shared with", async () => {
    const t = await withPicture();
    expect(t.image).toMatch(/^\/api\/pictures\//);
    const view = (await t.mum.call("GET", `/api/lists/${t.listId}`)).json;
    expect(view.items.find((i: { title: string }) => i.title === "Camera").image).toBe(t.image);
    for (const p of [t.frankie, t.mum]) {
      const res = await t.asRaw(p, "GET", t.image);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("image/jpeg");
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(JPEG);
    }
  });

  it("aren't shown to anyone who can't see the item", async () => {
    const t = await withPicture();
    expect((await t.asRaw(t.stranger, "GET", t.image)).status).toBe(404);
    // Kept from Dad, so not his to see.
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "Camera", image: t.image, audience: [t.mum.id] });
    expect((await t.asRaw(t.dad, "GET", t.image)).status).toBe(404);
    expect((await t.asRaw(t.mum, "GET", t.image)).status).toBe(200);
    // A draft is only the owner's.
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "Camera", image: t.image, draft: true });
    expect((await t.asRaw(t.mum, "GET", t.image)).status).toBe(404);
    expect((await t.asRaw(t.frankie, "GET", t.image)).status).toBe(200);
  });

  it("can be previewed by whoever added one before it's on an item, and by nobody else", async () => {
    const t = await family();
    const { image } = (await (await t.app.request("/api/pictures", { method: "POST", headers: { Cookie: t.frankie.cookie, Origin: ORIGIN }, body: JPEG })).json()) as { image: string };
    const get = (p: { cookie: string }) => t.app.request(image, { headers: { Cookie: p.cookie } });
    expect((await get(t.frankie)).status).toBe(200);
    expect((await get(t.mum)).status).toBe(404);
    expect((await get({ cookie: "" })).status).toBe(401);
  });

  it("refuse anything that isn't a small JPEG", async () => {
    const t = await family();
    const post = (body: Uint8Array) => t.app.request("/api/pictures", { method: "POST", headers: { Cookie: t.frankie.cookie, Origin: ORIGIN }, body });
    expect((await post(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0]))).status).toBe(400);
    expect((await post(new Uint8Array(0))).status).toBe(400);
    const big = new Uint8Array(1_000_001);
    big.set(JPEG);
    expect((await post(big)).status).toBe(400);
  });

  it("only count as an item's picture when they're a real path or an https address", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "X", image: "/api/pictures/../../etc/passwd" });
    expect(json.items.find((i: { title: string }) => i.title === "X").image).toBe("");
  });

  it("are deleted a day after they stop being used", async () => {
    const t = await withPicture();
    const { sweepPictures } = await import("../src/pictures.ts");
    const later = new Date(t.clock.now.getTime() + 2 * 86400000);
    expect(sweepPictures(t.db, later)).toBe(0);
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "Camera", image: "" });
    expect(sweepPictures(t.db, t.clock.now)).toBe(0);
    expect(sweepPictures(t.db, later)).toBe(1);
    expect((await t.asRaw(t.frankie, "GET", t.image)).status).toBe(404);
  });
});

describe("a picture on a draft of a list two people look after", () => {
  it("shows to both of them, and to nobody else", async () => {
    const t = await family();
    const kept = (await t.frankie.call("POST", "/api/kept", { name: "Lily" })).json;
    await t.frankie.call("PUT", `/api/kept/${kept.personId}/keepers`, { userIds: [t.frankie.id, t.mum.id] });
    await t.frankie.call("POST", `/api/lists/${kept.listId}/invite`, { email: "dad@example.com" });
    const up = await t.app.request("/api/pictures", { method: "POST", headers: { Cookie: t.frankie.cookie, Origin: ORIGIN }, body: JPEG });
    const { image } = (await up.json()) as { image: string };
    await t.frankie.call("POST", `/api/lists/${kept.listId}/items`, { title: "Toy", image, draft: true });
    const status = async (p: { cookie: string }) => (await t.app.request(image, { headers: { Cookie: p.cookie } })).status;
    expect([await status(t.mum), await status(t.dad)]).toEqual([200, 404]);
  });
});
