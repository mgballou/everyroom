// Opens a page of this folder in a headless browser, with the folder of exports under /files/. One browser at a time.
import { createReadStream, existsSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png" };

export async function open(name, folder, size, soft = false) {
  const server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(request.url.split("?")[0]));
    const file = path.startsWith("/files/") ? join(resolve(folder), path.slice(7)) : join(HERE, path);
    if (path.includes("..") || !existsSync(file)) return response.writeHead(404).end();
    response.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
    createReadStream(file).pipe(response);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  // WSL gives the graphics card through Mesa's d3d12 driver. FILMS_SOFTWARE=1 draws without a card, about four times slower.
  soft ||= process.env.FILMS_SOFTWARE || !existsSync("/usr/lib/wsl/lib/libd3d12.so");
  const browser = await chromium.launch(soft
    ? { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }
    : { args: ["--use-angle=gl-egl", "--ignore-gpu-blocklist", "--enable-gpu"],
        env: { ...process.env, GALLIUM_DRIVER: "d3d12", MESA_LOADER_DRIVER_OVERRIDE: "d3d12", LD_LIBRARY_PATH: "/usr/lib/wsl/lib" } });
  const page = await browser.newPage({ viewport: size });
  page.setDefaultTimeout(180000);
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/GPU stall/.test(m.text())) console.log(`browser: ${m.text()}`); });
  page.on("pageerror", (e) => console.log(`browser: ${e.message}`));
  await page.goto(`http://127.0.0.1:${server.address().port}/films/${name}`);
  await page.waitForFunction("window.ready");
  return { page, close: async () => { await browser.close(); server.close(); } };
}
