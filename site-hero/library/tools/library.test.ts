// Unproved. The pack and the reader, tried on maps that the proved build printed (site-hero/maps).
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { decodeMap, openLibrary } from "../reader.ts";
import type { Grid } from "../reader.ts";
import { encodeMap, orderIndex, packLibrary } from "./pack.ts";

const HERE = dirname(fileURLToPath(import.meta.url)), SITE = join(HERE, "..", "..");
const SAMPLES = readdirSync(join(SITE, "maps")).filter((name) => name.endsWith(".json"));

const word = (order: string, key: string): string => order.match(new RegExp(`^${key} (\\w+)`, "m"))![1]!;

test("every printed sample map comes back byte for byte", () => {
  assert.equal(SAMPLES.length, 36);
  for (const name of SAMPLES) {
    const printed = readFileSync(join(SITE, "maps", name), "utf8");
    const order = readFileSync(join(SITE, "..", "examples", "layouts", name.replace(/-\d+\.json$/, ".order")), "utf8");
    const bytes = encodeMap(printed);
    const meta = { seed: Number(name.match(/-(\d+)\.json$/)![1]), join: word(order, "join"), heading: word(order, "heading"), ending: word(order, "ending") };
    assert.equal(decodeMap(bytes, meta), printed, name);
    assert.ok(bytes.length < printed.length / 10, `${name} packs to ${bytes.length} of ${printed.length}`);
  }
});

test("doors that lead to doors come back", () => {
  const printed = `{
  "seed": 3,
  "join": "doors",
  "heading": "east",
  "width": 9,
  "height": 3,
  "start": 0,
  "end": 1,
  "floor": [
    "#########",
    "#..###..#",
    "#########"
  ],
  "rooms": [
    {"id": 0, "jobs": ["start"], "x": 1, "y": 1, "width": 1, "height": 1, "cuts": []},
    {"id": 1, "jobs": ["exit", "item", "item"], "x": 7, "y": 1, "width": 1, "height": 1, "cuts": []}
  ],
  "hallways": [],
  "doors": [
    {"id": 0, "room": 0, "side": "east", "x": 2, "y": 1, "width": 1, "height": 1, "leads_to": 1},
    {"id": 1, "room": 1, "side": "west", "x": 6, "y": 1, "width": 1, "height": 1, "leads_to": 0}
  ]
}
`;
  assert.equal(decodeMap(encodeMap(printed), { seed: 3, join: "doors", heading: "east", ending: "exit" }), printed);
});

test("a packed library gives each order its own map, and says which have none", async () => {
  const grid: Grid = {
    path: [3, 4], sides: [0], loops: [0, 1], hallway: [1], seeds: [1, 2],
    sizes: [{ name: "medium", room_width: [7, 11], room_height: [7, 9] }],
    fixed: ["join hallways", "heading north", "ending boss"],
    by_loops: { "1": ["longest_hallway 30"] },
  };
  const sample = readFileSync(join(SITE, "maps", "dungeon-1.json"), "utf8");
  // The sample stands for every order here, with its seed changed. One order gives none.
  const printed = (path: number, loops: number, seed: number): string =>
    path === 4 && loops === 1 ? "null\n" : sample.replace('"seed": 1,', `"seed": ${seed},`);
  const files = packLibrary(grid, ({ path, loops, seed }) => printed(path, loops, seed));
  const library = await openLibrary(async (name) => files.get(name)!);
  for (const path of grid.path) for (const loops of grid.loops) for (const seed of grid.seeds) {
    const ask = { path, sides: 0, loops, size: "medium", hallway: 1, seed };
    assert.equal(await library.map(ask), printed(path, loops, seed));
    assert.equal(library.has(ask), !(path === 4 && loops === 1));
  }
  assert.equal(library.order({ path: 4, sides: 0, loops: 1, size: "medium", hallway: 1, seed: 2 }),
    "join hallways\nheading north\nending boss\nlongest_hallway 30\npath 4\nsides 0\nroom_width 7 11\nroom_height 7 9\nhallway 1\nloops 1\nseed 2\n");
  assert.ok(!library.order({ path: 4, sides: 0, loops: 0, size: "medium", hallway: 1, seed: 2 }).includes("longest_hallway"));
  assert.equal(orderIndex(grid, { path: 4, sides: 0, loops: 1, size: "medium", hallway: 1 }), 3);
  assert.throws(() => library.has({ path: 9, sides: 0, loops: 0, size: "medium", hallway: 1, seed: 1 }), /path/);
  // An order that the library doesn't hold has no text either.
  assert.throws(() => library.order({ path: 9, sides: 0, loops: 0, size: "medium", hallway: 1, seed: 1 }), /path/);
  assert.throws(() => library.order({ path: 3, sides: 0, loops: 0, size: "medium", hallway: 1, seed: 44 }), /seed/);
});
