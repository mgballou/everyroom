// node films/cut-walk.mjs WALKS KITS OUT.mp4 POSTER.jpg [wide|tall]
// Edits between whole walks on one running timeline. WALKS holds KIT-wide.mp4 or KIT-tall.mp4 from films/walk.mjs. At each
// change, frame N of one kit's walk blends with frame N of the next one's, so the camera never stops, jumps or repeats.
// KITS names one kit for each beat. A kit may come more than once. The end fades into the beginning, so the film loops.
// No name is drawn on the film. kits.json, from films/kits.mjs, says which kit is on show when.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { FADE, FPS, RING, loadMap, route } from "./path.mjs";

const [walks, list, out, poster, cut = "wide"] = process.argv.slice(2);
const kits = list.split(","), { frames, fades } = route(await loadMap());
if (kits.length !== RING.length) throw new Error(`Name ${RING.length} kits, one for each beat.`);
// A walk that broke off partway still plays, and would leave the film with frozen frames.
for (const kit of kits) {
  const found = +execFileSync("ffprobe", ["-v", "error", "-count_packets", "-select_streams", "v", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", join(walks, `${kit}-${cut}.mp4`)]);
  if (found !== frames.length) throw new Error(`The walk in ${kit} has ${found} frames, not ${frames.length}. Film it again.`);
}
// A take is a kit's own frames from the start of the fade into it to the end of the fade out of it. The first kit has two.
const takes = [...kits.map((_, i) => ({ i, from: i ? fades[i - 1] - FADE : 0, to: fades[i] })), { i: 0, from: frames.length - FADE, to: frames.length }];
const clean = `settb=1/${FPS},setpts=N,fps=${FPS}`;
const chain = takes.map(({ from, to }, t) => `[${t}:v]trim=start_frame=${from}:end_frame=${to},setpts=PTS-STARTPTS,${clean}[s${t}]`);
takes.slice(1).forEach(({ from }, t) =>
  chain.push(`[${t ? `x${t}` : "s0"}][s${t + 1}]xfade=transition=fade:duration=${FADE / FPS}:offset=${from / FPS}[x${t + 1}]`));
const run = (args) => execFileSync("nice", ["-n", "10", "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
run([...takes.flatMap(({ i }) => ["-i", join(walks, `${kits[i]}-${cut}.mp4`)]),
  "-filter_complex", chain.join(";"), "-map", `[x${takes.length - 1}]`, "-an", "-c:v", "libx264", "-preset", process.env.PRESET ?? "medium", "-crf", process.env.CRF ?? (cut === "tall" ? "27" : "25"),
  "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]);
run(["-i", out, "-frames:v", "1", "-q:v", "3", poster]);
console.log(out, (frames.length / FPS).toFixed(1), "s; fades end at", fades.join(", "));
