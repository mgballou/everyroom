// Runs the everyroom command as a person does: a folder laid out like the download, on the PATH.
//
//   node --test cli/                                    with the programs that Bazel built here, if there are any
//   EVERYROOM_PROGRAMS=/path/to/folder node --test cli/ with the five programs in that folder
//
// With neither, small stand-ins take the programs' place. They print what they were given, so those runs test the
// command and not the programs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";

const TREE = fileURLToPath(new URL("..", import.meta.url));
const NAMES = ["build_layout", "build_tiled", "build_room", "check_room", "list_floor"];
const isFile = (path) => existsSync(path) && statSync(path).isFile();
const given = process.env.EVERYROOM_PROGRAMS;
const source = (name) => (given ? join(given, name) : join(TREE, "bazel-bin", name, name));
const real = Boolean(given) || NAMES.every((name) => isFile(source(name)));

const STAND_IN = `#!/usr/bin/env node
const text = require("node:fs").readFileSync(0, "utf8"), name = require("node:path").basename(__filename);
const lines = text.split("\\n"), bad = lines.findIndex((line) => /^pth/.test(line)) + 1;
if (bad) { console.error("can't read line " + bad); process.exit(2); }
const builds = name.startsWith("build_");
if (builds) console.error("stand-in for " + name);
if (/^loops 4$/m.test(text)) { console.log(name === "build_room" ? "# no room" : "null"); process.exit(1); }
if (/^entrance 4 2$/m.test(text) && /^row 0 1 1 0 0$/m.test(text)) { name === "check_room" ? console.log("not valid") : console.error("not valid"); process.exit(1); }
if (name === "check_room") console.log("valid");
else if (name === "build_layout" && /^room_width 7 11$/m.test(text) && /seed 1\\n$/.test(text)) process.stdout.write(require("node:fs").readFileSync(__dirname + "/dungeon-1.json"));
else console.log(name + " read " + JSON.stringify(text));
`;

let box, home, work;
before(() => {
  box = mkdtempSync(join(tmpdir(), "everyroom-"));
  home = join(box, "everyroom-linux-x86_64");
  mkdirSync(join(home, "cli"), { recursive: true });
  for (const file of ["cli/everyroom.js", "cli/package.json", "export/src", "export/kits", "export/package.json", "examples"])
    cpSync(join(TREE, file), join(home, file), { recursive: true });
  symlinkSync("cli/everyroom.js", join(home, "everyroom"));
  for (const name of NAMES) {
    if (real) cpSync(source(name), join(home, name));
    else writeFileSync(join(home, name), STAND_IN);
    chmodSync(join(home, name), 0o755);
  }
  if (!real) cpSync(join(TREE, "export/test/maps/dungeon-1.json"), join(home, "dungeon-1.json"));
  console.log(real ? "with the real programs" : "with stand-ins for the programs");
});
after(() => rmSync(box, { recursive: true, force: true }));
beforeEach(() => { work = mkdtempSync(join(box, "work-")); });

const env = () => ({ ...process.env, PATH: `${home}:${process.env.PATH}` });
const everyroom = (args, input = "") => {
  const run = spawnSync("everyroom", args, { cwd: work, input, env: env() });
  assert.equal(run.error, undefined);
  return { code: run.status, out: run.stdout, says: run.stderr.toString() };
};
/** What the program itself prints for the same text. */
const bare = (name, text) => spawnSync(join(home, name), { input: text });
const example = (path) => readFileSync(join(home, "examples", path));
const DUNGEON = "layouts/dungeon.order", at = (path) => join(home, "examples", path);
const put = (name, text) => { writeFileSync(join(work, name), text); return name; };
const made = () => readdirSync(work).sort();
/** One mistake: exit 2, nothing on standard output, one line on the error output, no file, and no stack trace. */
const refuses = (args, ...says) => {
  const had = made(), run = everyroom(args);
  assert.equal(run.code, 2, run.says);
  assert.equal(run.out.length, 0);
  assert.equal(run.says.trimEnd().split("\n").length, 1, run.says);
  for (const each of says) assert.ok(run.says.includes(each), `${JSON.stringify(each)} is not in: ${run.says}`);
  assert.deepEqual(made(), had);
};

