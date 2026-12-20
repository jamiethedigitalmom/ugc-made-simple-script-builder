// Daily script limit per visitor (by internet address).
// With an Upstash Redis database connected in Vercel, the count is stored
// there, so it survives restarts and is shared by every copy of the site.
// Without one, it falls back to a memory count that can reset.

export const LIMIT_PER_DAY = Number(process.env.SCRIPTS_PER_DAY || 20);
const DAY_SECONDS = 24 * 3600;

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const limitStorage = REDIS_URL && REDIS_TOKEN ? "redis" : "memory";

const memory = new Map();
function memoryCount(id) {
  const now = Date.now();
  const list = (memory.get(id) || []).filter((t) => now - t < DAY_SECONDS * 1000);
  list.push(now);
  memory.set(id, list);
  return list.length;
}

// One counter per visitor, starting at their first script and clearing 24 hours later.
async function redisCount(id) {
  const key = `ugc:scripts:${id}`;
  const res = await fetch(`${REDIS_URL.replace(/\/$/, "")}/pipeline`, {
    method: "POST",
    headers: { authorization: `Bearer ${REDIS_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify([["INCR", key], ["EXPIRE", key, DAY_SECONDS, "NX"]]),
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`Redis ${res.status}`);
  const [incr] = await res.json();
  if (incr.error) throw new Error(incr.error);
  return Number(incr.result);
}

// Counts this attempt and returns true if the visitor is over the limit.
export async function overDailyLimit(id) {
  if (limitStorage === "redis") {
    try {
      return (await redisCount(id)) > LIMIT_PER_DAY;
    } catch (err) {
      // If the database is briefly unreachable, don't lock out paying buyers.
      console.error("Daily limit check failed, using memory count:", err.message);
    }
  }
  return memoryCount(id) > LIMIT_PER_DAY;
}
