import { lookup } from "node:dns";
import { isIP } from "node:net";
import { Agent, fetch } from "undici";
import { HttpError } from "./errors.ts";
import type { LinkPreview } from "../../shared/types.ts";

// "Fill in" reads a store's page for an item's name and price. The server fetches any address a
// signed-in person pastes, so it must never reach anything private: Fly's internal network
// (fdaa::/16), localhost, the LAN ranges. The check runs inside the connection's own DNS lookup, so
// a name can't resolve to a public address for the check and a private one for the request.

/** True for an address the internet can route to; false for loopback, private, link-local and the like. */
export function isPublicAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
    if (a === 169 && b === 254) return false; // link-local, cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a >= 224) return false; // multicast and reserved
    return true;
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    if (s === "::" || s === "::1") return false;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
    if (mapped) return isPublicAddress(mapped[1]);
    // The same address written in hex, which is how a URL's host comes out ("::ffff:7f00:1" is 127.0.0.1).
    const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(s);
    if (hex) {
      const [hi, lo] = [parseInt(hex[1], 16), parseInt(hex[2], 16)];
      return isPublicAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    // Other addresses that carry an IPv4 one inside them: the rest of ::/96, and 6to4.
    if (s.startsWith("::") || s.startsWith("2002:")) return false;
    const first = parseInt(s.split(":")[0] || "0", 16);
    if ((first & 0xfe00) === 0xfc00) return false; // unique local, including Fly's fdaa::/16
    if ((first & 0xffc0) === 0xfe80) return false; // link-local
    if ((first & 0xff00) === 0xff00) return false; // multicast
    if (s.startsWith("64:ff9b:") || s.startsWith("2001:db8:")) return false;
    return true;
  }
  return false;
}

/** A DNS lookup for a connection's own use that refuses a name with a private address. Shared with push.ts. */
export function publicLookup(hostname: string, options: { all?: boolean }, callback: (...args: any[]) => void) {
  // Node asks for one address or, when it tries IPv4 and IPv6 in turn, for all of them.
  lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    const list = addresses as unknown as { address: string; family: number }[];
    if (!list.length || list.some((a) => !isPublicAddress(a.address))) {
      return callback(Object.assign(new Error("private address"), { code: "EPRIVATE" }));
    }
    if (options.all) callback(null, list);
    else callback(null, list[0].address, list[0].family);
  });
}

/**
 * What the lookup never sees: a web address with an unusual port, or with a private address written straight into it, where
 * there's no name to look up. False for either.
 */
export function mayConnect(url: URL): boolean {
  if (url.port && url.port !== "80" && url.port !== "443") return false;
  const literal = url.hostname.replace(/^\[|\]$/g, "");
  return !isIP(literal) || isPublicAddress(literal);
}

const guarded = new Agent({
  connect: { lookup: publicLookup },
  headersTimeout: 8000,
  bodyTimeout: 8000,
});

const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 4;
const CANT_READ = "Couldn't read that page. Some stores block this, so type the name and price yourself.";

/** `dispatcher` is for tests, which serve pages from localhost; everything else uses the guard. */
export async function fetchPreview(raw: string, dispatcher: Agent = guarded): Promise<LinkPreview> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new HttpError(400, "That isn't a link. It should start with https://");
  }
  for (let hop = 0; ; hop++) {
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new HttpError(400, "That isn't a web link. It should start with https://");
    if (dispatcher === guarded && !mayConnect(url)) throw new HttpError(400, CANT_READ);
    let res;
    try {
      res = await fetch(url, {
        dispatcher,
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
        headers: {
          // A browser-like request gets the same page a person would; some stores refuse anything else.
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
    } catch {
      throw new HttpError(400, CANT_READ);
    }
    // Anything past here that goes wrong is the page's doing too: a redirect to nowhere, a page that stops halfway.
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      await res.body?.cancel();
      if (hop >= MAX_REDIRECTS) throw new HttpError(400, CANT_READ);
      try {
        url = new URL(res.headers.get("location")!, url);
      } catch {
        throw new HttpError(400, CANT_READ);
      }
      continue;
    }
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) {
      await res.body?.cancel();
      throw new HttpError(400, CANT_READ);
    }
    let html: string;
    try {
      html = await readCapped(res.body as { getReader(): ReadableStreamDefaultReader<Uint8Array> } | null, MAX_BYTES);
    } catch {
      throw new HttpError(400, CANT_READ);
    }
    const preview = parsePreview(html, url);
    if (!preview.title) throw new HttpError(400, CANT_READ);
    return preview;
  }
}

