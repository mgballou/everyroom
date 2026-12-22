// Serves this folder and one folder of exports to a headless browser, so that the checks run where a web page would.
import { createReadStream, existsSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png" };

/** Opens check/PAGE, with the files of `folder` under /files/. Gives the page and a way to close it. */
export async function open(pageName, folder, size) {
  const server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(request.url.split("?")[0]));
    const file = path.startsWith("/files/") ? join(resolve(folder), path.slice(7)) : join(HERE, path);
    if (path.includes("..") || !existsSync(file)) return response.writeHead(404).end();
    response.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
    createReadStream(file).pipe(response);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage({ viewport: size });
  page.setDefaultTimeout(180000);
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/GPU stall/.test(m.text())) console.log(`browser: ${m.text()}`); });
  page.on("pageerror", (e) => console.log(`browser: ${e.message}`));
  await page.goto(`http://127.0.0.1:${server.address().port}/check/${pageName}`);
  await page.waitForFunction("window.ready");
  return { page, close: async () => { await browser.close(); server.close(); } };
}
