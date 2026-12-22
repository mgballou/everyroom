import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "file://export/node_modules/playwright-core/index.mjs";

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

async function seekHero(page) {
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
  await page.waitForTimeout(150);
}

async function auditLayout(page, label) {
  return page.evaluate((lbl) => {
    const vw = window.innerWidth;
    const overflow = document.documentElement.scrollWidth > vw;
    const text = document.body.innerText;
    const provedCount = (text.match(/\b(un)?proved\b/gi) || []).length;
    const smallTargets = [];
    for (const el of document.querySelectorAll("a, button")) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.height < 43.5) {
        smallTargets.push(`${el.tagName} "${el.textContent.trim().slice(0, 24)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    }
    const heroVideo = document.getElementById("hero-video-film");
    const hvRect = heroVideo ? heroVideo.getBoundingClientRect() : null;
    const edgeNotes = [];
    for (const note of document.querySelectorAll(".margin-note")) {
      if (getComputedStyle(note).display === "none") continue;
      const r = note.getBoundingClientRect();
      edgeNotes.push({ cls: note.className, left: Math.round(r.left), right: Math.round(r.right), clipped: r.left < 0 || r.right > vw });
    }
    return {
      label: lbl,
      vw,
      overflow,
      provedCount,
      smallTargetCount: smallTargets.length,
      smallTargets: smallTargets.slice(0, 8),
      heroVideoTop: hvRect ? Math.round(hvRect.top) : null,
      edgeNotes,
    };
  }, label);
}

const errors = [];
try {
  // 1. Laptop 1366 x 768
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.setDefaultTimeout(60000);
  page.on("console", (m) => { if (m.type() === "error") errors.push(`laptop console: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`laptop pageerror: ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`laptop http ${r.status()}: ${r.url()}`); });

  await page.goto(baseUrl, { waitUntil: "load" });
  await page.waitForFunction(() => window.siteReady === true && window.lastMeshCount > 0);
  await seekHero(page);

  const laptopAudit = await auditLayout(page, "laptop-1366");
  console.log("AUDIT laptop:", JSON.stringify(laptopAudit));
  console.log(`Initial mine-north-4 lastMeshCount=${await page.evaluate(() => window.lastMeshCount)}`);

  await page.screenshot({ path: join(PREVIEW_DIR, "laptop-1366-top.png") });
  await page.screenshot({ path: join(PREVIEW_DIR, "laptop-1366-full.png"), fullPage: true });

  // Switch seed to dungeon-1 Space Station
  await page.click('#order-chips [data-order="dungeon"]');
  await page.click('#seed-chips [data-seed="1"]');
  await page.click('#kit-chips [data-kit="kenney-space"]');
  await page.waitForFunction(
    () => window.siteReady === true && document.getElementById("plan-meta")?.textContent === "Dungeon #1"
  );
  await page.waitForTimeout(200);
  await page.locator("#try-a-seed").scrollIntoViewIfNeeded();
  await page.waitForTimeout(100);
  await page.locator("#try-a-seed").screenshot({ path: join(PREVIEW_DIR, "laptop-1366-seed-space.png") });
  await page.close();

  // 2. Phone 390 x 760
  const phone = await browser.newPage({ viewport: { width: 390, height: 760 } });
  phone.setDefaultTimeout(60000);
  phone.on("console", (m) => { if (m.type() === "error") errors.push(`phone console: ${m.text()}`); });
  phone.on("pageerror", (e) => errors.push(`phone pageerror: ${e.message}`));
  phone.on("response", (r) => { if (r.status() >= 400) errors.push(`phone http ${r.status()}: ${r.url()}`); });

  await phone.goto(baseUrl, { waitUntil: "load" });
  await phone.waitForFunction(() => window.siteReady === true && window.lastMeshCount > 0);
  await seekHero(phone);

  const phoneAudit = await auditLayout(phone, "phone-390");
  console.log("AUDIT phone:", JSON.stringify(phoneAudit));

  await phone.screenshot({ path: join(PREVIEW_DIR, "phone-390-top.png") });
  await phone.locator("#one-layout").scrollIntoViewIfNeeded();
  await phone.waitForTimeout(100);
  await phone.screenshot({ path: join(PREVIEW_DIR, "phone-390-looks.png") });
  await phone.locator("#try-a-seed").scrollIntoViewIfNeeded();
  await phone.waitForTimeout(100);
  await phone.screenshot({ path: join(PREVIEW_DIR, "phone-390-seed.png") });
  await phone.locator(".canvas-3d-box").scrollIntoViewIfNeeded();
  await phone.waitForTimeout(100);
  await phone.screenshot({ path: join(PREVIEW_DIR, "phone-390-seed-3d.png") });
  await phone.locator("#promises").scrollIntoViewIfNeeded();
  await phone.waitForTimeout(100);
  await phone.screenshot({ path: join(PREVIEW_DIR, "phone-390-promises.png") });
  await phone.locator("#for-agents").scrollIntoViewIfNeeded();
  await phone.waitForTimeout(100);
  await phone.screenshot({ path: join(PREVIEW_DIR, "phone-390-agents-get.png") });
  await phone.close();

  console.log(`Errors count: ${errors.length}`);
  if (errors.length) {
    for (const e of errors) console.error(e);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  server.close();
}
