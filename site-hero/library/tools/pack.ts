// Unproved. Packs the maps that build_layout printed into the library's files.
//
//   node tools/pack.ts <printed.jsonl.gz>
//
// Each line of the input is {"order": <text>, "exit": <0 or 1>, "stdout": <what build_layout printed>}. It writes
// index.json and maps/ beside grid.json, and fails unless every map unpacks to the same text.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { SIDES, chunkOf, decodeMap, orderIndex, orderText } from "../reader.ts";
import type { Ask, Grid, Index, Meta, Shape } from "../reader.ts";

export { orderIndex };

interface Area { x: number; y: number; width: number; height: number }
interface Room extends Area { jobs: string[]; cuts: Area[] }
interface Printed {
  width: number; height: number; start: number; end: number;
  rooms: Room[];
  hallways: { from: number; to: number; parts: Area[] }[];
  doors: (Area & { room: number; side: string; leads_to: number | null })[];
}

/** Adds numbers as `numbers` in reader.ts takes them. */
function push(bytes: number[], ...values: number[]): void {
  for (let value of values) {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Can't pack ${value}.`);
    for (; value >= 128; value = Math.floor(value / 128)) bytes.push((value % 128) | 128);
    bytes.push(value);
  }
}

/** A map's text as bytes. The floor isn't kept: it is that of the rooms, hallways and doors, as the builder proves. */
export function encodeMap(text: string): Uint8Array {
  const map = JSON.parse(text) as Printed, bytes: number[] = [];
  const area = ({ x, y, width, height }: Area): void => push(bytes, x, y, width, height);
  push(bytes, map.width, map.height, map.start, map.end, map.rooms.length);
  for (const room of map.rooms) {
    area(room);
    push(bytes, Number(room.jobs.includes("fight")) + 2 * room.jobs.filter((job) => job === "item").length, room.cuts.length);
    for (const cut of room.cuts) area({ ...cut, x: cut.x - room.x, y: cut.y - room.y });
  }
  push(bytes, map.hallways.length);
  for (const hall of map.hallways) {
    push(bytes, hall.from, hall.to, hall.parts.length);
    hall.parts.forEach(area);
  }
  push(bytes, map.doors.length);
  for (const door of map.doors) {
    push(bytes, door.room, SIDES.indexOf(door.side));
    area(door);
    push(bytes, door.leads_to === null ? 0 : door.leads_to + 1);
  }
  return Uint8Array.from(bytes);
}

/** Every order of the grid, in the order of `orderIndex`, with each seed. */
export function asks(grid: Grid): Ask[] {
  const all: Ask[] = [];
  for (const path of grid.path) for (const sides of grid.sides) for (const { name: size } of grid.sizes)
    for (const loops of grid.loops) for (const hallway of grid.hallway) for (const seed of grid.seeds)
      all.push({ path, sides, loops, size, hallway, seed });
  return all;
}

const fixedWord = (grid: Grid, key: string, plain: string): string =>
  grid.fixed.reduce((found, line) => (line.startsWith(`${key} `) ? line.slice(key.length + 1) : found), plain);

/** The library's files by name. `printed` gives what build_layout printed for an order. */
export function packLibrary(grid: Grid, printed: (ask: Ask) => string): Map<string, Uint8Array> {
  if (grid.seeds.length > 8) throw new Error("The index holds at most 8 seeds for each order.");
  const made = new Uint8Array(asks(grid).length / grid.seeds.length);
  const chunks = new Map<string, number[]>();
  const words = { join: fixedWord(grid, "join", "hallways"), heading: fixedWord(grid, "heading", "east"), ending: fixedWord(grid, "ending", "exit") };
  // `asks` goes through each file's orders in the order of their slots.
  for (const ask of asks(grid)) {
    const text = printed(ask), { name, slot } = chunkOf(grid, ask);
    let record = new Uint8Array();
    if (text !== "null\n") {
      record = new Uint8Array(encodeMap(text));
      const meta: Meta = { seed: ask.seed, ...words };
      if (decodeMap(record, meta) !== text) throw new Error(`A map doesn't come back the same:\n${orderText(grid, ask)}`);
      made[orderIndex(grid, ask as Shape)]! |= 1 << grid.seeds.indexOf(ask.seed);
    }
    let chunk = chunks.get(name);
    if (!chunk) chunks.set(name, (chunk = []));
    if (slot === 0 && chunk.length) throw new Error(`${name} is out of order.`);
    push(chunk, record.length);
    for (const byte of record) chunk.push(byte);
  }
  const { path, sides, loops, sizes, hallway, seeds, fixed, by_loops } = grid;
  const index: Index = { version: 1, path, sides, loops, sizes, hallway, seeds, fixed, ...(by_loops && { by_loops }), made: Buffer.from(made).toString("base64") };
  const files = new Map<string, Uint8Array>([["index.json", new TextEncoder().encode(`${JSON.stringify(index)}\n`)]]);
  for (const [name, chunk] of chunks) files.set(name, Uint8Array.from(chunk));
  return files;
}

/** The printed maps of a gzipped file, by order text. */
export function readPrinted(path: string): Map<string, string> {
  const printed = new Map<string, string>();
  for (const line of gunzipSync(readFileSync(path)).toString("utf8").split("\n")) {
    if (!line) continue;
    const { order, exit, stdout } = JSON.parse(line) as { order: string; exit: number; stdout: string };
    if ((exit !== 0 && exit !== 1) || (exit === 1) !== (stdout === "null\n")) throw new Error(`Exit ${exit} for:\n${order}`);
    printed.set(order, stdout);
  }
  return printed;
}

function main(input: string): void {
  const library = join(dirname(fileURLToPath(import.meta.url)), "..");
  const grid = JSON.parse(readFileSync(join(library, "grid.json"), "utf8")) as Grid;
  const printed = readPrinted(input);
  const files = packLibrary(grid, (ask) => {
    const text = printed.get(orderText(grid, ask));
    if (text === undefined) throw new Error(`Nothing was printed for:\n${orderText(grid, ask)}`);
    return text;
  });
  if (printed.size !== asks(grid).length) throw new Error(`The input holds ${printed.size} orders, the grid ${asks(grid).length}.`);
  mkdirSync(join(library, "maps"), { recursive: true });
  let total = 0, largest = 0;
  for (const [name, bytes] of files) {
    writeFileSync(join(library, name), bytes);
    total += bytes.length;
    largest = Math.max(largest, bytes.length);
  }
  console.log(`${files.size} files, ${total} bytes in all, the largest ${largest}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv[2]!);
