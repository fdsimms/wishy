import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Agent } from "undici";
import { describe, expect, it } from "vitest";
import { fetchPreview, isPublicAddress, parsePreview } from "../src/preview.ts";

describe("reading a store page", () => {
  it("takes the name and price from schema.org Product data first", () => {
    const html = `<html><head><title>Shop | Thing</title>
      <meta property="og:title" content="OG name">
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},
        {"@type":"Product","name":"HEATTECH Crew &amp; Neck","offers":[{"@type":"Offer","price":"29.90","priceCurrency":"USD"}]}]}</script>
      </head></html>`;
    expect(parsePreview(html)).toEqual({ title: "HEATTECH Crew & Neck", priceCents: 2990, image: null });
  });

  it("falls back to Open Graph, then the page title", () => {
    expect(parsePreview(`<meta content="Le Creuset Dutch Oven" property="og:title"><meta property="product:price:amount" content="1,255.00">`)).toEqual({
      title: "Le Creuset Dutch Oven",
      priceCents: 125500,
      image: null,
    });
    expect(parsePreview(`<title>  AeroPress Go\n | REI </title>`)).toEqual({ title: "AeroPress Go | REI", priceCents: null, image: null });
  });

  it("ignores broken JSON-LD and nonsense prices", () => {
    expect(parsePreview(`<script type="application/ld+json">{nope</script><title>X</title><meta property="og:price:amount" content="free">`)).toEqual({
      title: "X",
      priceCents: null,
      image: null,
    });
  });

  it("drops trademark signs from the name", () => {
    expect(parsePreview(`<meta property="og:title" content="Fire Emblem™: Fortune&#39;s Weave® (Switch 2)">`).title).toBe("Fire Emblem: Fortune's Weave (Switch 2)");
  });

  it("finds the page's picture, as an https address only", () => {
    const base = new URL("https://shop.example.com/p/1");
    expect(parsePreview(`<title>X</title><meta property="og:image" content="/img/a.jpg">`, base).image).toBe("https://shop.example.com/img/a.jpg");
    // Many shops still write the picture's address as http, and have it on https too.
    expect(parsePreview(`<title>X</title><meta property="og:image" content="http://shop.example.com/a.jpg">`, base).image).toBe("https://shop.example.com/a.jpg");
    expect(parsePreview(`<title>X</title><meta property="og:image" content="javascript:alert(1)">`, base).image).toBeNull();
    expect(
      parsePreview(`<script type="application/ld+json">{"@type":"Product","name":"Mug","image":["https://cdn.example.com/m.png"]}</script>`, base).image,
    ).toBe("https://cdn.example.com/m.png");
  });

  it("passes over a store's logo for the product's own picture", () => {
    const page = (images: string) => `<meta property="og:image" content="https://cdn.example.com/Acme-logo400x400.png"><script type="application/ld+json">{"@type":"Product","name":"Mug"${images}}</script>`;
    expect(parsePreview(page(`,"image":[{"@type":"ImageObject","url":"https://cdn.example.com/mug.jpg"}]`)).image).toBe("https://cdn.example.com/mug.jpg");
    expect(parsePreview(page("")).image).toBeNull();
    // Only the picture's own name counts, and only as a word.
    expect(parsePreview(`<title>X</title><meta property="og:image" content="https://cdn.example.com/logo/catalogo-1.jpg">`).image).toBe("https://cdn.example.com/logo/catalogo-1.jpg");
  });
});

describe("what the server may fetch", () => {
  it("knows private addresses from public ones", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fdaa:0:1::3", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "::7f00:1", "2002:7f00:1::"])
      expect(isPublicAddress(ip), ip).toBe(false);
    for (const ip of ["93.184.216.34", "8.8.8.8", "2606:4700::1111", "::ffff:8.8.8.8", "::ffff:808:808"]) expect(isPublicAddress(ip), ip).toBe(true);
  });

  it("refuses private addresses, by number or by name, and anything that isn't a web link", async () => {
    await expect(fetchPreview("http://127.0.0.1/admin")).rejects.toThrow(/Couldn't read that page/);
    await expect(fetchPreview("http://[::1]/")).rejects.toThrow(/Couldn't read that page/);
    await expect(fetchPreview("http://localhost:80/")).rejects.toThrow(/Couldn't read that page/);
    await expect(fetchPreview("https://example.com:8443/")).rejects.toThrow(/Couldn't read that page/);
    await expect(fetchPreview("file:///etc/passwd")).rejects.toThrow(/isn't a web link/);
    await expect(fetchPreview("not a link")).rejects.toThrow(/isn't a link/);
  });
});

describe("fetching a page", () => {
  // A local server stands in for a store; the test's agent skips the private-address guard to reach it.
  it("follows redirects, reads the page and refuses what isn't a web page", async () => {
    const { createServer } = await import("node:http");
    const { Agent } = await import("undici");
    const server = createServer((req, res) => {
      if (req.url === "/old") return res.writeHead(301, { Location: "/product" }).end();
      if (req.url === "/product") return res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<meta property="og:title" content="Wool socks"><meta property="og:price:amount" content="26">`);
      if (req.url === "/image") return res.writeHead(200, { "Content-Type": "image/png" }).end("png");
      if (req.url === "/loop") return res.writeHead(302, { Location: "/loop" }).end();
      res.writeHead(404).end();
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const open = new Agent();
    try {
      expect(await fetchPreview(`${base}/old`, open)).toEqual({ title: "Wool socks", priceCents: 2600, image: null });
      await expect(fetchPreview(`${base}/image`, open)).rejects.toThrow(/Couldn't read/);
      await expect(fetchPreview(`${base}/loop`, open)).rejects.toThrow(/Couldn't read/);
      await expect(fetchPreview(`${base}/missing`, open)).rejects.toThrow(/Couldn't read/);
    } finally {
      server.close();
      await open.close();
    }
  });
});

describe("a page built to be slow to read", () => {
  it("is read in one pass, however many tags it leaves open", () => {
    const started = Date.now();
    for (const piece of ["<title>", "<title", "<meta ", '<script type="application/ld+json">', "<script"]) parsePreview(piece.repeat(200_000), new URL("https://example.com/"));
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("still finds the name and price in an ordinary page", () => {
    const html = '<html><head><TITLE lang="en">Wool socks &amp; more</TITLE><meta property="product:price:amount" content="12.50"><metadata name="og:title" content="no"></head></html>';
    expect(parsePreview(html, new URL("https://example.com/"))).toMatchObject({ title: "Wool socks & more", priceCents: 1250 });
  });
});

describe("a page that's malformed", () => {
  it("skips a character code that isn't one, and offers that are null", () => {
    expect(parsePreview("<title>Hat &#99999999;&#xFFFFFFFF;&#33;</title>").title).toBe("Hat !");
    const html = '<script type="application/ld+json">{"@type":"Product","name":"Hat","offers":[null,"x",{"price":"12"}]}</script>';
    expect(parsePreview(html)).toMatchObject({ title: "Hat", priceCents: 1200 });
  });

  it("says it couldn't read a redirect to nowhere or a page that stops halfway", async () => {
    const server = createServer((req, res) => {
      if (req.url === "/redirect") return res.writeHead(302, { Location: "http://[bad" }).end();
      res.writeHead(200, { "Content-Type": "text/html", "Content-Length": "5000" });
      res.write("<title>Hat</title>", () => res.destroy());
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const agent = new Agent();
    try {
      for (const path of ["/redirect", "/halfway"]) await expect(fetchPreview(at + path, agent)).rejects.toMatchObject({ status: 400 });
    } finally {
      await agent.close();
      server.close();
    }
  });
});
