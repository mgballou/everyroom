// node check/walk.mjs DIR OUTDIR [max frames]: renders an eye-level walk through mine-4.glb, one JPEG a frame, and path.json.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { open } from "./browser.mjs";
const [dir, out, most] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const map = JSON.parse(await readFile(dir + "/mine-north-4.json", "utf8"));
const s = 2, W = 1280, H = 720, fps = 30, speed = 3.2, eyeY = 1.55, ahead = 3.0;
const way = [[28.5, 37.6], [28.0, 34], [28.0, 29.5], [30.0, 25.5], [30.0, 18.5], [28, 16], [21, 16], [16.5, 15.6], [14, 12.5], [14, 6], [14, 2.4]];
// Sample the line every 0.02 squares, then smooth it.
let pts = [];
for (let i = 0; i + 1 < way.length; i++) {
  const [a, b] = [way[i], way[i + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02);
  for (let k = 0; k < n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
}
pts.push(way.at(-1));
const R = 60;
pts = pts.map((_, i) => { let x = 0, y = 0, c = 0; for (let j = Math.max(0, i - R); j <= Math.min(pts.length - 1, i + R); j++) { x += pts[j][0]; y += pts[j][1]; c++; } return [x / c, y / c]; });
const at = (d) => { const i = Math.min(pts.length - 1, Math.max(0, Math.round(d / 0.02))); return pts[i]; };
const total = (pts.length - 1) * 0.02, frames = [];
const hold = fps; // a second still at each end
const moving = Math.round(total / speed * fps);
for (let f = 0; f < hold + moving + hold; f++) {
  const d = Math.min(total, Math.max(0, (f - hold) / moving * total));
  const p = at(d);
  let q = at(d + ahead);
  if (d + ahead > total) { const e = at(total), e0 = at(total - 0.5); const k = (d + ahead - total) / 0.5; q = [e[0] + (e[0] - e0[0]) * k, e[1] + (e[1] - e0[1]) * k]; }
  frames.push({ x: p[0], y: p[1], heading: Math.atan2(q[0] - p[0], -(q[1] - p[1])) * 180 / Math.PI, look: q });
}
await writeFile(out + "/path.json", JSON.stringify({ fps, frames }));
const { page, close } = await open("three.html", dir, { width: W, height: H });
await page.evaluate(() => load("/files/mine-4.glb", "#17141c"));
await page.evaluate(([w, h, W, H]) => { prep([w, h], W, H, 70); mood("#2b2838", 14, 60); }, [map.width * s, map.height * s, W, H]);
const n = Math.min(frames.length, Number(most ?? Infinity)), t0 = Date.now();
for (let f = 0; f < n; f++) {
  const { x, y, look } = frames[f];
  await page.evaluate(([p, l]) => eye(p, l), [[x * s, eyeY, y * s], [look[0] * s, eyeY - 0.25, look[1] * s]]);
  await page.screenshot({ path: `${out}/f${String(f).padStart(4, "0")}.jpg`, type: "jpeg", quality: 92 });
  if (f % 60 === 0) console.log(f, "of", n, ((Date.now() - t0) / (f + 1)).toFixed(0), "ms a frame");
}
console.log("frames", frames.length, "seconds", (frames.length / fps).toFixed(1));
await close();
