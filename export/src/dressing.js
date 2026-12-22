// Says where a kit's own props may stand, so that a room isn't bare and nothing blocks the way.

import { SIDES, chance, jobSpots, squaresOf } from "./map.js";

const key = (x, y) => `${x},${y}`;
const near = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) <= 1;

/** Whether you can still walk between all of these squares. */
function joined(squares) {
  const left = new Set(squares.map(([x, y]) => key(x, y))), [first] = squares;
  if (!first) return false;
  const next = [first];
  left.delete(key(...first));
  while (next.length) {
    const [x, y] = next.pop();
    for (const { dx, dy } of SIDES) if (left.delete(key(x + dx, y + dy))) next.push([x + dx, y + dy]);
  }
  return left.size === 0;
}

/** The squares of a shortest way from one square to another, over these squares of floor. */
function way(squares, from, to) {
  const free = new Set(squares.map(([x, y]) => key(x, y))), before = new Map([[key(...from), null]]), next = [from];
  for (const at of next) {
    if (at[0] === to[0] && at[1] === to[1]) break;
    for (const { dx, dy } of SIDES) {
      const to = [at[0] + dx, at[1] + dy], k = key(...to);
      if (free.has(k) && !before.has(k)) { before.set(k, at); next.push(to); }
    }
  }
  const found = [];
  for (let at = before.has(key(...to)) ? to : null; at; at = before.get(key(...at))) found.push(at);
  return found;
}

/**
 * beside_walls: squares of a room's floor next to a wall. None is on or next to a job's square, or a shortest way
 *   between two of the room's openings. The floor left free in each room stays in one piece.
 * on_walls: stretches of wall, one square long, with no such prop before them. Hallways have them too.
 * underfoot: any other square of floor, for flat things to walk over.
 * `share` says what part of the squares that would do get a prop: from 0 to 1.
 */
export function dressingSpots(map, { beside_walls, on_walls, underfoot } = {}) {
  const jobs = jobSpots(map).map(({ x, y }) => [x, y]), inRoom = new Set(), all = [];
  for (const room of map.rooms) for (const [x, y] of squaresOf(room)) if (map.isFloor(x, y)) inRoom.add(key(x, y));
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (map.isFloor(x, y)) all.push([x, y]);
  const openings = all.filter(([x, y]) => !inRoom.has(key(x, y)));
  const wallsOf = (x, y) => SIDES.flatMap((s, i) =>
    (!map.isFloor(x + s.dx, y + s.dy) && map.doorAt(x, y)?.side !== s.name ? [i] : []));
  const roll = (x, y, use) => chance(map.seed, x, y, use);

  const beside = [], taken = new Set();
  if (beside_walls) for (const room of map.rooms) {
    let free = squaresOf(room).filter(([x, y]) => map.isFloor(x, y));
    const mouths = free.filter((s) => openings.some((o) => Math.abs(o[0] - s[0]) + Math.abs(o[1] - s[1]) === 1));
    const ways = mouths.flatMap((a, i) => [a, ...mouths.slice(i + 1).flatMap((b) => way(free, a, b))]);
    const fits = free.filter((s) => wallsOf(...s).length && ![...ways, ...jobs].some((o) => near(s, o)));
    for (const [x, y] of fits.sort((a, b) => roll(...a, "order") - roll(...b, "order"))) {
      if (roll(x, y, "beside") >= beside_walls.share) continue;
      const rest = free.filter((s) => s[0] !== x || s[1] !== y);
      if (!joined(rest)) continue;
      free = rest;
      taken.add(key(x, y));
      const sides = wallsOf(x, y);
      beside.push({ x, y, side: sides[Math.floor(roll(x, y, "side") * sides.length)] });
    }
  }
  const onWalls = [], under = [];
  if (on_walls) for (const [x, y] of all) for (const side of taken.has(key(x, y)) ? [] : wallsOf(x, y))
    if (roll(x, y, `on ${side}`) < on_walls.share) onWalls.push({ x, y, side, room: inRoom.has(key(x, y)) });
  if (underfoot) for (const [x, y] of all)
    if (!taken.has(key(x, y)) && !jobs.some((j) => j[0] === x && j[1] === y) && roll(x, y, "under") < underfoot.share) under.push({ x, y });
  return { beside, onWalls, under };
}
