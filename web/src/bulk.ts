import { parsePrice } from "./ui.tsx";

export interface Draft {
  title: string;
  priceCents: number | null;
  url: string;
}

/**
 * One item per line. A bullet or number in front is dropped, a pasted link becomes the item's link,
 * and a price goes at the end with a $: "Wool socks $30". A line that's only a link is named for its site.
 */
export function parseLines(text: string): Draft[] {
  const out: Draft[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, "");
    if (!line) continue;
    let url = "";
    line = line
      .replace(/https?:\/\/\S+/i, (m) => {
        url = m.replace(/[),.;]+$/, "");
        return " ";
      })
      .replace(/\s+/g, " ")
      .trim();
    let priceCents: number | null = null;
    const m = /(?:^|[\s,(\u2013\u2014-])\$\s?(\d[\d,]*(?:\.\d{1,2})?)\)?$/.exec(line);
    if (m) {
      priceCents = parsePrice(m[1]) ?? null;
      line = line.slice(0, m.index).replace(/[\s,(\u2013\u2014-]+$/, "").trim();
    }
    if (!line && url) {
      try {
        line = new URL(url).hostname.replace(/^www\./, "");
      } catch {
        continue;
      }
    }
    if (line) out.push({ title: line, priceCents, url });
  }
  return out;
}
