import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "file://export/node_modules/playwright-core/index.mjs";

const HERE = dirname(fileURLToPath(new URL(".", import.meta.url)));
const SITE_DIR = dirname(fileURLToPath(import.meta.url));
const WORKTREE = resolve(SITE_DIR, "..");
const DIST = join(WORKTREE, "out", "site-dist");
const PREVIEW_DIR = resolve(WORKTREE, "..", "..", "site-preview");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".glb": "model/gltf-binary",
  ".mp4": "video/mp4",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

mkdirSync(PREVIEW_DIR, { recursive: true });

const server = createServer((req, res) => {
  const urlPath = normalize(decodeURIComponent(req.url.split("?")[0]));
  const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const file = join(DIST, rel);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404).end("Not found");
    return;
  }
  const size = statSync(file).size;
  const type = MIME[extname(file).toLowerCase()] ?? "application/octet-stream";
  const range = req.headers.range;
  if (range && range.startsWith("bytes=")) {
    const [s, e] = range.slice(6).split("-");
    const start = Number(s) || 0;
    const end = e ? Math.min(Number(e), size - 1) : size - 1;
    res.writeHead(206, {
      "content-type": type,
      "accept-ranges": "bytes",
      "content-range": `bytes ${start}-${end}/${size}`,
      "content-length": end - start + 1,
    });
    createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { "content-type": type, "accept-ranges": "bytes", "content-length": size });
  createReadStream(file).pipe(res);
});

await new Promise((done) => server.listen(0, "127.0.0.1", done));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});

const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 840 } });
  page.setDefaultTimeout(60000);
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("requestfailed", (req) => errors.push(`requestfailed: ${req.url()} (${req.failure()?.errorText})`));
  page.on("response", (res) => {
    if (res.status() >= 400) errors.push(`http ${res.status()}: ${res.url()}`);
  });

  await page.goto(baseUrl, { waitUntil: "load" });
  await page.waitForFunction(() => window.siteReady === true && window.lastMeshCount > 0);
  const initialMeshes = await page.evaluate(() => window.lastMeshCount);
  console.log(`Initial mine-north-4 (kaykit-dungeon) lastMeshCount=${initialMeshes}`);

  // Seek hero film to mid-3D-tilt frame (t=5.5s) if video codec is active, with 1.5s timeout guard
  await page.evaluate(async () => {
    const v = document.getElementById("hero-video-film");
    if (v && v.readyState >= 1) {
      v.pause();
      v.currentTime = 5.5;
      await Promise.race([
        new Promise((r) => v.addEventListener("seeked", r, { once: true })),
        new Promise((r) => setTimeout(r, 1500)),
      ]);
    }
  });
  await page.waitForTimeout(200);

  await page.screenshot({ path: join(PREVIEW_DIR, "blueprint-elevated-desktop-top.png") });
  await page.screenshot({ path: join(PREVIEW_DIR, "blueprint-elevated-desktop-full.png"), fullPage: true });

  // Switch to dungeon + seed 1 + Kenney Space Station
  await page.click('#order-chips [data-order="dungeon"]');
  await page.click('#seed-chips [data-seed="1"]');
  await page.click('#kit-chips [data-kit="kenney-space"]');
  await page.waitForFunction(
    () =>
      window.siteReady === true &&
      window.lastMeshCount > 0 &&
      document.getElementById("plan-meta")?.textContent === "DUNGEON #1"
  );
  await page.waitForTimeout(250);
  const spaceMeshes = await page.evaluate(() => window.lastMeshCount);
  console.log(`Switched dungeon-1 (kenney-space) lastMeshCount=${spaceMeshes}`);

  const seedSection = page.locator("#try-a-seed");
  await seedSection.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await seedSection.screenshot({ path: join(PREVIEW_DIR, "blueprint-elevated-seed-space.png") });
  await page.close();

  // Phone viewport check
  const phonePage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  phonePage.setDefaultTimeout(60000);
  phonePage.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`phone console.error: ${msg.text()}`);
  });
  phonePage.on("pageerror", (err) => errors.push(`phone pageerror: ${err.message}`));
  phonePage.on("response", (res) => {
    if (res.status() >= 400) errors.push(`phone http ${res.status()}: ${res.url()}`);
  });

  await phonePage.goto(baseUrl, { waitUntil: "load" });
  await phonePage.waitForFunction(() => window.siteReady === true && window.lastMeshCount > 0);
  await phonePage.evaluate(async () => {
    const v = document.getElementById("hero-video-film");
    if (v && v.readyState >= 1) {
      v.pause();
      v.currentTime = 5.5;
      await Promise.race([
        new Promise((r) => v.addEventListener("seeked", r, { once: true })),
        new Promise((r) => setTimeout(r, 1500)),
      ]);
    }
  });
  await phonePage.waitForTimeout(200);
  const phoneOverflow = await phonePage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log(`Phone horizontal overflow: ${phoneOverflow}`);
  await phonePage.screenshot({ path: join(PREVIEW_DIR, "blueprint-elevated-phone-top.png") });
  await phonePage.screenshot({ path: join(PREVIEW_DIR, "blueprint-elevated-phone-full.png"), fullPage: true });
  await phonePage.close();

  console.log(`Errors count: ${errors.length}`);
  if (errors.length) {
    for (const e of errors) console.error(e);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  server.close();
}
