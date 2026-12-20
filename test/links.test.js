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

// Other stores
import { assertPublic } from "../lib/links.js";
import { parseGeneric } from "../lib/listing.js";
const other = [
  ["https://www.target.com/p/stanley-quencher-40oz/-/A-87654321?preselect=123&clkid=x&utm_source=ig&lnk=snav", "https://www.target.com/p/stanley-quencher-40oz/-/A-87654321?preselect=123&clkid=x&lnk=snav"],
  ["sephora.com/product/glow-serum-P12345?skuId=999&om_mmc=aff&utm_medium=social", "https://sephora.com/product/glow-serum-P12345?skuId=999&om_mmc=aff"],
  ["Look at this! https://brandname.com/products/cozy-robe?variant=4455&fbclid=abc#reviews", "https://brandname.com/products/cozy-robe?variant=4455"],
];
for (const [inp, out] of other) test("store: " + inp.slice(0, 50), () => assert.equal(c(inp)?.url, out));
test("store name", () => assert.equal(c("https://www.target.com/p/x/-/A-1")?.store, "target.com"));
test("homepage rejected", () => assert.equal(c("https://brandname.com/"), null));

test("blocks private addresses", async () => {
  for (const u of ["http://127.0.0.1/x", "http://169.254.169.254/latest", "http://10.0.0.5/a", "http://[::1]/a", "http://localhost/a", "https://shop.com:8443/p", "ftp://shop.com/p", "http://192.168.1.1/p"]) {
    await assert.rejects(assertPublic(new URL(u)), u);
  }
});

test("reads product data from a store page", () => {
  const html = `<html><head><meta property="og:site_name" content="Cozy Co"><script type="application/ld+json">
  {"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":"Product","name":"Cozy Robe","brand":{"@type":"Brand","name":"Cozy Co"},
  "description":"Plush fleece robe with deep pockets. Machine washable. Fits sizes XS–3X."}]}</script></head></html>`;
  const p = parseGeneric(html);
  assert.equal(p.title, "Cozy Robe");
  assert.equal(p.brand, "Cozy Co");
  assert.ok(p.features.includes("Machine washable."));
});
