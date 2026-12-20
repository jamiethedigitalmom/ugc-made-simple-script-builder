// POST /api/generate
// Body: { link, style, seconds?, notes?, include?, screenshots?: [{type, data(base64)}], code? }
// Streams newline-separated JSON: {status:"..."} updates, then {script, product} or {error}.
import Anthropic from "@anthropic-ai/sdk";
import { cleanLink } from "../lib/links.js";
import { readListing } from "../lib/listing.js";
import { STYLES, SCRIPT_SYSTEM, SCRIPT_SCHEMA, scriptPrompt } from "../lib/prompt.js";
import { MOCK_SCRIPT } from "../lib/mock.js";

export const config = { maxDuration: 180 };

// Sonnet writes great scripts at half the cost of Opus. To use Opus instead,
// set WRITER_MODEL=claude-opus-5-5 in your hosting settings.
const WRITER_MODEL = process.env.WRITER_MODEL || "claude-sonnet-5-5";
const WRITER_EFFORT = process.env.WRITER_EFFORT || "medium";

// Per-visitor daily limit so a leaked link can't run up your bill.
const HITS = new Map();
const LIMIT_PER_DAY = Number(process.env.SCRIPTS_PER_DAY || 20);
const DAY = 24 * 3600_000;
function tooMany(ip) {
  const now = Date.now();
  const list = (HITS.get(ip) || []).filter((t) => now - t < DAY);
  list.push(now);
  HITS.set(ip, list);
  return list.length > LIMIT_PER_DAY;
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Use POST" });
    return;
  }
  res.setHeader("content-type", "application/x-ndjson; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  const send = (obj) => res.write(JSON.stringify(obj) + "\n");
  const fail = (error, extra = {}) => {
    send({ error, ...extra });
    res.end();
  };

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const { link: rawLink, style = "problem_solution", notes = "", include = "", code = "" } = body;

  if (process.env.ACCESS_CODE && code.trim() !== process.env.ACCESS_CODE) {
    return fail("That access code didn't match. Check the code from your purchase email.", { needCode: true });
  }
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0] || "unknown";
  if (tooMany(ip)) return fail(`You've hit today's limit of ${LIMIT_PER_DAY} scripts. Come back tomorrow for more!`);
  if (!STYLES[style]) return fail("Pick a script style.");

  const [min, max] = STYLES[style].seconds;
  const seconds = Math.min(max, Math.max(min, Number(body.seconds) || 45));
  const screenshots = (Array.isArray(body.screenshots) ? body.screenshots : [])
    .filter((s) => s && IMAGE_TYPES.includes(s.type) && typeof s.data === "string")
    .slice(0, 3);

  if (process.env.MOCK_SCRIPTS === "1") {
    send({ status: "Reading the listing…" });
    await new Promise((r) => setTimeout(r, 900));
    send({ status: "Writing your hooks…" });
    await new Promise((r) => setTimeout(r, 900));
    send({ product: { name: MOCK_SCRIPT.product_name, brand: MOCK_SCRIPT.brand, source: "sample" }, script: MOCK_SCRIPT });
    return res.end();
  }

  // Trim in case the key was pasted with a stray space or line break.
  const client = new Anthropic({ apiKey: (process.env.ANTHROPIC_API_KEY || "").trim() });
  try {
    let facts = null;
    let link = null;
    if (rawLink && String(rawLink).trim()) {
      link = await cleanLink(rawLink);
      if (link.error && !screenshots.length) return fail(link.error);
      if (!link.error) {
        send({ status: "Reading the listing…" });
        facts = await readListing(client, link);
      }
    }
    if (!facts && !screenshots.length) {
      return fail(
        rawLink
          ? "That store didn't let us read this listing right now. Add a screenshot of the product page below and try again."
          : "Paste a product link to get started.",
        { needScreenshot: Boolean(rawLink) },
      );
    }

    send({ status: facts ? `Found it: ${facts.full_title.slice(0, 70)}` : "Reading your screenshot…" });
    send({ status: "Writing your hooks…" });

    const content = [
      ...screenshots.map((s) => ({ type: "image", source: { type: "base64", media_type: s.type, data: s.data } })),
      { type: "text", text: scriptPrompt({ facts, style, seconds, notes, include, screenshotOnly: !facts }) },
    ];

    const msg = await client.beta.messages
      .stream({
        model: WRITER_MODEL,
        max_tokens: 32000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: WRITER_EFFORT, format: { type: "json_schema", schema: SCRIPT_SCHEMA } },
        system: SCRIPT_SYSTEM,
        messages: [{ role: "user", content }],
      })
      .finalMessage();

    if (msg.stop_reason === "refusal") return fail("We couldn't write a script for this product. Try a different listing.");
    const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const script = JSON.parse(text);
    send({
      product: { name: facts?.full_title || script.product_name, brand: facts?.brand || script.brand, source: facts?.source || "screenshot", url: link?.url },
      script,
    });
    res.end();
  } catch (err) {
    console.error(err);
    if (err instanceof Anthropic.RateLimitError) return fail("The builder is busy right now. Give it a minute and try again.");
    if (err instanceof Anthropic.AuthenticationError) return fail("The builder isn't set up correctly (API key). Please let the owner know.");
    if (err instanceof Anthropic.APIError) return fail("Something went wrong while writing. Please try again.");
    return fail("Something went wrong. Please try again.");
  }
}
