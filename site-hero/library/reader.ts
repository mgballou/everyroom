// Unproved. Reads the packed maps and gives back the exact text that build_layout printed. README.md says the format.
// reader.js is this file compiled with `npm run build`; edit this one.

/** A room size on offer: a name, and the order's `room_width` and `room_height`. */
export interface Size { name: string; room_width: [number, number]; room_height: [number, number] }

/** The orders that the library holds: every mix of these, with the `fixed` lines in each. */
export interface Grid {
  path: number[];
  sides: number[];
  loops: number[];
  sizes: Size[];
  hallway: number[];
  seeds: number[];
  fixed: string[];
  /** Lines that only orders with that many loops have, after the fixed ones. */
  by_loops?: Record<string, string[]>;
}

/** index.json. `made` is base64 with one byte for each order, in `orderIndex` order: bit i is set if seeds[i] has a map. */
export interface Index extends Grid { version: 1; made: string }

/** One order without its seed. */
export interface Shape { path: number; sides: number; loops: number; size: string; hallway: number }
export interface Ask extends Shape { seed: number }

/** What a map's text holds that its packed bytes don't, since the order says it. */
export interface Meta { seed: number; join: string; heading: string; ending: string }

/** Gets one file of the library by its name, such as `index.json` or `maps/p3-s0-small.bin`. */
export type Read = (name: string) => Promise<Uint8Array>;

export interface Library {
  grid: Grid;
  /** Whether the order gave a map. */
  has(ask: Ask): boolean;
  /** The order's text, as build_layout read it. */
  order(ask: Ask): string;
  /** What build_layout printed for that order: the map's JSON, or `null\n` where it found none. */
  map(ask: Ask): Promise<string>;
}

export const SIDES = ["north", "east", "south", "west"];

const placeIn = <T>(list: T[], value: T, name: string): number => {
  const at = list.indexOf(value);
  if (at < 0) throw new RangeError(`The library has no ${name} of ${String(value)}, only ${list.join(", ")}.`);
  return at;
};

const sizeOf = (grid: Grid, name: string): Size => grid.sizes[placeIn(grid.sizes.map((size) => size.name), name, "size")]!;

/** Where an order stands among all of them: by path, then sides, size, loops and hallway width. */
export function orderIndex(grid: Grid, { path, sides, size, loops, hallway }: Shape): number {
  let at = placeIn(grid.path, path, "path");
  at = at * grid.sides.length + placeIn(grid.sides, sides, "sides");
  at = at * grid.sizes.length + placeIn(grid.sizes.map((each) => each.name), size, "size");
  at = at * grid.loops.length + placeIn(grid.loops, loops, "loops");
  return at * grid.hallway.length + placeIn(grid.hallway, hallway, "hallway");
}

export function orderText(grid: Grid, ask: Ask): string {
  const { room_width, room_height } = sizeOf(grid, ask.size);
  return [...grid.fixed, ...(grid.by_loops?.[ask.loops] ?? []), `path ${ask.path}`, `sides ${ask.sides}`, `room_width ${room_width.join(" ")}`,
    `room_height ${room_height.join(" ")}`, `hallway ${ask.hallway}`, `loops ${ask.loops}`, `seed ${ask.seed}`, ""].join("\n");
}

/** The file that holds an order's map, and the order's place in it. */
export function chunkOf(grid: Grid, ask: Ask): { name: string; slot: number } {
  sizeOf(grid, ask.size);
  const loops = placeIn(grid.loops, ask.loops, "loops"), hallway = placeIn(grid.hallway, ask.hallway, "hallway");
  return {
    name: `maps/p${ask.path}-s${ask.sides}-${ask.size}.bin`,
    slot: (loops * grid.hallway.length + hallway) * grid.seeds.length + placeIn(grid.seeds, ask.seed, "seed"),
  };
}

/** Takes numbers from bytes: 7 bits of each byte, low ones first, with the top bit set on all but the last byte. */
function numbers(bytes: Uint8Array): () => number {
  let at = 0;
  return () => {
    let value = 0, scale = 1;
    for (;;) {
      const byte = bytes[at++];
      if (byte === undefined) throw new Error("A packed map ends too soon.");
      value += (byte & 127) * scale;
      if (byte < 128) return value;
      scale *= 128;
    }
  };
}

interface Area { x: number; y: number; width: number; height: number }

const areaText = ({ x, y, width, height }: Area): string => `"x": ${x}, "y": ${y}, "width": ${width}, "height": ${height}`;
const listText = (name: string, lines: string[]): string =>
  `  "${name}": [${lines.length ? `\n    ${lines.join(",\n    ")}\n  ` : ""}]`;