// --- The building actions ---

test("map: the file is what build_layout prints, byte for byte", () => {
  const run = everyroom(["map", "--order", at(DUNGEON), "--out", "map.json"]);
  assert.equal(run.code, 0, run.says);
  const want = bare("build_layout", example(DUNGEON));
  assert.equal(want.status, 0);
  assert.deepEqual(readFileSync(join(work, "map.json")), want.stdout);
  assert.deepEqual(readFileSync(join(work, "map.json")), readFileSync(join(TREE, "export/test/maps/dungeon-1.json")));
  assert.ok(run.says.includes(want.stderr.toString()));
});

test("map: with no --out it prints the map, byte for byte", () => {
  const run = everyroom(["map", "--order", at(DUNGEON)]);
  assert.equal(run.code, 0, run.says);
  assert.deepEqual(run.out, bare("build_layout", example(DUNGEON)).stdout);
});

test("map: --order - reads the order from standard input", () => {
  const run = everyroom(["map", "--order", "-", "--out", "map.json"], example(DUNGEON));
  assert.equal(run.code, 0, run.says);
  assert.deepEqual(readFileSync(join(work, "map.json")), bare("build_layout", example(DUNGEON)).stdout);
});

test("map: --seed replaces the order's seed", () => {
  const text = example("layouts/mine-north.order").toString();
  for (const order of [text, text.trimEnd()]) {
    const run = everyroom(["map", "--order", put("mine.order", order), "--seed", "4"]);
    assert.equal(run.code, 0, run.says);
    assert.deepEqual(run.out, bare("build_layout", `${text}seed 4\n`).stdout);
    if (real) assert.deepEqual(run.out, readFileSync(join(TREE, "export/test/maps/mine-north-4.json")));
  }
});

test("map: --out makes the folder it names", () => {
  assert.equal(everyroom(["map", "--order", at(DUNGEON), "--out", "maps/one/map.json"]).code, 0);
  assert.ok(isFile(join(work, "maps/one/map.json")));
});

test("tiled: the order and the tile set go to build_tiled together", () => {
  const run = everyroom(["tiled", "--order", at(DUNGEON), "--tiles", at("tiles/sides.tiles"), "--out", "tiled.json"]);
  assert.equal(run.code, 0, run.says);
  const want = bare("build_tiled", Buffer.concat([example(DUNGEON), example("tiles/sides.tiles")]));
  assert.equal(want.status, 0);
  assert.deepEqual(readFileSync(join(work, "tiled.json")), want.stdout);
});

test("tiled: the order may hold the tiles itself, and --seed works", () => {
  const text = example(DUNGEON) + "" + example("tiles/sides.tiles");
  const run = everyroom(["tiled", "--order", put("all.order", text), "--seed", "3"]);
  assert.equal(run.code, 0, run.says);
  assert.deepEqual(run.out, bare("build_tiled", `${text}seed 3\n`).stdout);
});

test("room, check and floor: a room goes through all three", () => {
  const built = everyroom(["room", "--order", at("plain.order"), "--seed", "2", "--out", "my.room"]);
  assert.equal(built.code, 0, built.says);
  const room = readFileSync(join(work, "my.room"));
  assert.deepEqual(room, bare("build_room", `${example("plain.order")}seed 2\n`).stdout);
  if (!real) return;  // a stand-in's room is no room
  const checked = everyroom(["check", "--room", "my.room"]);
  assert.deepEqual([checked.code, checked.out.toString()], [0, "valid\n"]);
  const floor = everyroom(["floor", "--room", "my.room"]);
  assert.equal(floor.code, 0);
  assert.deepEqual(floor.out, bare("list_floor", room).stdout);
});

test("check and floor: a room that isn't valid gives 1", () => {
  const checked = everyroom(["check", "--room", at("corner-only.room")]);
  assert.deepEqual([checked.code, checked.out.toString()], [1, "not valid\n"]);
  const floor = everyroom(["floor", "--room", at("corner-only.room"), "--out", "floor.txt"]);
  assert.deepEqual([floor.code, floor.out.length], [1, 0]);
  assert.deepEqual(made(), []);
});

test("check: --room - reads the room from standard input", () => {
  assert.equal(everyroom(["check", "--room", "-"], example("two-entrances.room")).code, 0);
});

