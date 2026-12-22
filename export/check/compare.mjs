// Compares what a tool read back with the map's JSON. The checks for three.js, Godot and Unity all end here.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readMap } from "../src/index.js";

/** found: { floor: rows of . and #, solid: the same as the engine's own colliders see it, blocked: for each square [north, east, south, west] }. Gives a list of lines. */
export function compare(map, found) {
  const lines = [], count = { floor: 0, solid: 0 };
  let wrong = 0;
  for (let y = 0; y < map.height; y++)
    for (let x = 0; x < map.width; x++) {
      count[map.isFloor(x, y) ? "floor" : "solid"]++;
      if (found.floor[y]?.[x] !== map.floor[y][x]) wrong++;
    }
  lines.push(`${count.floor} squares of floor and ${count.solid} solid ones in the JSON: ${wrong ? `${wrong} READ WRONG` : "all read back right"}`);
  if (found.solid?.length) {
    const bad = map.floor.join("").split("").filter((c, i) => c !== found.solid.join("")[i]).length;
    wrong += bad;
    lines.push(`the engine's colliders cover ${found.solid.join("").replace(/[^#]/g, "").length} squares: ${bad ? `${bad} WRONG` : "just the solid ones"}`);
  }
  if (found.blocked) {
    const sides = [[0, -1, "north"], [1, 0, "east"], [0, 1, "south"], [-1, 0, "west"]];
    let walls = 0, open = 0, bad = 0;
    for (let y = 0; y < map.height; y++)
      for (let x = 0; x < map.width; x++)
        if (map.isFloor(x, y)) sides.forEach(([dx, dy, name], i) => {
          const wall = !map.isFloor(x + dx, y + dy) && map.doorAt(x, y)?.side !== name;
          if (wall) walls++; else open++;
          if (found.blocked[y * map.width + x][i] !== wall) bad++;
        });
    wrong += bad;
    lines.push(`${walls} sides of floor with a wall and ${open} open ones: ${bad ? `${bad} READ WRONG` : "all read back right"}`);
  }
  return { ok: wrong === 0, lines };
}

// node check/compare.mjs MAP.json FOUND.json : for what Godot and Unity wrote down
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [mapPath, foundPath] = process.argv.slice(2);
  const map = readMap(readFileSync(mapPath, "utf8")), found = JSON.parse(readFileSync(foundPath, "utf8"));
  if (found.sides?.length) found.blocked = found.sides.map((s) => s.sides ?? s);
  const { ok, lines } = compare(map, found);
  console.log(`${found.tool}, ${foundPath.split("/").pop()}`);
  for (const line of lines) console.log(`  ${line}`);
  if (found.names) console.log(`  named: ${found.names.join("; ")}`);
  process.exitCode = ok ? 0 : 1;
}
