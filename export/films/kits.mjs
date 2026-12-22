// node films/kits.mjs OUT.json KITS   Says which kit is on show when, in both films, so that the page can set the names itself.
// Beside it goes walk.json: where the walk is on the map, for a plan that follows the film.
// All times are in seconds from the start of the film. A name should change at the middle of a fade.
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { NAMES } from "./names.mjs";
import { PAIRS, PAIR_COUNT, PAIR_FADE, pairFades } from "./pairs.mjs";
import { FADE, FPS, STILL, loadMap, route } from "./path.mjs";

const [out, list] = process.argv.slice(2), { frames, fades } = route(await loadMap());
const s = (frame) => +(frame / FPS).toFixed(3);
const who = (id) => ({ id, name: NAMES[id][0], maker: NAMES[id][1] });
/** start: when the fade into it begins. end: when the fade out of it ends. The first is there from 0, and comes back in the last fade. */
const beats = (sets, ends, fade) => sets.map((set, i) => ({ ...set, start: i ? s(ends[i - 1] - fade) : 0, end: s(ends[i]), fade_out_middle: s(ends[i] - fade / 2) }));
await writeFile(out, `${JSON.stringify({
  note: "Times are in seconds. start: the fade into this kit begins. end: the fade out of it ends. fade_out_middle: change the name to the next kit's here; after the last one, back to the first. stills_at: where in the walk the same-spot pictures stand.",
  one_walk: { files: ["one-walk-wide.mp4", "one-walk-tall.mp4"], seconds: s(frames.length), fade_seconds: s(FADE), stills_at: s(STILL), kits: beats(list.split(",").map(who), fades, FADE) },
  two_and_three_d: { files: ["2d-and-3d-wide.mp4", "2d-and-3d-tall.mp4"], seconds: s(PAIR_COUNT), fade_seconds: s(PAIR_FADE), kits: beats(PAIRS.map(([flat, solid]) => ({ flat: who(flat), solid: who(solid) })), pairFades, PAIR_FADE) },
}, null, 2)}\n`);
const EVERY = 6; // frames
await writeFile(join(dirname(out), "walk.json"), `${JSON.stringify({
  note: `Where the one-walk film is on Dungeon 1, in squares, every ${EVERY} frames. From export/films/path.mjs.`,
  step: EVERY / FPS, at: frames.filter((_, f) => f % EVERY === 0).map(({ x, y }) => [+x.toFixed(2), +y.toFixed(2)]),
})}\n`);
