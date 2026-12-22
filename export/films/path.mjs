// The one walk that every film and still uses: a closed ring through six rooms of Dungeon 1, at one speed.
// Frame N is the same spot, facing the same way, whichever kit is on show. All lengths are in squares.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dressingSpots } from "../src/dressing.js";
import { jobSpots, readMap, squaresOf } from "../src/map.js";

export const FPS = 30;
export const SPEED = 2.7; // squares a second
export const RING = [3, 5, 6, 0, 1, 2]; // the rooms, in the order the walk enters them
const SIGHT = 9; // the camera looks along the path as far as nothing stands in the way, up to this far
export const FADE = 16; // frames in a crossfade
// Each fade starts this many frames after the walk enters the room, while most of the room is still ahead. They differ a
// little, so that the beats come out nearly even.
const AFTER = { 3: 16, 5: 18, 6: 22, 0: 15, 1: 20, 2: 20 };
// Until a fade is half over the camera looks into the room, at this spot, and only then turns to the way out.
const LOOK = { 5: [19, 38], 0: [51, 33], 1: [45.5, 18], 2: [27, 19] };
const EASE = 28; // and turns by a running mean over this many frames each way

// Two or three spots inside each room, from the opening the walk comes in by to the one it leaves by.
const INSIDE = {
  2: [[34, 22.4], [31.6, 20], [29, 21.3]],
  3: [[22, 21.3], [19.6, 20.6], [18.6, 23]],
  5: [[18.1, 30.4], [17.2, 33.2], [19.2, 32.4]],
  6: [[27, 31.5], [30.4, 31.7], [34, 31.5]],
  0: [[41, 31.9], [43.2, 33], [45.6, 33], [44.9, 31.9]],
  1: [[44.4, 26], [43.2, 23.4], [41, 22.6]],
};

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

/** The hallway between two rooms, and the middle of the edge where it opens into room `into`. */
function mouth(map, from, into) {
  const hall = map.hallways.find((h) => [h.from, h.to].sort().join() === [from, into].sort().join());
  const room = map.rooms.find((r) => r.id === into), [p] = hall.parts;
  const [cx, cy] = [p.x + p.width / 2, p.y + p.height / 2];
  if (p.x + p.width === room.x) return [room.x, cy];
  if (p.x === room.x + room.width) return [p.x, cy];
  if (p.y + p.height === room.y) return [cx, room.y];
  return [cx, p.y];
}

/**
 * Gives { frames: [{ x, y, heading }], fades }. The walk is a ring, and has one beat for each
 * room: from the middle of that room, through its opening, to the middle of the next. fades[i] is the frame
 * after the last one of beat i's crossfade, which takes the FADE frames before it. The last fade ends where the walk began.
 */
