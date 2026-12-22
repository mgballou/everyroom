// Reads a map's JSON, and works out what both exporters need from it.

export const SIDES = [
  { name: "north", letter: "n", dx: 0, dy: -1 },
  { name: "east", letter: "e", dx: 1, dy: 0 },
  { name: "south", letter: "s", dx: 0, dy: 1 },
  { name: "west", letter: "w", dx: -1, dy: 0 },
];

export const CORNERS = [
  { name: "corner nw", dx: -1, dy: -1 },
  { name: "corner ne", dx: 1, dy: -1 },
  { name: "corner se", dx: 1, dy: 1 },
  { name: "corner sw", dx: -1, dy: 1 },
];

/** Takes the JSON as text or as an object. Throws an Error in plain words if it isn't a map. */
export function readMap(json) {
  const map = typeof json === "string" ? JSON.parse(json) : json;
  if (map === null) throw new Error("This file says null: the builder found no map for that order.");
  const { width, height, floor, rooms, doors } = map;
  if (!Array.isArray(floor) || !Array.isArray(rooms) || !Array.isArray(doors))
    throw new Error("This is no map: it needs floor, rooms and doors.");
  if (floor.length !== height || floor.some((row) => row.length !== width || /[^.#]/.test(row)))
    throw new Error(`The floor should be ${height} rows of ${width} squares, each . or #.`);

  // Squares off the map count as solid.
  const isFloor = (x, y) => y >= 0 && y < height && x >= 0 && x < width && floor[y][x] === ".";
  const doorAt = new Map();
  for (const door of doors) for (const [x, y] of squaresOf(door)) doorAt.set(`${x},${y}`, door);
  return { ...map, isFloor, doorAt: (x, y) => doorAt.get(`${x},${y}`) };
}

/** The squares of a rectangle, row by row. */
export function squaresOf({ x, y, width, height }) {
  const squares = [];
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) squares.push([x + i, y + j]);
  return squares;
}

/**
 * One square for each job of each room: the floor square nearest to the middle of the room that no other job
 * has. The map's JSON names only the room. Both exporters use these, so a chest stands at the same spot in both.
 */
export function jobSpots(map) {
  const spots = [];
  for (const room of map.rooms) {
    const middle = [room.x + (room.width - 1) / 2, room.y + (room.height - 1) / 2];
    const free = squaresOf(room)
      .filter(([x, y]) => map.isFloor(x, y))
      .map(([x, y]) => ({ x, y, far: Math.hypot(x - middle[0], y - middle[1]) }))
      .sort((a, b) => a.far - b.far || a.y - b.y || a.x - b.x);
    room.jobs.forEach((job, i) => {
      if (free[i]) spots.push({ job, room: room.id, x: free[i].x, y: free[i].y });
    });
  }
  return spots;
}

/** A number from 0 up to 1 that depends only on the seed, the square and the use. */
export function chance(seed, x, y, use) {
  let h = 2166136261 ^ seed;
  for (const n of [x, y, ...[...use].map((c) => c.charCodeAt(0))]) h = Math.imul(h ^ (n + 1), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Takes one of a kit's choices: a single part, or a list of parts where `weight` says how often each comes. */
export function pick(choices, random) {
  if (!Array.isArray(choices)) return choices;
  const weight = (part) => part.weight ?? 1;
  let left = random * choices.reduce((sum, part) => sum + weight(part), 0);
  for (const part of choices) if ((left -= weight(part)) < 0) return part;
  return choices[choices.length - 1];
}
