// Serves out/hero-dist on all interfaces. Packs text as it goes out, and keeps the packed copy.
//   node site-hero/serve.mjs [port] [folder] [address to listen on] [folder for what ?measure sends]
// Without the last one it takes nothing in. With it, a page built with --measure leaves one file for each visit there.
import { createServer } from "node:http";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const [, , PORT = "8788", folder, host, phone] = process.argv;
const DIST = resolve(folder ?? join(dirname(fileURLToPath(import.meta.url)), "..", "out", "hero-dist"));
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".png": "image/png",
  ".jpg": "image/jpeg", ".mp4": "video/mp4", ".zip": "application/zip", ".glb": "model/gltf-binary", ".woff2": "font/woff2", ".bin": "application/octet-stream", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8",
};
const packed = new Map();

/** What may be kept of a report: these numbers and names, each checked. Not the address it came from, nor the browser's name. */
function kept(report) {
  const number = (v) => (Number.isFinite(v) ? v : 0), numbers = (list, most) => (Array.isArray(list) ? list.slice(0, most).map(number) : []);
  const word = (v) => String(v ?? "").replace(/[^\w ,.()\/:-]/g, "").slice(0, 120), rows = (list, most, keys) => (Array.isArray(list) ? list.slice(0, most) : []).map((row) => Object.fromEntries(keys.map((key) => [key, key === "name" || key === "part" ? word(row?.[key]) : number(row?.[key])])));
  return {
    seconds: number(report.seconds), screen: numbers(report.screen, 3), canvas: numbers(report.canvas, 2), chip: word(report.chip), textures: number(report.textures), resizes: number(report.resizes),
    parts: rows(report.parts, 12, ["name", "frames", "p50", "p95", "p99", "worst", "late", "draws", "shadows", "triangles"]),
    stalls: rows(report.stalls, 80, ["at", "ms", "part", "shaders", "pictures", "resizes"]), pace: numbers(report.pace, 600),
  };
}
function take(request, response) {
  const say = (code) => response.writeHead(code, { "content-type": "text/plain" }).end();
  // Only from the page itself.
  if (request.headers.origin && new URL(request.headers.origin).host !== request.headers.host) return say(403);
  let text = "";
  request.setEncoding("utf8").on("data", (part) => { text += part; if (text.length > 65536) request.destroy(); }).on("end", () => {
    try {
      const report = JSON.parse(text), file = `${report.run}.json`;
      if (!/^[a-z0-9]{6}$/.test(report.run)) return say(400);
      mkdirSync(phone, { recursive: true });
      const there = readdirSync(phone);
      if (there.length >= 200 && !there.includes(file)) return say(507);
      writeFileSync(join(phone, file), `${JSON.stringify(kept(report), undefined, 1)}\n`);
      say(204);
    } catch { say(400); }
  });
}

createServer((request, response) => {
  try {
    if (phone && request.method === "POST" && request.url === "/measure") return void take(request, response);
    const path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname)), file = join(DIST, path === "/" ? "index.html" : path);
    if (!file.startsWith(DIST + sep)) throw new Error("Outside.");
    const { mtimeMs } = statSync(file), type = TYPES[extname(file)] ?? "application/octet-stream";
    const accepts = request.headers["accept-encoding"] ?? "", way = /\.(png|jpg|mp4|zip|woff2)$/.test(file) ? "" : /\bbr\b/.test(accepts) ? "br" : /\bgzip\b/.test(accepts) ? "gzip" : "";
    const etag = `"${Math.round(mtimeMs)}-${way}"`, head = { "content-type": type, "cache-control": "no-cache", etag, vary: "accept-encoding", ...(way && { "content-encoding": way }) };
    if (request.headers["if-none-match"] === etag) return void response.writeHead(304, head).end();
    // Safari plays a film only from a server that gives it in parts.
    if (type === "video/mp4") {
      const bytes = readFileSync(file), [, from, to] = request.headers.range?.match(/^bytes=(\d*)-(\d*)$/) ?? [];
      const first = from ? +from : to ? Math.max(0, bytes.length - to) : 0, last = Math.min(bytes.length - 1, from && to ? +to : Infinity), part = bytes.subarray(first, last + 1);
      if (first > last) return void response.writeHead(416, { "content-range": `bytes */${bytes.length}` }).end();
      response.writeHead(request.headers.range ? 206 : 200, { ...head, "accept-ranges": "bytes", "content-length": part.length, ...(request.headers.range && { "content-range": `bytes ${first}-${last}/${bytes.length}` }) });
      return void response.end(request.method === "HEAD" ? undefined : part);
    }
    const key = `${file} ${etag}`;
    if (!packed.has(key)) {
      const bytes = readFileSync(file);
      packed.set(key, way === "br" ? brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) : way ? gzipSync(bytes) : bytes);
    }
    response.writeHead(200, { ...head, "content-length": packed.get(key).length }).end(request.method === "HEAD" ? undefined : packed.get(key));
  } catch {
    response.writeHead(404, { "content-type": "text/plain" }).end("Not found");
  }
}).listen(+PORT, host ?? "0.0.0.0", () => console.log(`http://localhost:${PORT}`));
