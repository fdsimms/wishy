import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { rmSync } from "node:fs";
import { openDb } from "../src/db.ts";
import { withoutTracking } from "../src/tracking.ts";
import { AFTER_GIFTS_FOR_MANY, UNDO_AFTER_GIFTS_FOR_MANY, UNDO_GIFTS_FOR_MANY, family } from "./helpers.ts";

describe("taking the tracking out of a link", () => {
  it("cuts Amazon's down to the product, keeping which size or color", () => {
    expect(withoutTracking("https://www.amazon.com/Unicorn-Overlord-Nintendo-Switch/dp/B0CJ3ZGM7Y/ref=sr_1_1?crid=1CDW5&dib=eyJ2&dib_tag=se&keywords=unicorn&qid=1796&s=books&sprefix=uni&sr=1-1&th=1")).toBe(
      "https://www.amazon.com/Unicorn-Overlord-Nintendo-Switch/dp/B0CJ3ZGM7Y?th=1",
    );
    expect(withoutTracking("https://amazon.co.uk/dp/B085XN9B7N")).toBe("https://amazon.co.uk/dp/B085XN9B7N");
  });

  it("removes ad and campaign tags anywhere, and Best Buy's own", () => {
    expect(withoutTracking("https://www.bestbuy.com/product/pokopia/J7GSL5JVH5/sku/6665027?utm_source=feed&extStoreId=2518&ref=212&loc=2051&gclsrc=aw.ds&gad_source=1&gad_campaignid=2051&gbraid=0AAA&gclid=Cjw")).toBe(
      "https://www.bestbuy.com/product/pokopia/J7GSL5JVH5/sku/6665027",
    );
    expect(withoutTracking("https://bookshop.org/p/books/the-sibley-guide-to-trees/58975d?ean=9780375415197&ppcp_recaptcha_token=0cAF&ppcp_recaptcha_version=v3")).toBe(
      "https://bookshop.org/p/books/the-sibley-guide-to-trees/58975d?ean=9780375415197",
    );
    expect(withoutTracking("https://trublifit.com/products/shoe-rack-bike?srsltid=AY6E")).toBe("https://trublifit.com/products/shoe-rack-bike");
    expect(withoutTracking("https://www.containerstore.com/s/oxo/12d?productId=11024578&g_acctid=606&g_adid=8322&utm_medium=cpc")).toBe("https://www.containerstore.com/s/oxo/12d?productId=11024578");
  });

  it("leaves a link it knows nothing about alone", () => {
    for (const url of ["https://owalalife.com/products/freesip?Color=Plaid&Size=24oz", "https://github.com/a/b?ref=main", "https://dbrand.com/shop/killswitch?addons=joy-lock#buy"]) {
      expect(withoutTracking(url)).toBe(url);
    }
  });

  it("happens when an item, an idea or a saved idea is saved", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Socks", links: [{ url: "https://example.com/socks?utm_source=x&gclid=y&size=m" }] });
    expect(json.items[0].links[0].url).toBe("https://example.com/socks?size=m");
    const { json: list } = await t.mum.call("POST", `/api/lists/${t.listId}/ideas`, { title: "Hat", url: "https://example.com/hat?fbclid=z" });
    expect(list.ideas[0].url).toBe("https://example.com/hat");
  });

  it("is done once to links saved before it", async () => {
    const t = await family();
    t.db.prepare("UPDATE items SET links = ? WHERE id = ?").run(JSON.stringify([{ url: "https://www.amazon.com/dp/B0H4NV2MVN/ref=sr_1_1?qid=1&dib=x", label: "amazon.com" }]), t.itemId);
    const { user_version } = t.db.prepare("PRAGMA user_version").get() as { user_version: number };
    const path = `${process.env.TMPDIR ?? "/tmp"}/wishy-tracking-${process.pid}.db`;
    t.db.exec(`VACUUM INTO '${path}'`);
    const old = new DatabaseSync(path);
    old.exec(UNDO_AFTER_GIFTS_FOR_MANY);
    old.exec(UNDO_GIFTS_FOR_MANY);
    old.exec("ALTER TABLE users DROP COLUMN pronouns; ALTER TABLE ideas DROP COLUMN price_cents; ALTER TABLE ideas DROP COLUMN note; ALTER TABLE claims DROP COLUMN how; DROP TABLE push_subscriptions;");
    old.exec(`PRAGMA user_version = ${user_version - 6 - AFTER_GIFTS_FOR_MANY}`);
    old.close();
    const again = openDb(path);
    const row = again.prepare("SELECT links FROM items WHERE id = ?").get(t.itemId) as { links: string };
    expect(JSON.parse(row.links)).toEqual([{ url: "https://www.amazon.com/dp/B0H4NV2MVN", label: "amazon.com" }]);
    again.close();
    for (const f of [path, `${path}-wal`, `${path}-shm`]) rmSync(f, { force: true });
  });
});
