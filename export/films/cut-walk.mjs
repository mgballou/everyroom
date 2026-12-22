// node films/cut-walk.mjs WALKS KITS OUT.mp4 POSTER.jpg [wide|tall]
// Edits between whole walks on one running timeline. WALKS holds KIT-wide.mp4 or KIT-tall.mp4 from films/walk.mjs. At each
// change, frame N of one kit's walk blends with frame N of the next one's, so the camera never stops, jumps or repeats.
// KITS names one kit for each beat. A kit may come more than once. The end fades into the beginning, so the film loops.
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { open } from "./browser.mjs";
import { NAMES } from "./names.mjs";
import { FADE, FPS, RING, loadMap, route } from "./path.mjs";
import { CUTS } from "./walk.mjs";

const [walks, list, out, poster, cut = "wide"] = process.argv.slice(2);
const kits = list.split(","), { width, height } = CUTS[cut], { frames, fades } = route(await loadMap());
if (kits.length !== RING.length) throw new Error(`Name ${RING.length} kits, one for each beat.`);
const work = await mkdtemp(join(tmpdir(), "films-")), unit = cut === "tall" ? 40 : 30, edge = cut === "tall" ? 36 : 32;
const { page, close } = await open("label.html", work, { width, height }, true);
try {
  for (const [i, kit] of kits.entries()) {
    const [name, by] = NAMES[kit];
    await page.evaluate((l) => label(l), { line: "Same map, new kit", name, by: `by ${by}`, at: i, of: kits.length, unit, width: 12.5, left: edge, bottom: cut === "tall" ? 110 : edge });
    await page.screenshot({ path: join(work, `${i}.png`), omitBackground: true });
  }
} finally { await close(); }
// A take is a kit's own frames from the start of the fade into it to the end of the fade out of it. The first kit has two.
const takes = [...kits.map((_, i) => ({ i, from: i ? fades[i - 1] - FADE : 0, to: fades[i] })), { i: 0, from: frames.length - FADE, to: frames.length }];
const clean = `settb=1/${FPS},setpts=N,fps=${FPS}`;
const chain = takes.map(({ from, to }, t) => `[${t}:v]trim=start_frame=${from}:end_frame=${to},setpts=PTS-STARTPTS,${clean}[s${t}]`);
takes.slice(1).forEach(({ from }, t) =>
  chain.push(`[${t ? `x${t}` : "s0"}][s${t + 1}]xfade=transition=fade:duration=${FADE / FPS}:offset=${from / FPS}[x${t + 1}]`));
// Two names blended can't be read, so the label changes at once, halfway through the fade.
const swap = fades.map((end) => end - FADE / 2), n = takes.length;
kits.forEach((_, i) => {
  const when = i ? `between(n,${swap[i - 1]},${swap[i] - 1})` : `lt(n,${swap[0]})+gte(n,${swap.at(-1)})`;
  chain.push(`[${i ? `y${i}` : `x${n - 1}`}][${n + i}:v]overlay=enable='${when}'[y${i + 1}]`);
});
const run = (args) => execFileSync("nice", ["-n", "10", "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
run([...takes.flatMap(({ i }) => ["-i", join(walks, `${kits[i]}-${cut}.mp4`)]), ...kits.flatMap((_, i) => ["-i", join(work, `${i}.png`)]),
  "-filter_complex", chain.join(";"), "-map", `[y${kits.length}]`, "-an", "-c:v", "libx264", "-preset", process.env.PRESET ?? "medium", "-crf", process.env.CRF ?? (cut === "tall" ? "27" : "25"),
  "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]);
run(["-i", out, "-frames:v", "1", "-q:v", "3", poster]);
await rm(work, { recursive: true });
console.log(out, (frames.length / FPS).toFixed(1), "s; fades end at", fades.join(", "));
