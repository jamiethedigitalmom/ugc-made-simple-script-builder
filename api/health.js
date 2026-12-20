// GET /api/health: setup check for the owner. Never shows the key itself.
import Anthropic from "@anthropic-ai/sdk";
import { limitStorage, LIMIT_PER_DAY } from "../lib/limit.js";

export default async function handler(req, res) {
  const raw = process.env.ANTHROPIC_API_KEY;
  const key = (raw || "").trim();
  const report = {
    key_found: Boolean(key),
    key_length: key.length,
    key_type: key ? key.split("-").slice(0, 3).join("-") : "none",
    had_extra_spaces: Boolean(raw) && raw !== key,
    api_check: "not run",
    daily_limit: `${LIMIT_PER_DAY} per person, stored in ${limitStorage === "redis" ? "the database (airtight)" : "memory (can reset)"}`,
  };
  if (key) {
    try {
      await new Anthropic({ apiKey: key }).models.retrieve("claude-sonnet-5-5");
      report.api_check = "ok: the key works";
    } catch (err) {
      report.api_check =
        err instanceof Anthropic.APIError ? `failed (${err.status}): ${err.error?.error?.message || err.message}` : `failed: ${err.message}`;
    }
  }
  res.setHeader("cache-control", "no-store");
  res.status(200).json(report);
}
