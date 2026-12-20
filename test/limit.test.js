import assert from "node:assert/strict";
import { test } from "node:test";
import http from "node:http";

test("daily limit counts through Redis and blocks after 20", async () => {
  const store = new Map();
  const ttl = new Map();
  const server = http.createServer(async (req, res) => {
    let raw = ""; for await (const c of req) raw += c;
    assert.equal(req.headers.authorization, "Bearer t0k");
    const out = JSON.parse(raw).map(([cmd, key, secs, flag]) => {
      if (cmd === "INCR") { store.set(key, (store.get(key) || 0) + 1); return { result: store.get(key) }; }
      if (cmd === "EXPIRE") { if (flag === "NX" && ttl.has(key)) return { result: 0 }; ttl.set(key, secs); return { result: 1 }; }
    });
    res.end(JSON.stringify(out));
  }).listen(0);
  process.env.KV_REST_API_URL = `http://localhost:${server.address().port}/`;
  process.env.KV_REST_API_TOKEN = "t0k";
  const { overDailyLimit, limitStorage } = await import("../lib/limit.js?redis");
  assert.equal(limitStorage, "redis");
  for (let i = 1; i <= 20; i++) assert.equal(await overDailyLimit("1.2.3.4"), false, `script ${i}`);
  assert.equal(await overDailyLimit("1.2.3.4"), true, "script 21 blocked");
  assert.equal(await overDailyLimit("5.6.7.8"), false, "other person unaffected");
  assert.equal(ttl.get("ugc:scripts:1.2.3.4"), 86400);
  server.close();
});
