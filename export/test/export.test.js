import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { dressingSpots } from "../src/dressing.js";
import { SIDES, jobSpots } from "../src/map.js";
import { exportMap, readMap, zip } from "../src/index.js";
import { boxesOf, rowsOf } from "./read.js";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const maps = readdirSync(here("maps")).map((file) => ({ name: file.replace(".json", ""), json: readFileSync(here(`maps/${file}`), "utf8") }));
const kits = readdirSync(here("../kits")).map((name) => ({
  name, json: JSON.parse(readFileSync(here(`../kits/${name}/kit.json`), "utf8")),
  read: (path) => new Uint8Array(readFileSync(here(`../kits/${name}/${path}`))),
  /** The JSON of each 3D file that the kit names. */
  pieces: () => [...new Set(readFileSync(here(`../kits/${name}/kit.json`), "utf8").match(/[^"]+\.(glb|gltf)(?=")/g))].map((path) => {
    const bytes = readFileSync(here(`../kits/${name}/${path}`));
    return JSON.parse(path.endsWith(".glb") ? bytes.subarray(20, 20 + bytes.readUInt32LE(12)) : bytes);
  }),
}));
const text = (bytes) => new TextDecoder().decode(bytes);
const run = (map, kit, format) => exportMap({ map: map.json, kit: kit.json, read: kit.read, format });

test("there are 12 maps", () => assert.equal(maps.length, 12));

for (const kit of kits.filter((k) => k.json.kind === "tiles"))
  for (const map of maps) {
    test(`${map.name} with ${kit.name}: the Tiled map has the floor, walls, rooms, jobs and doors of the JSON`, async () => {
      const json = JSON.parse(map.json);
      const { files } = await run(map, kit, "tmj");
      const tiled = JSON.parse(text(files[0].bytes));
      assert.deepEqual(rowsOf(tiled, "floor", ".", "#"), json.floor);
      assert.deepEqual(rowsOf(tiled, "walls", "#", "."), json.floor);

      // Each tile on the walls has a box of one whole square, and no tile on another layer has one.
      const solid = new Set(tiled.tilesets[0].tiles.filter((t) => {
        const [box] = t.objectgroup.objects;
        return box.width === tiled.tilewidth && box.height === tiled.tileheight && box.x === 0 && box.y === 0;
      }).map((t) => t.id + 1));
      for (const layer of tiled.layers.filter((l) => l.data))
        for (const n of layer.data) if (n) assert.equal(solid.has(n & 0x1fffffff), layer.name === "walls");

      const above = tiled.properties.find((p) => p.name === "rows_above").value, size = tiled.tilewidth;
      const objects = (name) => tiled.layers.find((l) => l.name === name).objects.map((o) => ({
        ...Object.fromEntries(o.properties.map((p) => [p.name, p.value])),
        name: o.name, x: o.x / size, y: o.y / size - above, width: o.width / size, height: o.height / size,
      }));
      for (const [i, room] of objects("rooms").entries())
        for (const key of ["x", "y", "width", "height"]) assert.equal(room[key], json.rooms[i][key]);
      const jobs = objects("jobs");
      assert.deepEqual(jobs.map((j) => `${j.room} ${j.name}`), json.rooms.flatMap((r) => r.jobs.map((job) => `${r.id} ${job}`)));
      for (const { room, x, y } of jobs) {
        const r = json.rooms[room];
        assert.equal(json.floor[Math.floor(y)][Math.floor(x)], ".");
        assert.ok(x > r.x && x < r.x + r.width && y > r.y && y < r.y + r.height);
      }
      for (const [i, door] of objects("doors").entries()) {
        for (const key of ["x", "y", "width", "height", "room", "side"]) assert.equal(door[key], json.doors[i][key]);
        assert.equal(door.leads_to ?? null, json.doors[i].leads_to);
      }
    });

    test(`${map.name} with ${kit.name}: .tmx says the same as .tmj`, async () => {
      const tiled = JSON.parse(text((await run(map, kit, "tmj")).files[0].bytes));
      const xml = text((await run(map, kit, "tmx")).files[0].bytes);
      const data = [...xml.matchAll(/<data encoding="csv">([^<]*)</g)].map((m) => m[1].split(",").map(Number));
      assert.deepEqual(data, tiled.layers.filter((l) => l.data).map((l) => l.data));
      const objects = tiled.layers.flatMap((l) => l.objects ?? []);
      assert.deepEqual([...xml.matchAll(/<object id="(\d+)" name="([^"]+)" type="\w+" x="([\d.]+)" y="([\d.]+)"/g)].map((m) => m.slice(1)),
        objects.map((o) => [o.id, o.name, o.x, o.y].map(String)));
    });
  }