test("no map: exit 1, one plain sentence, and no file", () => {
  const order = put("tight.order", `${example(DUNGEON)}loops 4\n`);
  const run = everyroom(["map", "--order", order, "--out", "map.json"]);
  assert.deepEqual([run.code, run.out.length], [1, 0]);
  assert.match(run.says, /found no map for this order.*--seed/);
  assert.deepEqual(made(), [order]);
  // With no --out the program's own answer goes through.
  const printed = everyroom(["map", "--order", order]);
  assert.deepEqual([printed.code, printed.out.toString()], [1, "null\n"]);
});

test("no map: a file from before stays as it was", () => {
  put("map.json", "before");
  assert.equal(everyroom(["map", "--order", put("tight.order", `${example(DUNGEON)}loops 4\n`), "--out", "map.json"]).code, 1);
  assert.equal(readFileSync(join(work, "map.json"), "utf8"), "before");
});

test("an order that it can't read: exit 2, the line and its file, and no output", () => {
  const run = everyroom(["map", "--order", put("bad.order", "path 5\npth 6\n"), "--out", "map.json"]);
  assert.deepEqual([run.code, run.out.length], [2, 0]);
  assert.match(run.says, /can't read line 2\n/);
  assert.match(run.says, /Line 2 of bad\.order is "pth 6"/);
  assert.deepEqual(made(), ["bad.order"]);
});

test("a tile set that it can't read: the line is counted in its own file", () => {
  const run = everyroom(["tiled", "--order", at(DUNGEON), "--tiles", put("bad.tiles", "# mine\ntile 0 0 0 0 floor\npth\n")]);
  assert.equal(run.code, 2);
  assert.match(run.says, /Line 3 of bad\.tiles is "pth"/);
});

// --- Exporting ---

const MAP = join(TREE, "export/test/maps/dungeon-1.json");
test("export: a kit by its name gives a 3D scene", () => {
  const run = everyroom(["export", "--map", MAP, "--kit", "kaykit-dungeon", "--out", "out/map.glb"]);
  assert.equal(run.code, 0, run.says);
  assert.equal(readFileSync(join(work, "out/map.glb")).subarray(0, 4).toString(), "glTF");
  assert.match(run.out.toString(), /^out\/map\.glb  \d+ KB\n$/);
});

test("export: a kit by its path gives the same Tiled map as by its name, with its sheet", () => {
  cpSync(join(home, "export/kits/tiny-dungeon"), join(work, "mine"), { recursive: true });
  assert.equal(everyroom(["export", "--map", MAP, "--kit", "tiny-dungeon", "--out", "a/map.tmj"]).code, 0);
  assert.equal(everyroom(["export", "--map", MAP, "--kit", "mine/kit.json", "--out", "b/map.tmj"]).code, 0);
  assert.deepEqual(readFileSync(join(work, "a/map.tmj")), readFileSync(join(work, "b/map.tmj")));
  const { image } = JSON.parse(readFileSync(join(work, "mine/kit.json"), "utf8"));
  assert.deepEqual(readFileSync(join(work, "a", image)), readFileSync(join(work, "mine", image)));
});

test("export: .tmx works too, and the map can come from standard input", () => {
  const run = everyroom(["export", "--map", "-", "--kit", "tiny-dungeon", "--out", "map.tmx"], readFileSync(MAP));
  assert.equal(run.code, 0, run.says);
  assert.match(readFileSync(join(work, "map.tmx"), "utf8"), /^<\?xml/);
});

test("export: every kit that comes with it works by name", () => {
  for (const kit of readdirSync(join(home, "export/kits"))) {
    const tiles = JSON.parse(readFileSync(join(home, "export/kits", kit, "kit.json"), "utf8")).kind === "tiles";
    const out = `${kit}${tiles ? ".tmj" : ".glb"}`, run = everyroom(["export", "--map", MAP, "--kit", kit, "--out", out]);
    assert.equal(run.code, 0, `${kit}: ${run.says}`);
    assert.ok(isFile(join(work, out)));
  }
});

test("export: a file that says null gives 1 and no file", () => {
  const run = everyroom(["export", "--map", put("map.json", "null\n"), "--kit", "tiny-dungeon", "--out", "map.tmj"]);
  assert.deepEqual([run.code, run.out.length], [1, 0]);
  assert.match(run.says, /map\.json holds no map/);
  assert.deepEqual(made(), ["map.json"]);
});

test("export: mistakes each get one sentence", () => {
  const to = (kit, out) => ["export", "--map", MAP, "--kit", kit, "--out", out];
  refuses(to("kaykit-dungon", "map.glb"), 'no kit named "kaykit-dungon"', "kaykit-dungeon", "tiny-town", "kit.json");
  refuses(to("mine/kit.json", "map.glb"), "no file mine/kit.json", "--kit");
  refuses(to("kaykit-dungeon", "map.tmj"), "3D", "--out map.glb");
  refuses(to("tiny-dungeon", "map.glb"), "2D", "--out map.tmj");
  refuses(to("tiny-dungeon", "map"), "--out map.tmj");
  refuses(to(put("kit.json", "{"), "map.glb"), "kit.json isn't JSON");
  refuses(["export", "--map", put("notes.txt", "hello"), "--kit", "tiny-dungeon", "--out", "a.tmj"], "notes.txt isn't a map");
  refuses(["export", "--map", put("other.json", "{}"), "--kit", "tiny-dungeon", "--out", "a.tmj"], "other.json isn't a map");
});

test("export: a kit without its art names the missing file", () => {
  put("kit.json", readFileSync(join(home, "export/kits/tiny-dungeon/kit.json")));
  const { image } = JSON.parse(readFileSync(join(work, "kit.json"), "utf8"));
  refuses(["export", "--map", MAP, "--kit", "./kit.json", "--out", "map.tmj"], image, "kit.json");
});

test("export: a kit that the exporter can't use", () => {
  refuses(["export", "--map", MAP, "--kit", put("kit.json", '{"kind": "pieces"}'), "--out", "map.glb"], "can't use the kit kit.json");
  refuses(["export", "--map", MAP, "--kit", put("kit.json", "null"), "--out", "map.glb"], "kit.json isn't a kit");
});

test("a reader that stops early, as head does, gets no stack trace", () => {
  const run = spawnSync("sh", ["-c", `everyroom map --order ${at(DUNGEON)} | true`], { env: env() });
  assert.doesNotMatch(run.stderr.toString(), /EPIPE/);
});

test("standard input that is left non-blocking and comes late is read all the same", () => {
  const late = `import os, subprocess, sys, time
r, w = os.pipe()
os.set_blocking(r, False)
run = subprocess.Popen(["everyroom", "map", "--order", "-", "--out", "map.json"], stdin=r)
time.sleep(0.5)
os.write(w, sys.stdin.buffer.read())
os.close(w)
sys.exit(run.wait())`;
  const run = spawnSync("python3", ["-c", late], { cwd: work, input: example(DUNGEON), env: env() });
  assert.equal(run.status, 0, run.stderr.toString());
  assert.deepEqual(readFileSync(join(work, "map.json")), bare("build_layout", example(DUNGEON)).stdout);
});

test("map: --out - prints the map, as leaving it out does", () => {
  const run = everyroom(["map", "--order", at(DUNGEON), "--out", "-"]);
  assert.equal(run.code, 0, run.says);
  assert.deepEqual(run.out, bare("build_layout", example(DUNGEON)).stdout);
  assert.deepEqual(made(), []);
});

test("a map that can't be printed gives 2, which is not the code for no map, and one sentence", () => {
  const run = spawnSync("sh", ["-c", `everyroom map --order "${at(DUNGEON)}" > /dev/full`], { env: env() });
  assert.equal(run.status, 2);
  assert.match(run.stderr.toString(), /Everyroom can't print the result: .*\.\n$/);
  assert.doesNotMatch(run.stderr.toString(), /\n\s+at /);
});

// --- What a person types wrong ---

test("a missing flag, an unknown one, and a flag with nothing after it", () => {
  refuses(["map"], "everyroom map needs --order", "everyroom map --order");
  refuses(["export", "--map", MAP], "needs --kit and --out", "everyroom export --map");
  refuses(["check"], "needs --room");
  refuses(["map", "--ordr", "x"], 'no flag "--ordr"', "--order", "--seed", "--out");
  refuses(["check", "--room", "x", "--seed", "1"], 'no flag "--seed"', "--room");
  refuses(["map", "--order", "--out", "map.json"], "--order needs a file after it");
  refuses(["map", "--order"], "--order needs a file after it");
  refuses(["map", "--order="], "--order needs a file after it");
  refuses(["map", at(DUNGEON)], "Put a flag before", "everyroom map --order");
});

test("a seed that isn't a whole number", () => {
  for (const seed of ["abc", "1.5", "-1", "18446744073709551616"])
    refuses(["map", "--order", at(DUNGEON), "--seed", seed], "whole number", "--seed 7");
  assert.equal(everyroom(["map", "--order", at(DUNGEON), "--seed", "18446744073709551615"]).code, 0);
});

test("a missing file", () => {
  refuses(["map", "--order", "none.order", "--out", "map.json"], "no file none.order", "--order");
  refuses(["tiled", "--order", at(DUNGEON), "--tiles", "none.tiles"], "no file none.tiles", "--tiles");
  refuses(["check", "--room", "none.room"], "no file none.room", "--room");
  refuses(["export", "--map", "none.json", "--kit", "tiny-dungeon", "--out", "a.tmj"], "no file none.json", "--map");
  mkdirSync(join(work, "folder"));
  refuses(["map", "--order", "folder"], "folder is a folder", "--order");
});

test("an order with no tiles", () => {
  refuses(["tiled", "--order", at(DUNGEON)], "no tiles", "--tiles");
});

test("a place that it can't write to", () => {
  put("file", "");
  const run = everyroom(["map", "--order", at(DUNGEON), "--out", "file/map.json"]);
  assert.equal(run.code, 2);
  assert.match(run.says, /can't write file\/map\.json/);
  assert.doesNotMatch(run.says, /\n\s+at /);
});

test("an unknown action, and none at all", () => {
  refuses(["mpa"], 'no action "mpa"', "map", "export", "tiled", "room", "check", "floor");
  const none = everyroom([]);
  assert.equal(none.code, 2);
  assert.match(none.out.toString() + none.says, /everyroom map/);
});

test("help is short, has a real example, and comes for each action", () => {
  for (const args of [["--help"], ["-h"], ["help"]]) {
    const run = everyroom(args);
    assert.equal(run.code, 0);
    for (const action of ["map", "export", "tiled", "room", "check", "floor"]) assert.match(run.out.toString(), new RegExp(`^  ${action} `, "m"));
  }
  for (const action of ["map", "export", "tiled", "room", "check", "floor"]) {
    const { code, out } = everyroom([action, "--help"]), text = out.toString();
    assert.equal(code, 0);
    assert.ok(text.split("\n").length <= 16, text);
    assert.ok(Math.max(...text.split("\n").map((line) => line.length)) <= 112, text);
    const line = text.split("\n").find((each) => each.startsWith(`  everyroom ${action} --`));
    if (action === "export") cpSync(MAP, join(home, "map.json"));
    if (/my\.room/.test(line) && action !== "room") cpSync(at("two-entrances.room"), join(home, "my.room"));
    // The example runs as it stands, in the folder that a person unpacks.
    const run = spawnSync("sh", ["-c", line], { cwd: home, env: env() });
    assert.equal(run.status, 0, `${line}\n${run.stderr}`);
  }
});

test("a link to the command from another folder works", () => {
  symlinkSync(join(home, "everyroom"), join(work, "er"));
  const run = spawnSync(join(work, "er"), ["map", "--order", at(DUNGEON)], { cwd: work });
  assert.equal(run.status, 0, run.stderr.toString());
});

test("with a program gone, it says so", () => {
  const lone = join(work, "lone");
  mkdirSync(join(lone, "cli"), { recursive: true });
  for (const file of ["cli/everyroom.js", "cli/package.json"]) cpSync(join(TREE, file), join(lone, file));
  const run = spawnSync("node", [join(lone, "cli/everyroom.js"), "map", "--order", at(DUNGEON)], { cwd: work });
  assert.equal(run.status, 2);
  assert.match(run.stderr.toString(), /^There is no build_layout in .*\n$/);
});
