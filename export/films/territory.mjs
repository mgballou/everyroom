// Splits the map between the six beats of the walk: for each square of floor, the number of the beat it belongs to.
import { RING } from "./path.mjs";
import { squaresOf } from "../src/map.js";

export function territory(map) {
  const beat = new Map(RING.map((room, i) => [room, i]));
  // A room off the ring goes with the ring room next to it.
  for (let changed = true; changed; ) {
    changed = false;
    for (const { from, to } of map.hallways) for (const [a, b] of [[from, to], [to, from]])
      if (beat.has(a) && !beat.has(b)) { beat.set(b, beat.get(a)); changed = true; }
  }
  const rows = map.floor.map((row) => [...row].map(() => -1));
  const paint = (part, n) => { for (const [x, y] of squaresOf(part)) if (map.floor[y][x] === ".") rows[y][x] = n; };
  for (const { from, to, parts } of map.hallways) {
    // The walk leaves a room by a hallway that still wears that room's kit.
    const [a, b] = [beat.get(from), beat.get(to)];
    const n = a === b ? a : (a + 1) % RING.length === b ? a : (b + 1) % RING.length === a ? b : Math.min(a, b);
    for (const part of parts) paint(part, n);
  }
  for (const room of map.rooms) paint(room, beat.get(room.id));
  for (const door of map.doors) paint(door, beat.get(door.room));
  return rows;
}
