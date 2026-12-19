// Turns whatever a customer pastes (share text, tracking junk, no https://,
// short links) into one clean product URL we can read.

const SHORT_HOSTS = ["a.co", "amzn.to", "amzn.eu", "amzn.asia", "amzn.com", "walmrt.us", "wmt.co"];

// Pull the first link-looking thing out of pasted text.
export function extractUrl(raw) {
  if (!raw) return null;
  const text = String(raw).trim().replace(/[\u200B-\u200D\uFEFF]/g, "");
  const m =
    text.match(/https?:\/\/[^\s<>"']+/i) ||
    text.match(/(?:[a-z0-9-]+\.)*(?:amazon|walmart)\.[a-z.]{2,6}\/[^\s<>"']*/i) ||
    text.match(/(?:a\.co|amzn\.(?:to|eu|asia|com)|walmrt\.us|wmt\.co)\/[^\s<>"']+/i);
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
  const h = hostOf(url);
  return SHORT_HOSTS.includes(h);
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
    const id = m ? m[2] : url.searchParams.get("selectedSellerId") ? null : (path.match(/(\d{6,})/) || [])[1];
    if (!id) return null;
    const slug = m && m[1] ? m[1] + "/" : "";
    return { store: "walmart", id, url: `https://www.walmart.${wm[1]}/ip/${slug}${id}` };
  }

  return null;
}

// Follow a short link (a.co, amzn.to, walmrt.us) to the real product page.
async function expand(url) {
  let current = url;
  for (let i = 0; i < 6; i++) {
    if (!isShortLink(current) && canonical(current)) return current;
    const res = await fetch(current, {
      redirect: "manual",
      headers: { "user-agent": BROWSER_UA },
      signal: AbortSignal.timeout(6000),
    });
    const loc = res.headers.get("location");
    if (!loc) return current;
    current = new URL(loc, current);
  }
  return current;
}

export const BROWSER_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";

// Main entry. Returns {store, id, url} or {error}.
export async function cleanLink(raw) {
  const url = extractUrl(raw);
  if (!url) return { error: "That doesn't look like a link. Copy the product link from Amazon or Walmart and paste it here." };
  let full = url;
  if (isShortLink(url)) {
    try {
      full = await expand(url);
    } catch {
      return { error: "We couldn't open that short link. Try copying the full link from the product page instead." };
    }
  }
  const c = canonical(full);
  if (!c) {
    const h = hostOf(full);
    if (/amazon|walmart/.test(h)) return { error: "That link doesn't point to a single product. Open the product page itself and copy that link." };
    return { error: "Right now the builder reads Amazon and Walmart product links." };
  }
  return c;
}