export function route(json) {
  const map = readMap(json), corners = [], doors = [];
  RING.forEach((room, i) => {
    const before = RING.at(i - 1), after = RING[(i + 1) % RING.length];
    doors.push(mouth(map, before, room));
    corners.push(doors[i], ...INSIDE[room], mouth(map, after, room));
  });
  const step = 0.02, line = [];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
    for (let k = 0; k < n; k++) line.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  // Round the corners off with a running mean, twice. The path is a ring, so it has no ends to treat apart.
  const smooth = (pts, reach) => pts.map((_, i) => {
    let x = 0, y = 0;
    for (let j = i - reach; j <= i + reach; j++) { const p = pts[(j + pts.length) % pts.length]; x += p[0]; y += p[1]; }
    return [x / (2 * reach + 1), y / (2 * reach + 1)];
  });
  const curve = smooth(smooth(line, 36), 36);
  const far = [0];
  curve.forEach((p, i) => { const q = curve[(i + 1) % curve.length]; far.push(far[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); });
  const total = far.at(-1);
  const at = (d) => {
    d = ((d % total) + total) % total;
    let lo = 0, hi = curve.length;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (far[mid] <= d) lo = mid; else hi = mid; }
    const a = curve[lo], b = curve[(lo + 1) % curve.length], t = (d - far[lo]) / (far[lo + 1] - far[lo] || 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const nearest = ([x, y]) => far[curve.reduce((best, p, i) => {
    const d = Math.hypot(p[0] - x, p[1] - y);
    return d < best[0] ? [d, i] : best;
  }, [Infinity, 0])[1]];
  const count = Math.round((total / SPEED) * FPS), start = nearest(doors[0]) + ((AFTER[RING[0]] + FADE) * total) / count;
  const frameOf = (d) => Math.round(((((nearest(d) - start) % total) + total) % total / total) * count);
  const fades = [...RING.slice(1).map((room, i) => frameOf(doors[i + 1]) + AFTER[room] + FADE), count];
  const spots = Array.from({ length: count }, (_, f) => at(start + (f / count) * total));
  // It looks at the farthest spot of the path that it can see, so it faces open floor and the next opening, not a wall.
  const clear = ([x, y], [u, v]) => {
    const n = Math.ceil(Math.hypot(u - x, v - y) / 0.1);
    for (let k = 1; k <= n; k++) for (const [i, j] of [[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]])
      if (!map.isFloor(Math.floor(x + ((u - x) * k) / n + i), Math.floor(y + ((v - y) * k) / n + j))) return false;
    return true;
  };
  const way = spots.map(([x, y], f) => {
    let q;
    const i = fades.findIndex((end) => f >= end - FADE - 24 && f < end - 8), look = LOOK[RING[(i + 1) % RING.length]];
    if (i >= 0 && look) { const far = Math.hypot(look[0] - x, look[1] - y); return [(look[0] - x) / far, (look[1] - y) / far]; }
    for (let ahead = 1.5; ahead <= SIGHT; ahead += 0.1) { const p = at(start + (f / count) * total + ahead); if (!clear([x, y], p)) break; q = p; }
    const far = Math.hypot(q[0] - x, q[1] - y);
    return [(q[0] - x) / far, (q[1] - y) / far];
  });
  const facing = smooth(smooth(way, EASE), EASE);
  const frames = spots.map(([x, y], f) => ({ x, y, heading: (Math.atan2(facing[f][0], -facing[f][1]) * 180) / Math.PI }));
  // The walk must stay on floor, clear of the walls and of the things that stand in the rooms.
  let wall = Infinity, thing = Infinity;
  const props = dressingSpots(map, { beside_walls: { share: 0.55 } }).beside; // the share that every kit has
  for (const { x, y } of frames) {
    for (let j = Math.floor(y) - 1; j <= y + 1; j++) for (let i = Math.floor(x) - 1; i <= x + 1; i++)
      if (!map.isFloor(i, j)) wall = Math.min(wall, Math.hypot(Math.max(i - x, 0, x - i - 1), Math.max(j - y, 0, y - j - 1)));
    for (const s of [...jobSpots(map), ...props]) thing = Math.min(thing, Math.hypot(s.x + 0.5 - x, s.y + 0.5 - y));
  }
  if (wall < 0.3 || thing < 1) throw new Error(`The walk comes ${wall.toFixed(2)} from a wall and ${thing.toFixed(2)} from a thing.`);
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
  console.log(`${total.toFixed(1)} squares, ${frames.length} frames, ${(frames.length / FPS).toFixed(1)} s`);
  console.log(`crossfades of ${FADE} frames end at ${fades.join(", ")}, and come no nearer an opening than ${opening.map((d) => d.toFixed(1)).join(", ")} squares`);
  console.log(`beats of ${fades.map((end, i) => ((end - (fades[i - 1] ?? 0)) / FPS).toFixed(2)).join(", ")} s`);
  console.log(`nearest wall ${wall.toFixed(2)}, nearest thing ${thing.toFixed(2)} squares`);
  const turns = frames.map((f, i) => { const g = frames[(i + 1) % frames.length]; return Math.abs(((g.heading - f.heading + 540) % 360) - 180); });
  console.log(`fastest turn ${(Math.max(...turns) * FPS).toFixed(0)} degrees a second, at frame ${turns.indexOf(Math.max(...turns))}`);
}