for (const kit of kits.filter((k) => k.json.kind === "pieces"))
  for (const map of maps)
    test(`${map.name} with ${kit.name}: the .glb has floor and walls where the JSON has them`, async () => {
      const json = JSON.parse(map.json), size = kit.json.square;
      const { gltf, boxes } = boxesOf((await run(map, kit, "glb")).files[0].bytes);
      const isFloor = (x, y) => json.floor[y]?.[x] === ".";

      const found = json.floor.map((row) => row.split("").map(() => "#"));
      for (const { lo, hi } of boxes.filter((b) => b.group === "floor")) {
        const [x, y] = [(lo[0] + hi[0]) / 2 / size - 0.5, (lo[2] + hi[2]) / 2 / size - 0.5].map(Math.round);
        assert.equal(found[y][x], "#", "two pieces of floor on one square");
        found[y][x] = ".";
        const edges = [lo[0] - x * size, hi[0] - (x + 1) * size, lo[2] - y * size, hi[2] - (y + 1) * size];
        for (const off of edges) assert.ok(Math.abs(off) < 0.06 * size, `floor ${x} ${y} doesn't fill its square`);
        assert.ok(hi[1] > -0.06 * size && lo[1] < 0.06 * size, "floor isn't at height 0");
      }
      assert.deepEqual(found.map((row) => row.join("")), json.floor);

      // A wall stands just behind each side where floor meets rock, and nowhere else.
      const walls = boxes.filter((b) => ["walls", "corners"].includes(b.group));
      const wallAt = (x, z) => walls.some(({ lo, hi }) => lo[0] < x && x < hi[0] && lo[2] < z && z < hi[2] && lo[1] < 0.1 * size && hi[1] > 0.9 * size);
      const doorEnds = new Set(json.doors.flatMap((d) => Array.from({ length: d.width * d.height }, (_, i) =>
        `${d.x + (i % d.width)} ${d.y + Math.floor(i / d.width)} ${d.side}`)));
      json.floor.forEach((row, y) => row.split("").forEach((c, x) => {
        if (c !== ".") return;
        assert.ok(!wallAt((x + 0.5) * size, (y + 0.5) * size), `a wall stands on floor ${x} ${y}`);
        for (const [dx, dy, side] of [[0, -1, "north"], [1, 0, "east"], [0, 1, "south"], [-1, 0, "west"]]) {
          const needs = !isFloor(x + dx, y + dy) && !doorEnds.has(`${x} ${y} ${side}`);
          assert.equal(wallAt((x + 0.5 + dx * 0.6) * size, (y + 0.5 + dy * 0.6) * size), needs, `the ${side} side of ${x} ${y}`);
        }
      }));

      const names = gltf.nodes.map((n) => n.name);
      for (const r of json.rooms) for (const name of [`room_${r.id}`, ...r.jobs.map((job) => `${job}_in_room_${r.id}`)]) assert.ok(names.includes(name), name);
      for (const d of json.doors) assert.ok(names.includes(d.leads_to === null ? `door_${d.id}_leads_outside` : `door_${d.id}_leads_to_${d.leads_to}`));

      // A maker's file may hold many meshes of one name. We may store each of them once, and no more.
      const count = (list) => list.reduce((n, { name }) => n.set(name, (n.get(name) ?? 0) + 1), new Map());
      const theirs = count(kit.pieces().flatMap((file) => file.meshes));
      for (const [name, n] of count(gltf.meshes)) assert.ok(n <= theirs.get(name), `the mesh ${name} is stored twice`);
    });

