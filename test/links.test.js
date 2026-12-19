import assert from "node:assert/strict";
import { test } from "node:test";
import { extractUrl, canonical } from "../lib/links.js";
const c = (s) => canonical(extractUrl(s));
const cases = [
  ["https://www.amazon.com/Hydro-Flask-Wide-Mouth-Bottle/dp/B083GBNQ5B/ref=sr_1_3?crid=2X&keywords=bottle&qid=1&sprefix=bot&sr=8-3&th=1", "https://www.amazon.com/dp/B083GBNQ5B"],
  ["amazon.com/dp/B083GBNQ5B?psc=1", "https://www.amazon.com/dp/B083GBNQ5B"],
  ["www.amazon.com/gp/product/B083GBNQ5B/ref=ppx_yo_dt_b", "https://www.amazon.com/dp/B083GBNQ5B"],
  ["Check out this deal on Amazon! Hydro Flask Bottle https://www.amazon.com/dp/B083GBNQ5B?ref_=cm_sw_r_cp_ud_dp_X", "https://www.amazon.com/dp/B083GBNQ5B"],
  ["https://www.amazon.com/gp/aw/d/B083GBNQ5B/?_encoding=UTF8&pd_rd_plhdr=t", "https://www.amazon.com/dp/B083GBNQ5B"],
  ["https://www.amazon.ca/Some-Thing/dp/b083gbnq5b", "https://www.amazon.ca/dp/B083GBNQ5B"],
  ["https://www.walmart.com/ip/Wonder-Nation-Toddler-Boots/123456789?athbdg=L1600&from=/search&classType=VARIANT&wmlspartner=xyz", "https://www.walmart.com/ip/Wonder-Nation-Toddler-Boots/123456789"],
  ["walmart.com/ip/987654321", "https://www.walmart.com/ip/987654321"],
  ["https://www.walmart.com/ip/Thing/5226112?sid=abc.", "https://www.walmart.com/ip/Thing/5226112"],
];
for (const [inp, out] of cases) test(inp.slice(0, 60), () => assert.equal(c(inp)?.url, out));
test("non-product", () => assert.equal(c("https://www.amazon.com/s?k=boots"), null));
test("no link", () => assert.equal(extractUrl("hello there"), null));
test("short link detected", () => assert.equal(extractUrl("a.co/d/abc123").hostname, "a.co"));
