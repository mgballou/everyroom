// node films/kits.mjs OUT.json KITS   Says which kit is on show when, in both films, so that the page can set the names itself.
// All times are in seconds from the start of the film. A name should change at the middle of a fade.
import { writeFile } from "node:fs/promises";
import { NAMES } from "./names.mjs";
import { PAIRS, PAIR_COUNT, PAIR_FADE, pairFades } from "./pairs.mjs";
import { FADE, FPS, loadMap, route } from "./path.mjs";

const [out, list] = process.argv.slice(2), { frames, fades } = route(await loadMap());
const s = (frame) => +(frame / FPS).toFixed(3);
const who = (id) => ({ id, name: NAMES[id][0], maker: NAMES[id][1] });
/** start: when the fade into it begins. end: when the fade out of it ends. The first is there from 0, and comes back in the last fade. */
const beats = (sets, ends, fade) => sets.map((set, i) => ({ ...set, start: i ? s(ends[i - 1] - fade) : 0, end: s(ends[i]), fade_out_middle: s(ends[i] - fade / 2) }));
await writeFile(out, `${JSON.stringify({
  note: "Times are in seconds. start: the fade into this kit begins. end: the fade out of it ends. fade_out_middle: change the name to the next kit's here; after the last one, back to the first.",
  one_walk: { files: ["one-walk-wide.mp4", "one-walk-tall.mp4"], seconds: s(frames.length), fade_seconds: s(FADE), kits: beats(list.split(",").map(who), fades, FADE) },
  two_and_three_d: { files: ["2d-and-3d-wide.mp4", "2d-and-3d-tall.mp4"], seconds: s(PAIR_COUNT), fade_seconds: s(PAIR_FADE), kits: beats(PAIRS.map(([flat, solid]) => ({ flat: who(flat), solid: who(solid) })), pairFades, PAIR_FADE) },
}, null, 2)}\n`);
