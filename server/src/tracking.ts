/**
 * Takes the tracking out of a store link: the ad-click ids, campaign tags and search breadcrumbs stores
 * and ad networks add, none of which changes which product the link opens. They made some saved links
 * thousands of characters long, which everyone's browser loads and an assistant reading the list over
 * MCP has to read through.
 *
 * Only names known to be tracking are removed, so a link to a site we know nothing about keeps every
 * parameter it needs. Amazon and Best Buy get their own rules because their links are the worst offenders
 * and their product address doesn't depend on the query (Amazon keeps `th` and `psc`, which pick the
 * size or color shown).
 */

const ANYWHERE = new Set([
  "gclid", "gclsrc", "gbraid", "wbraid", "dclid", "gad_source", "gad_campaignid",
  "fbclid", "msclkid", "ttclid", "twclid", "igshid", "srsltid", "mc_cid", "mc_eid", "_gl", "_ga",
  "ppcp_recaptcha_token", "ppcp_recaptcha_version",
  "g_acctid", "g_adgroupid", "g_adid", "g_adtype", "g_campaign", "g_campaignid", "g_keyword", "g_keywordid", "g_network",
]);
const AMAZON_KEEPS = new Set(["th", "psc"]);
const BESTBUY = new Set(["ref", "loc", "extstoreid", "irclickid", "irgwc", "mpid"]);

export function withoutTracking(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  const host = url.hostname.toLowerCase();
  const amazon = /(^|\.)amazon\.[a-z.]+$/.test(host);
  const bestbuy = /(^|\.)bestbuy\.com$/.test(host);
  for (const name of [...url.searchParams.keys()]) {
    const n = name.toLowerCase();
    const drop = amazon ? !AMAZON_KEEPS.has(n) : ANYWHERE.has(n) || n.startsWith("utm_") || (bestbuy && BESTBUY.has(n));
    if (drop) url.searchParams.delete(name);
  }
  // Amazon also puts where you clicked from in the path: /dp/B0CJ3ZGM7Y/ref=sr_1_1.
  if (amazon) url.pathname = url.pathname.replace(/\/ref=[^/]*$/, "");
  return url.toString();
}