for (const map of maps)
  test(`${map.name}: props never block the way, even where every square may have one`, () => {
    const read = readMap(map.json);
    const all = { beside_walls: { share: 1 }, on_walls: { share: 1 }, underfoot: { share: 1 } };
    const { beside, onWalls, under } = dressingSpots(read, all);
    assert.ok(beside.length > 0, "no props at all");
    const taken = new Set(beside.map(({ x, y }) => `${x},${y}`));
    assert.equal(taken.size, beside.length);
    for (const { x, y } of jobSpots(read)) assert.ok(!taken.has(`${x},${y}`), "a prop stands on a job's square");
    for (const { x, y } of [...onWalls, ...under]) assert.ok(!taken.has(`${x},${y}`), "two props on one square");
    const reach = (blocked) => {
      const seen = new Set(), next = [];
      const visit = (x, y) => { const k = `${x},${y}`; if (read.isFloor(x, y) && !blocked.has(k) && !seen.has(k)) { seen.add(k); next.push([x, y]); } };
      const start = jobSpots(read)[0];
      visit(start.x, start.y);
      while (next.length) { const [x, y] = next.pop(); visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1); }
      return seen;
    };
    // Each square that you could walk to in the bare map, and that holds no prop, you can still walk to.
    const bare = reach(new Set()), dressed = reach(taken);
    for (const k of bare) assert.ok(taken.has(k) || dressed.has(k), `the way to ${k} is closed`);
  });

test("a part can have its own scale each way, and matte makes each material not metal", async () => {
  const kit = kits.find((k) => k.name === "kaykit-dungeon"), { floor, ...rest } = kit.json;
  const { gltf } = boxesOf((await run(maps[0], { ...kit, json: { ...rest, dressing: undefined, matte: true, floor: { file: [floor].flat()[0].file, scale: [1, 2, 1] } } }, "glb")).files[0].bytes);
  assert.deepEqual(gltf.nodes.find((n) => n.name.startsWith("floor_")).scale, [1, 2, 1]);
  assert.ok(gltf.materials.every((m) => m.pbrMetallicRoughness.metallicFactor === 0));
  assert.ok(!gltf.nodes.some((n) => n.name === "props"), "a kit without dressing has no props");
});

test("a foot lies in the rock, under each square of wall, and never on the floor", async () => {
  const kit = kits.find((k) => k.name === "kenney-nature"), map = readMap(maps[0].json);
  const { gltf } = boxesOf((await run(maps[0], kit, "glb")).files[0].bytes), size = kit.json.square, { move: [, , back], scale: [, , deep] } = kit.json.foot;
  const feet = gltf.nodes.filter((n) => n.name.startsWith("foot_"));
  assert.ok(back + deep / 2 <= 0, "it reaches onto the floor");
  let sides = 0;
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) for (const { dx, dy, name } of SIDES)
    if (map.isFloor(x, y) && !map.isFloor(x + dx, y + dy) && map.doorAt(x, y)?.side !== name) {
      sides++;
      const { translation: [u, , v] } = feet.find((n) => n.name === `foot_${name}_of_${x}_${y}`);
      assert.ok(!map.isFloor(Math.floor(u / size), Math.floor(v / size)), `${name} of ${x}, ${y}`);
    }
  assert.equal(feet.length, sides);
});

test("a kit can give a material its own color, and the rest keep theirs", async () => {
  const kit = kits.find((k) => k.name === "kenney-nature"), colorsOf = async (colors) =>
    Object.fromEntries(boxesOf((await run(maps[0], { ...kit, json: { ...kit.json, colors } }, "glb")).files[0].bytes).gltf.materials.map((m) => [m.name, m.pbrMetallicRoughness.baseColorFactor]));
  const [plain, green] = [await colorsOf(undefined), await colorsOf({ grass: "#00ff80" })];
  assert.deepEqual(green.grass, [0, 1, 0.21586, 1]);
  assert.deepEqual({ ...green, grass: 0 }, { ...plain, grass: 0 });
  await assert.rejects(colorsOf({ grass: "green" }), /must look like/);
});

test("Tiny Dungeon has an exact tile for each square of 11 maps, and says what the twelfth lacks", async () => {
  const kit = kits.find((k) => k.name === "tiny-dungeon");
  for (const map of maps) {
    const { misfits } = await run(map, kit, "tmj");
    assert.equal(misfits.length, map.name === "separate-4" ? 8 : 0, map.name);
  }
});

test("a sheet with gaps between its tiles has its columns counted right", async () => {
  const tiny = kits.find((k) => k.name === "tiny-dungeon");
  // Tiny Dungeon's sheet is 192 by 176, which 11 by 10 tiles fill with gaps of 1 pixel and an edge of 2.
  const { files } = await run(maps[0], { ...tiny, json: { ...tiny.json, margin: 2, spacing: 1, things: {}, face: undefined, doors: {}, rock: { plain: 0 }, floor: { plain: 48 } } }, "tmj");
  const [{ columns, tilecount, margin, spacing }] = JSON.parse(text(files[0].bytes)).tilesets;
  assert.deepEqual([columns, tilecount, margin, spacing], [11, 110, 2, 1]);
});

