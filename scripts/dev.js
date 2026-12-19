// Local preview: `npm run dev` (add MOCK_SCRIPTS=1 to skip real API calls).
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import handler from "../api/generate.js";
const TYPES = { ".html": "text/html", ".webp": "image/webp", ".js": "text/javascript", ".css": "text/css" };
http.createServer(async (req, res) => {
  if (req.url.startsWith("/api/generate")) {
    let raw = ""; for await (const c of req) raw += c;
    req.body = raw ? JSON.parse(raw) : {};
    res.status = (n) => { res.statusCode = n; return res; };
    res.json = (o) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
    return handler(req, res);
  }
  const path = req.url === "/" ? "/index.html" : req.url.split("?")[0];
  try {
    const body = await readFile(join("public", path.replace(/\.\./g, "")));
    res.writeHead(200, { "content-type": TYPES[extname(path)] || "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end("Not found"); }
}).listen(process.env.PORT || 3000, () => console.log("http://localhost:" + (process.env.PORT || 3000)));
