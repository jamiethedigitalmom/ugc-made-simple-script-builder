// Turns whatever a customer pastes (share text, tracking junk, no https://,
// short links) into one clean product URL we can read. Works for any store;
// Amazon and Walmart links also get trimmed down to the product ID.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export const BROWSER_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";

// Link shorteners and creator link tools that redirect to the real product page.
const SHORT_HOSTS = [
  "a.co", "amzn.to", "amzn.eu", "amzn.asia", "amzn.com", "walmrt.us", "wmt.co",
  "bit.ly", "tinyurl.com", "t.co", "liketk.it", "rstyle.me", "shopstyle.it",
  "go.shopmy.us", "shopmy.us", "urlgeni.us", "geni.us", "amzlink.to", "lnk.to",
  "tidd.ly", "howl.link", "shop.app", "tgt.gifts", "sephora.is",
];

// Tracking codes that never change which product a link points to.
const TRACKING = /^(utm_.*|fbclid|gclid|gbraid|wbraid|dclid|msclkid|igshid|ttclid|twclid|mc_cid|mc_eid|_ga|_gl|srsltid|si|irclickid|irgwc|clickid|cjevent|sscid|epik|ranmid|raneaid|ransiteid|_branch_match_id|_branch_referrer|spm|scm|ref|ref_|referrer|source|campaign|affiliate|aff_.*|afftrack|athbdg|athcpid|athpgid|athznid|athieid|athstid|athguid|athancid|athena|from|classtype|wmlspartner|sid|pd_rd_.*|pf_rd_.*|content-id|crid|dib|dib_tag|keywords|qid|sprefix|sr|linkcode|linkid|tag|camp|creative|creativeasin|psc|smid|th|_encoding|social_share|share_id|sharesource)$/i;

// Pull the first link-looking thing out of pasted text.
export function extractUrl(raw) {
  if (!raw) return null;
  const text = String(raw).trim().replace(/[\u200B-\u200D\uFEFF]/g, "");
  const m =
    text.match(/https?:\/\/[^\s<>"']+/i) ||
    text.match(/(?:www\.)?(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>"']*/i) ||
    text.match(/(?:www\.)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?=\s|$)/i);
  if (!m) return null;
  let u = m[0].replace(/[).,!?;:]+$/, "");
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  try {
    return new URL(u);
  } catch {
    return null;
  }
}

function hostOf(url) {
  return url.hostname.toLowerCase().replace(/^www\./, "");
}

export function isShortLink(url) {
  return SHORT_HOSTS.includes(hostOf(url));
}

export function storeName(url) {
  const h = hostOf(url).replace(/^(m|shop|store|us|en)\./, "");
  return h;
}

// Given a full (not short) URL, return {store, id, url} or null.
export function canonical(url) {
  const h = hostOf(url);
  const path = decodeURIComponent(url.pathname);

  const amz = h.match(/(?:^|\.)amazon\.([a-z.]+)$/);
  if (amz) {
    const tld = amz[1];
    const asin =
      (path.match(/\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/asin|exec\/obidos\/ASIN|product|o\/ASIN)\/([A-Z0-9]{10})(?:[/?]|$)/i) || [])[1] ||
      url.searchParams.get("asin") ||
      url.searchParams.get("ASIN") ||
      (path.match(/\/([B0-9][A-Z0-9]{9})(?:[/?]|$)/) || [])[1];
    if (!asin) return null;
    const id = asin.toUpperCase();
    return { store: "amazon", id, url: `https://www.amazon.${tld}/dp/${id}` };
  }

  const wm = h.match(/(?:^|\.)walmart\.(com|ca)$/);
  if (wm) {
    const m = path.match(/\/ip\/(?:([^/]+)\/)?(\d{5,})/);
    const id = m ? m[2] : (path.match(/(\d{6,})/) || [])[1];
    if (!id) return null;
    const slug = m && m[1] ? m[1] + "/" : "";
    return { store: "walmart", id, url: `https://www.walmart.${wm[1]}/ip/${slug}${id}` };
  }

  // Any other store: keep the page, drop tracking codes.
  if (url.pathname === "/" && !url.search) return null; // a homepage, not a product
  const clean = new URL(url.href);
  clean.hash = "";
  for (const k of [...clean.searchParams.keys()]) if (TRACKING.test(k)) clean.searchParams.delete(k);
  clean.protocol = "https:";
  return { store: storeName(clean), id: "", url: clean.href };
}

// ---- Safety: only ever fetch real public web pages ----

function privateIPv4(ip) {
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}
function privateIP(ip) {
  if (isIP(ip) === 4) return privateIPv4(ip);
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return privateIP(v.slice(7));
  return v === "::" || v === "::1" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
}

export async function assertPublic(url) {
  if (!/^https?:$/.test(url.protocol)) throw new Error("not a web link");
  if (url.port && !["80", "443"].includes(url.port)) throw new Error("unusual port");
  if (url.username || url.password) throw new Error("credentials in link");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || /\.(local|internal|localhost|lan|home|corp)$/.test(host) || !host.includes(".")) throw new Error("not public");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => privateIP(a.address))) throw new Error("not public");
}

// fetch() that checks every redirect hop is a public web page.
export async function safeFetch(href, opts = {}) {
  let current = new URL(href);
  for (let i = 0; i < 6; i++) {
    await assertPublic(current);
    const res = await fetch(current, { ...opts, redirect: "manual" });
    const loc = res.status >= 300 && res.status < 400 && res.headers.get("location");
    if (!loc) return { res, url: current };
    current = new URL(loc, current);
  }
  throw new Error("too many redirects");
}

// Follow a short link (a.co, bit.ly, liketk.it...) to the real product page.
async function expand(url) {
  let current = url;
  for (let i = 0; i < 6 && isShortLink(current); i++) {
    await assertPublic(current);
    const res = await fetch(current, {
      redirect: "manual",
      headers: { "user-agent": BROWSER_UA },
      signal: AbortSignal.timeout(6000),
    });
    const loc = res.headers.get("location");
    if (!loc) break;
    current = new URL(loc, current);
  }
  return current;
}

// Main entry. Returns {store, id, url} or {error}.
export async function cleanLink(raw) {
  const url = extractUrl(raw);
  if (!url) return { error: "That doesn't look like a link. Copy the product link from the store and paste it here." };
  let full = url;
  try {
    if (isShortLink(url)) full = await expand(url);
    await assertPublic(full);
  } catch {
    return { error: "We couldn't open that link. Try copying the link straight from the product page." };
  }
  const c = canonical(full);
  if (!c) return { error: "That link doesn't point to a single product. Open the product page itself and copy that link." };
  return c;
}