async function readCapped(body: { getReader(): ReadableStreamDefaultReader<Uint8Array> } | null, max: number): Promise<string> {
  if (!body) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  return Buffer.concat(chunks).toString("utf8");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/** The character a numeric entity names, or nothing for a number that isn't one (String.fromCodePoint throws). */
const codePoint = (n: number) => (n <= 0x10ffff ? String.fromCodePoint(n) : "");
const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => codePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => codePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();

/**
 * Every <name ...> tag in a page, with what's inside it up to its closing tag when `withBody`. It walks the page once
 * with indexOf and stops at the first tag that never ends. A pattern like /<title[^>]*>([\s\S]*?)<\/title>/ instead
 * rereads the rest of the page for every unfinished tag, so a page made of them held the whole server for minutes.
 */
function* tags(html: string, name: string, withBody = false): Generator<{ open: string; body: string }> {
  const lower = html.toLowerCase();
  let at = 0;
  while ((at = lower.indexOf(`<${name}`, at)) !== -1) {
    const end = lower.indexOf(">", at);
    if (end === -1) return;
    const after = lower[at + name.length + 1];
    const open = html.slice(at, end + 1);
    at = end + 1;
    // "<metadata>" isn't a meta tag, and a tag this long isn't one anybody wrote.
    if (!/[\s/>]/.test(after) || open.length > 4000) continue;
    if (!withBody) {
      yield { open, body: "" };
      continue;
    }
    const close = lower.indexOf(`</${name}`, at);
    if (close === -1) return;
    yield { open, body: html.slice(at, close) };
    at = close;
  }
}

function meta(html: string, ...names: string[]): string | undefined {
  for (const { open: tag } of tags(html, "meta")) {
    const key = /\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    if (!key || !names.includes(key)) continue;
    const content = /\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i.exec(tag);
    const value = content?.[1] ?? content?.[2];
    if (value) return decode(value);
  }
  return undefined;
}

/** A price in dollars ("29.90", "$1,299.00", 29.9) to cents. */
function toCents(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(String(v).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 && n < 1_000_000 ? Math.round(n * 100) : null;
}

function jsonLdProducts(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const o = node as Record<string, unknown>;
    const type = o["@type"];
    if (type === "Product" || (Array.isArray(type) && type.includes("Product"))) out.push(o);
    if (o["@graph"]) visit(o["@graph"]);
  };
  for (const { open, body } of tags(html, "script", true)) {
    if (!/\btype\s*=\s*["']application\/ld\+json["']/i.test(open)) continue;
    try {
      visit(JSON.parse(body));
    } catch {
      // A page's broken JSON-LD just means no price from it.
    }
  }
  return out;
}

/** A product's offers, without the nulls and bare strings some pages put among them. */
function offersOf(product: Record<string, unknown> | undefined): Record<string, unknown>[] {
  return [product?.offers].flat().filter((o): o is Record<string, unknown> => !!o && typeof o === "object");
}

function offerPrice(product: Record<string, unknown>): number | null {
  for (const offer of offersOf(product)) {
    const spec = offer.priceSpecification as Record<string, unknown> | undefined;
    const cents = toCents(offer.price ?? offer.lowPrice ?? spec?.price);
    if (cents != null) return cents;
  }
  return null;
}

/** The product's name and price from a page: schema.org Product first, then Open Graph, then <title>. */
export function parsePreview(html: string, base?: URL): LinkPreview {
  const product = jsonLdProducts(html)[0];
  const title =
    (typeof product?.name === "string" ? decode(product.name) : undefined) ||
    meta(html, "og:title", "twitter:title") ||
    decode(tags(html, "title", true).next().value?.body ?? "");
  const priceCents =
    (product ? offerPrice(product) : null) ??
    toCents(meta(html, "product:price:amount", "og:price:amount", "price")) ??
    null;
  const image = pageImage(html, product, base);
  const available = stockOf(html, product);
  // Stores put trademark signs in names ("Fire Emblem™"); a wishlist reads better without them.
  return { title: title.replace(/[™®℠©]/g, "").replace(/\s+/g, " ").trim().slice(0, 120), priceCents, image, ...(available === undefined ? {} : { available }) };
}

/** Whether the page says the product is in stock (true), out of stock (false), or doesn't say (undefined). */
function stockOf(html: string, product: Record<string, unknown> | undefined): boolean | undefined {
  const says = [...offersOf(product).map((o) => o.availability), meta(html, "product:availability", "og:availability", "availability")].filter((v): v is string => typeof v === "string");
  // One offer in stock is enough: a page listing several sizes is available if any is.
  let out = false;
  for (const v of says) {
    const t = v.toLowerCase().replace(/[\s_-]/g, "");
    if (/outofstock|soldout|discontinued|oos/.test(t)) out = true;
    else if (/instock|preorder|limitedavailability|available/.test(t)) return true;
  }
  return out ? false : undefined;
}

/** A picture named as the store's logo, or as the stand-in it shows for a missing one: "acme-logo400x400.png", "no-image.gif". */
const NOT_THE_PRODUCT = /(?:^|[^a-z])(?:logo|favicon|placeholder|no-?image)(?:[^a-z]|$)/i;

/**
 * The page's main picture as an https address: Open Graph first, then the Product's own. Never fetched here, only passed on.
 * A store's logo is passed over for the next one. An http:// address is asked for as https: many shops still write
 * og:image that way (with the https one in og:image:secure_url, often after it), and their pictures are on both.
 */
function pageImage(html: string, product: Record<string, unknown> | undefined, base?: URL): string | null {
  const own = [product?.image].flat().map((i) => (i && typeof i === "object" ? ((i as Record<string, unknown>).url ?? (i as Record<string, unknown>).contentUrl) : i));
  for (const img of [meta(html, "og:image:secure_url"), meta(html, "og:image"), meta(html, "twitter:image", "twitter:image:src"), ...own]) {
    if (typeof img !== "string" || !img) continue;
    try {
      const u = new URL(decode(img), base);
      if (u.protocol === "http:" && !u.port) u.protocol = "https:";
      if (u.protocol === "https:" && u.href.length <= 600 && !NOT_THE_PRODUCT.test(u.pathname.split("/").pop()!)) return u.href;
    } catch {
      // Not an address: try the next one.
    }
  }
  return null;
}
