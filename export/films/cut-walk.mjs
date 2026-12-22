// node films/cut-walk.mjs FRAMES KITS OUT.mp4 [wide|tall]
// Puts the kit labels on the frames of films/walk.mjs, and makes a silent web film and its poster.
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { open } from "./browser.mjs";
import { NAMES } from "./names.mjs";
import { FPS, loadMap, route } from "./path.mjs";
import { CUTS } from "./walk.mjs";

const [src, list, out, cut = "wide"] = process.argv.slice(2);
const kits = list.split(","), { width, height } = CUTS[cut], { frames, cuts } = route(await loadMap());
const work = await mkdtemp(join(tmpdir(), "films-")), unit = cut === "tall" ? 30 : 24, edge = cut === "tall" ? 36 : 32;
const { page, close } = await open("label.html", work, { width, height }, true);
try {
  for (const [i, kit] of kits.entries()) {
    const [name, by] = NAMES[kit];
    await page.evaluate((l) => label(l), { line: "Same map, new kit", name, by: `by ${by}`, at: i, of: kits.length, unit, left: edge, bottom: cut === "tall" ? 110 : edge });
    await page.screenshot({ path: join(work, `${i}.png`), omitBackground: true });
  }
} finally { await close(); }
// The next room fills the picture a moment before the walk steps into it, so its label comes this much sooner.
const EARLY = 10, n = frames.length;
const chain = kits.map((_, i) => {
  const from = cuts[i] - EARLY, to = (cuts[i + 1] ?? n) - EARLY - 1;
  const when = from < 0 ? `between(n,0,${to})+gte(n,${n + from})` : `between(n,${from},${to})`;
  return `[${i ? `v${i}` : "0:v"}][${i + 1}:v]overlay=enable='${when}'[v${i + 1}]`;
}).join(";");
const run = (args) => execFileSync("nice", ["-n", "10", "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
const crf = process.env.CRF ?? "25";
run(["-framerate", String(FPS), "-i", join(src, "f%04d.jpg"), ...kits.flatMap((_, i) => ["-i", join(work, `${i}.png`)]),
  "-filter_complex", chain, "-map", `[v${kits.length}]`, "-an", "-c:v", "libx264", "-preset", process.env.PRESET ?? "slow", "-crf", crf, "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]);
await rm(work, { recursive: true });
console.log(out, (frames.length / FPS).toFixed(1), "s");
