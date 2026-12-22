// The one walk that every film and still uses: a closed ring through four rooms of Dungeon 1, at one speed.
// Frame N is the same spot, facing the same way, whichever kit is on show. All lengths are in squares.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dressingSpots } from "../src/dressing.js";
import { jobSpots, readMap, squaresOf } from "../src/map.js";

export const FPS = 30;
export const STILL = 135; // the frame that shows the same spot in each kit
export const FADE = 16; // frames in a crossfade
/** How the camera is held in each cut. lens: the upright angle of view. up: the eye's height in meters. dip: how far it looks down. */
export const VIEW = { wide: { lens: 62, up: 1.6, dip: 5 }, tall: { lens: 82, up: 1.6, dip: 14 } };

export const loadMap = async (path = fileURLToPath(new URL("../test/maps/dungeon-1.json", import.meta.url))) =>
  JSON.parse(await readFile(path, "utf8"));

/** The same ring as a drafter would draw it: straight lines down the middle of each hallway. */
const DRAWN = [[18.5, 21.5], [18.5, 31.5], [44.5, 31.5], [44.5, 22.5], [30.5, 22.5], [30.5, 21.5]];
/** Spots along the drawn way, evenly spaced, `count` in all. It must stay on floor, clear of all that stands there. */
export function drawnWay(json, count) {
  const map = readMap(json), legs = DRAWN.map((a, i) => { const b = DRAWN[(i + 1) % DRAWN.length]; return { a, b, long: Math.hypot(b[0] - a[0], b[1] - a[1]) }; });
  const total = legs.reduce((sum, { long }) => sum + long, 0), things = [...jobSpots(map), ...dressingSpots(map, { beside_walls: { share: 0.55 } }).beside];
  return Array.from({ length: count }, (_, i) => {
    let d = (i / count) * total, leg = 0;
    while (d > legs[leg].long) d -= legs[leg++].long;
    const { a, b, long } = legs[leg], [x, y] = [a[0] + ((b[0] - a[0]) * d) / long, a[1] + ((b[1] - a[1]) * d) / long];
    if (!map.isFloor(Math.floor(x), Math.floor(y)) || things.some((t) => Math.hypot(t.x + 0.5 - x, t.y + 0.5 - y) < 0.9)) throw new Error(`The drawn way is blocked at ${x}, ${y}.`);
    return [x, y];
  });
}

const WALK = JSON.parse(await readFile(new URL("walk-spots.json", import.meta.url), "utf8"));

/**
 * Gives { frames: [{ x, y, heading }], fades }. The walk is a ring. fades[i] is the frame after the last one of beat i's
 * crossfade, which takes the FADE frames before it. The last fade ends where the walk began.
 */
export function route(json) {
  const map = readMap(json), { spots, fades } = WALK, n = spots.length;
  const round = Math.round((spots[n - 1][2] - spots[0][2]) / 360) * 360; // how far the camera has turned in all, once round
  const spot = (i) => { const [x, y, a] = spots[((i % n) + n) % n]; return [x, y, a + Math.floor(i / n) * round]; };
  // Finely spaced along the curve through the spots, and then evenly, so that the walk has one speed.
  const fine = Array.from({ length: n * 20 }, (_, k) => {
    const i = Math.floor(k / 20), t = (k % 20) / 20, [a, b, c, d] = [-1, 0, 1, 2].map((j) => spot(i + j));
    return b.map((_, j) => b[j] + 0.5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + t * (3 * (b[j] - c[j]) + d[j] - a[j]))));
  });
  const far = [0];
  fine.forEach((p, i) => { const q = fine[(i + 1) % fine.length]; far.push(far[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); });
  const total = far.at(-1), count = fades.at(-1);
  let k = 0;
  const frames = Array.from({ length: count }, (_, f) => {
    const d = (f / count) * total;
    while (far[k + 1] <= d) k++;
    const a = fine[k], b = k + 1 < fine.length ? fine[k + 1] : [fine[0][0], fine[0][1], fine[0][2] + round], t = (d - far[k]) / (far[k + 1] - far[k]);
    const [x, y, heading] = a.map((v, j) => v + (b[j] - v) * t);
    return { x, y, heading };
  });
  // The walk must stay on floor, clear of the walls and of the things that stand in the rooms.
  let wall = Infinity, thing = Infinity;
  const props = dressingSpots(map, { beside_walls: { share: 0.55 } }).beside; // the share that every kit has
  for (const { x, y } of frames) {
    for (let j = Math.floor(y) - 1; j <= y + 1; j++) for (let i = Math.floor(x) - 1; i <= x + 1; i++)
      if (!map.isFloor(i, j)) wall = Math.min(wall, Math.hypot(Math.max(i - x, 0, x - i - 1), Math.max(j - y, 0, y - j - 1)));
    for (const s of [...jobSpots(map), ...props]) thing = Math.min(thing, Math.hypot(s.x + 0.5 - x, s.y + 0.5 - y));
  }
  if (wall < 0.4 || thing < 1) throw new Error(`The walk comes ${wall.toFixed(2)} from a wall and ${thing.toFixed(2)} from a thing.`);
  // Each fade must run its whole length inside a room, clear of hallways and doors.
  const inRoom = (x, y) => map.rooms.some((r) => squaresOf(r).some(([i, j]) => i === x && j === y));
  const openings = map.floor.flatMap((row, y) => [...row].flatMap((c, x) => (c === "." && !inRoom(x, y) ? [[x, y]] : [])));
  const clearOf = ({ x, y }) => Math.min(...openings.map(([i, j]) => Math.hypot(Math.max(i - x, 0, x - i - 1), Math.max(j - y, 0, y - j - 1))));
  const opening = fades.map((end) => Math.min(...frames.slice(end - FADE, end).map(clearOf)));
  if (Math.min(...opening) < 1) throw new Error(`A fade comes ${Math.min(...opening).toFixed(2)} squares from an opening.`);
  return { frames, fades, total, wall, thing, opening };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { frames, fades, total, wall, thing, opening } = route(await loadMap());
  console.log(`${total.toFixed(1)} squares, ${frames.length} frames, ${(frames.length / FPS).toFixed(1)} s, ${((total * FPS) / frames.length).toFixed(2)} squares a second`);
  console.log(`crossfades of ${FADE} frames end at ${fades.join(", ")}, and come no nearer an opening than ${opening.map((d) => d.toFixed(1)).join(", ")} squares`);
  console.log(`beats of ${fades.map((end, i) => ((end - (fades[i - 1] ?? 0)) / FPS).toFixed(2)).join(", ")} s`);
  console.log(`nearest wall ${wall.toFixed(2)}, nearest thing ${thing.toFixed(2)} squares`);
  const turns = frames.map((f, i) => { const g = frames[(i + 1) % frames.length]; return Math.abs(((g.heading - f.heading + 540) % 360) - 180); });
  console.log(`fastest turn ${(Math.max(...turns) * FPS).toFixed(0)} degrees a second, at frame ${turns.indexOf(Math.max(...turns))}`);
}