/** The text of one map from its packed bytes. */
export function decodeMap(bytes: Uint8Array, { seed, join, heading, ending }: Meta): string {
  const next = numbers(bytes);
  const many = <T>(one: () => T): T[] => Array.from({ length: next() }, one);
  const area = (): Area => ({ x: next(), y: next(), width: next(), height: next() });
  const width = next(), height = next(), start = next(), end = next();
  const floor = Array.from({ length: height }, () => Array<string>(width).fill("#"));
  const paint = ({ x, y, width: wide, height: high }: Area, square: string): void => {
    for (let j = y; j < y + high; j++) for (let i = x; i < x + wide; i++) floor[j]![i] = square;
  };
  const rooms = many(() => {
    const room = area(), flags = next();
    const cuts = many(() => {
      const cut = area();
      return { ...cut, x: room.x + cut.x, y: room.y + cut.y };
    });
    return { room, flags, cuts };
  });
  // Rooms first, each without its cuts. A hallway or a door may then cover any square.
  for (const { room, cuts } of rooms) {
    paint(room, ".");
    for (const cut of cuts) paint(cut, "#");
  }
  const halls = many(() => ({ from: next(), to: next(), parts: many(area) }));
  const doors = many(() => ({ room: next(), side: next(), at: area(), leadsTo: next() - 1 }));
  for (const hall of halls) for (const part of hall.parts) paint(part, ".");
  for (const door of doors) paint(door.at, ".");

  const roomLines = rooms.map(({ room, flags, cuts }, i) => {
    const jobs = [...(i === start ? ["start"] : []), ...(i === end ? [ending] : []), ...(flags & 1 ? ["fight"] : []),
      ...Array<string>(flags >> 1).fill("item")];
    return `{"id": ${i}, "jobs": [${jobs.map((job) => `"${job}"`).join(", ")}], ${areaText(room)}, "cuts": [${cuts.map((cut) => `{${areaText(cut)}}`).join(", ")}]}`;
  });
  const hallLines = halls.map(({ from, to, parts }) =>
    `{"from": ${from}, "to": ${to}, "parts": [${parts.map((part) => `{${areaText(part)}}`).join(", ")}]}`);
  const doorLines = doors.map(({ room, side, at, leadsTo }, i) =>
    `{"id": ${i}, "room": ${room}, "side": "${SIDES[side]}", ${areaText(at)}, "leads_to": ${leadsTo < 0 ? "null" : leadsTo}}`);
  return `{\n  "seed": ${seed},\n  "join": "${join}",\n  "heading": "${heading}",\n  "width": ${width},\n  "height": ${height},\n  "start": ${start},\n  "end": ${end},\n`
    + [listText("floor", floor.map((row) => `"${row.join("")}"`)), listText("rooms", roomLines),
      listText("hallways", hallLines), listText("doors", doorLines)].join(",\n") + "\n}\n";
}

/** The last value that the fixed lines give a word, or what build_layout takes without one. */
const fixedWord = (grid: Grid, key: string, plain: string): string =>
  grid.fixed.reduce((found, line) => (line.startsWith(`${key} `) ? line.slice(key.length + 1) : found), plain);

/** Opens the library. It reads index.json now, and each file of maps the first time that one of its maps is asked for. */
export async function openLibrary(read: Read): Promise<Library> {
  const index = JSON.parse(new TextDecoder().decode(await read("index.json"))) as Index;
  if (index.version !== 1) throw new Error(`This reader is for version 1 of the library, not ${String(index.version)}.`);
  const made = Uint8Array.from(atob(index.made), (letter) => letter.charCodeAt(0));
  const words = { join: fixedWord(index, "join", "hallways"), heading: fixedWord(index, "heading", "east"), ending: fixedWord(index, "ending", "exit") };
  const files = new Map<string, Promise<Uint8Array[]>>();
  /** A file of maps as one byte string per order and seed: each is its length, then its bytes. No bytes, no map. */
  const split = (bytes: Uint8Array): Uint8Array[] => {
    const records: Uint8Array[] = [];
    let at = 0;
    while (at < bytes.length) {
      let length = 0, scale = 1, byte: number;
      do {
        byte = bytes[at++]!;
        length += (byte & 127) * scale;
        scale *= 128;
      } while (byte >= 128);
      records.push(bytes.subarray(at, (at += length)));
    }
    if (records.length !== index.loops.length * index.hallway.length * index.seeds.length || at !== bytes.length)
      throw new Error("A file of maps isn't whole.");
    return records;
  };
  const has = (ask: Ask): boolean => !!(made[orderIndex(index, ask)]! & (1 << placeIn(index.seeds, ask.seed, "seed")));
  return {
    grid: index,
    has,
    order(ask) {
      orderIndex(index, ask);
      placeIn(index.seeds, ask.seed, "seed");
      return orderText(index, ask);
    },
    async map(ask) {
      if (!has(ask)) return "null\n";
      const { name, slot } = chunkOf(index, ask);
      let file = files.get(name);
      if (!file) {
        file = read(name).then(split);
        files.set(name, file);
        file.catch(() => files.delete(name)); // so that a later ask tries again
      }
      return decodeMap((await file)[slot]!, { seed: ask.seed, ...words });
    },
  };
}
