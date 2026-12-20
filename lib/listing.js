// Reads product details from a store page. Tries a quick direct read first
// (free and fast); if the store blocks it, Claude reads the page with its
// web tools instead.
import { BROWSER_UA, safeFetch } from "./links.js";
import { FACTS_SYSTEM, factsPrompt } from "./prompt.js";

// Reading a listing is simple fact-pulling, so the cheapest model does it.
const READER_MODEL = process.env.READER_MODEL || "claude-haiku-5-5";

const strip = (s = "") =>
  s.replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function parseAmazon(html) {
  const title = strip((html.match(/id="productTitle"[^>]*>([\s\S]*?)<\/span>/) || [])[1]);
  if (!title) return null;
  const brand = strip((html.match(/id="bylineInfo"[^>]*>([\s\S]*?)<\/a>/) || [])[1])
    .replace(/^(Visit the|Brand:)\s*/i, "").replace(/\s*Store$/i, "");
  const bulletsHtml = (html.match(/id="feature-bullets"[\s\S]*?<ul[^>]*>([\s\S]*?)<\/ul>/) || [])[1] || "";
  const features = [...bulletsHtml.matchAll(/<span class="a-list-item">([\s\S]*?)<\/span>/g)]
    .map((m) => strip(m[1])).filter((t) => t.length > 3).slice(0, 10);
  const description = strip((html.match(/id="productDescription"[^>]*>([\s\S]*?)<\/div>/) || [])[1]).slice(0, 900);
  return { title, brand, features, description };
}

function parseWalmart(html) {
  const raw = (html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/) || [])[1];
  if (!raw) return null;
  try {
    const p = JSON.parse(raw)?.props?.pageProps?.initialData?.data?.product;
    if (!p?.name) return null;
    const idml = JSON.parse(raw)?.props?.pageProps?.initialData?.data?.idml || {};
    const features = [
      ...strip(p.shortDescription || "").split(/(?<=\.)\s+/),
      ...(idml.specifications || []).map((s) => `${s.name}: ${s.value}`),
    ].filter((t) => t.length > 3).slice(0, 12);
    return {
      title: p.name,
      brand: p.brand || "",
      features,
      description: strip(idml.longDescription || p.shortDescription || "").slice(0, 900),
    };
  } catch {
    return null;
  }
}

// Most store pages (Shopify, Target, Sephora, brand sites...) publish their
// product details in a standard "Product" data block for search engines.
function findProduct(node) {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) { const p = findProduct(n); if (p) return p; }
    return null;
  }
  const t = [].concat(node["@type"] || []).map(String);
  if (t.some((x) => /^(Product|ProductGroup|IndividualProduct)$/i.test(x)) && node.name) return node;
  return findProduct(node["@graph"]) || null;
}

const meta = (html, name) => {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, "i");
  const tag = (html.match(re) || [])[0] || "";
  return strip((tag.match(/content=["']([^"']*)["']/i) || [])[1] || "");
};

export function parseGeneric(html) {
  let product = null;
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { product = findProduct(JSON.parse(m[1].trim())); } catch {}
    if (product) break;
  }
  const title = strip(product?.name || meta(html, "og:title") || (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
  if (!title) return null;
  const brandRaw = product?.brand;
  const brand = strip(typeof brandRaw === "string" ? brandRaw : brandRaw?.name || meta(html, "og:site_name") || "");
  const description = strip(product?.description || meta(html, "og:description") || meta(html, "description")).slice(0, 1200);
  const features = description.split(/(?<=[.!])\s+|\s*[•·|]\s*/).map((t) => t.trim()).filter((t) => t.length > 8).slice(0, 10);
  return { title, brand, features, description };
}

async function directRead(link) {
  try {
    const { res } = await safeFetch(link.url, {
      headers: { "user-agent": BROWSER_UA, "accept-language": "en-US,en;q=0.9", accept: "text/html" },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 3_000_000);
    const p = link.store === "amazon" ? parseAmazon(html) : link.store === "walmart" ? parseWalmart(html) : parseGeneric(html);
    if (!p || !p.title || (p.features.length === 0 && p.description.length < 40)) return null;
    return {
      found: true,
      product_name: p.title.split(/[,|–-]/)[0].trim().slice(0, 80),
      full_title: p.title,
      brand: p.brand,
      features: p.features,
      description: p.description,
      review_themes: [],
      source: "listing page",
    };
  } catch {
    return null;
  }
}

function lastJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function claudeRead(client, link) {
  const messages = [{ role: "user", content: factsPrompt(link) }];
  for (let i = 0; i < 4; i++) {
    const msg = await client.messages
      .stream({
        model: READER_MODEL,
        max_tokens: 8000,
        output_config: { effort: "low" },
        system: FACTS_SYSTEM,
        tools: [
          { type: "web_fetch_20260318", name: "web_fetch", max_uses: 3, max_content_tokens: 30000 },
          { type: "web_search_20260318", name: "web_search", max_uses: 3 },
        ],
        messages,
      })
      .finalMessage();
    if (msg.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: msg.content });
      continue;
    }
    if (msg.stop_reason === "refusal") return null;
    const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
    const facts = lastJson(text);
    return facts && facts.found && facts.full_title ? facts : null;
  }
  return null;
}

export async function readListing(client, link) {
  return (await directRead(link)) || (await claudeRead(client, link));
}
