// Serves out/hero-dist on all interfaces. Packs text as it goes out, and keeps the packed copy.
//   node site-hero/serve.mjs [port] [folder] [address to listen on]
import { createServer } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const [, , PORT = "8788", folder, host] = process.argv;
const DIST = resolve(folder ?? join(dirname(fileURLToPath(import.meta.url)), "..", "out", "hero-dist"));
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".png": "image/png",
  ".jpg": "image/jpeg", ".mp4": "video/mp4", ".zip": "application/zip", ".glb": "model/gltf-binary", ".woff2": "font/woff2", ".bin": "application/octet-stream", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8",
};
const packed = new Map();

createServer((request, response) => {
  try {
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