test("the same map and kit give the same bytes", async () => {
  for (const kit of kits) assert.deepEqual((await run(maps[7], kit)).files, (await run(maps[7], kit)).files);
});

test("what can't work is said in plain words", async () => {
  const tiny = kits.find((k) => k.name === "tiny-dungeon");
  assert.throws(() => readMap("null"), /found no map/);
  assert.throws(() => readMap('{"rooms": []}'), /needs floor, rooms and doors/);
  assert.throws(() => readMap({ width: 2, height: 1, floor: ["."], rooms: [], doors: [] }), /1 rows of 2 squares/);
  await assert.rejects(run(maps[0], { ...tiny, json: { ...tiny.json, kind: "voxels" } }), /"tiles" or "pieces"/);
  await assert.rejects(run(maps[0], tiny, "glb"), /gives tmj or tmx/);
  await assert.rejects(run(maps[0], { ...tiny, json: { ...tiny.json, floor: { plain: 0 } } }), /both as wall and/);
  await assert.rejects(run(maps[0], { ...tiny, json: { ...tiny.json, floor: { plain: 900 } } }), /its sheet has 132/);
});

test("other programs can unpack the zip", async (t) => {
  const { files } = await run(maps[0], kits.find((k) => k.name === "tiny-dungeon"), "tmj");
  const folder = mkdtempSync(join(tmpdir(), "zip-")), path = join(folder, "map.zip");
  writeFileSync(path, zip(files));
  try { execFileSync("unzip", ["-q", path, "-d", folder]); } catch (e) { if (e.code === "ENOENT") return t.skip("no unzip here"); throw e; }
  for (const { name, bytes } of files) assert.deepEqual(new Uint8Array(readFileSync(join(folder, name))), new Uint8Array(bytes));
});

test("the library uses nothing that a browser lacks", () => {
  for (const file of readdirSync(here("../src"))) assert.doesNotMatch(readFileSync(here(`../src/${file}`), "utf8"), /node:|require\(|Buffer|process\./);
});

test("a piece with a face on each side of a board shows one side at a time", async () => {
  // Where a model has both faces, a material that is drawn from both sides puts the two in the same place, and they flicker.
  for (const kit of kits.filter((k) => k.json.kind === "pieces")) {
    const { files: [{ bytes }] } = await run(maps[0], kit, "glb");
    const { gltf } = boxesOf(bytes), start = 28 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true);
    const list = (i) => {
      const { bufferView, byteOffset = 0, count, type, componentType } = gltf.accessors[i], view = gltf.bufferViews[bufferView];
      const [wide, size, read] = [type === "VEC3" ? 3 : 1, ...{ 5126: [4, "getFloat32"], 5125: [4, "getUint32"], 5123: [2, "getUint16"], 5121: [1, "getUint8"] }[componentType]];
      const data = new DataView(bytes.buffer, bytes.byteOffset + start + (view.byteOffset ?? 0) + byteOffset);
      return Array.from({ length: count }, (_, n) => Array.from({ length: wide }, (_, k) => data[read](n * (view.byteStride ?? wide * size) + k * size, true)));
    };
    for (const { name, primitives } of gltf.meshes) for (const { attributes, indices, material } of primitives) {
      if (!gltf.materials[material].doubleSided) continue;
      const spots = list(attributes.POSITION).map((p) => p.map((v) => v.toFixed(4)).join()), index = list(indices).flat(), faces = new Set();
      for (let i = 0; i < index.length; i += 3) {
        const face = index.slice(i, i + 3).map((n) => spots[n]);
        if (new Set(face).size < 3) continue;
        const key = face.sort().join(" ");
        assert.ok(!faces.has(key), `${kit.name}: ${name} has two faces in one place, both drawn`);
        faces.add(key);
      }
    }
  }
});

test("walls that cross have their tops at two heights", async () => {
  const kit = kits.find((k) => k.name === "kenney-town"), { files: [{ bytes }] } = await run(maps[0], kit, "glb");
  const { boxes } = boxesOf(bytes), tops = (side) => new Set(boxes.filter((b) => b.name.startsWith(`wall_${side}_`)).map((b) => b.hi[1].toFixed(4)));
  for (const a of ["north", "south"]) for (const b of ["east", "west"]) for (const top of tops(a)) assert.ok(!tops(b).has(top), `${a} and ${b} both reach ${top}`);
});
