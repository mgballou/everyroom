#!/usr/bin/env node
// Unproved. The everyroom command: it hands an order to a proved program and passes on what that prints, or hands a
// map to the exporter. everyroom.js is this file compiled with `npm run build`; edit this one.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HOME = fileURLToPath(new URL("..", import.meta.url)), KITS = join(HOME, "export", "kits");
const ORDERS = "https://github.com/mgballou/everyroom/blob/main/docs";

/** Something to put right in what a person typed or gave. It ends the command with 2, or with 1 for "no map". */
class Problem extends Error {
  constructor(message: string, readonly code = 2) { super(message); }
}

type Flag = "order" | "tiles" | "room" | "seed" | "map" | "kit" | "out";
type Given = Partial<Record<Flag, string>>;
interface Action {
  does: string;
  needs: Flag[];
  takes: Flag[];
  example: string;
  /** What each flag is, and any last words. */
  help: Partial<Record<Flag, string>>;
  more?: () => string;
  run: (given: Given) => number | Promise<number>;
}

const ORDER = "Your order: a text file, or - for standard input";
const seedFor = (what: string) => `Another number, another ${what}. It replaces the order's seed`;
const outFor = (what: string) => `The file to write. Without it, the ${what} is printed`;
const EXAMPLE = "examples/layouts/dungeon.order";

const ACTIONS: Record<string, Action> = {
  map: {
    does: "Make a map from an order", needs: ["order"], takes: ["seed", "out"],
    example: `--order ${EXAMPLE} --out map.json`,
    help: { order: ORDER, seed: seedFor("map"), out: outFor("map") },
    more: () => `What an order can say: ${ORDERS}/maps.md#ask-for-a-map`,
    run: (given) => build("build_layout", "map", orderOf(given), given),
  },
  export: {
    does: "Turn a map into a 3D scene or a Tiled map", needs: ["map", "kit", "out"], takes: [],
    example: "--map map.json --kit kaykit-dungeon --out map.glb",
    help: { map: "A map from everyroom map, or - for standard input", kit: "The art: a kit's name, or the path to a kit.json", out: ".glb for a 3D kit, .tmj or .tmx for a 2D one" },
    more: () => `3D kits: ${kitsOf("pieces").join(", ")}\n2D kits: ${kitsOf("tiles").join(", ")}`,
    run: exportFile,
  },
  tiled: {
    does: "Make a map with your own tile set", needs: ["order"], takes: ["tiles", "seed", "out"],
    example: `--order ${EXAMPLE} --tiles examples/tiles/sides.tiles --out tiled.json`,
    help: { order: ORDER, tiles: "Your tile set, unless the order holds it", seed: seedFor("map"), out: outFor("map") },
    more: () => `What a tile set can say: ${ORDERS}/tiled-maps.md#ask-for-a-tiled-map`,
    run: tiled,
  },
  room: {
    does: "Fill one room with tiles that fit", needs: ["order"], takes: ["seed", "out"],
    example: "--order examples/plain.order --out my.room",
    help: { order: ORDER, seed: seedFor("room"), out: outFor("room") },
    more: () => `What an order for a room can say: ${ORDERS}/rooms.md#ask-for-a-room`,
    run: (given) => build("build_room", "room", orderOf(given), given),
  },
  check: {
    does: "Say whether a room is valid", needs: ["room"], takes: [],
    example: "--room my.room",
    help: { room: "A room from everyroom room, or - for standard input" },
    run: (given) => build("check_room", "room", [read(given.room!, "room")], given),
  },
  floor: {
    does: "List the squares of a room that you can walk to", needs: ["room"], takes: ["out"],
    example: "--room my.room",
    help: { room: "A room from everyroom room, or - for standard input", out: outFor("list") },
    run: (given) => build("list_floor", "room", [read(given.room!, "room")], given),
  },
};

// --- Files ---

interface Text { name: string; bytes: Buffer }

/** All of standard input. readFileSync(0) fails if another program left it non-blocking, so this waits and reads on. */
function readTyped(): Buffer {
  const parts: Buffer[] = [], part = Buffer.alloc(65536), pause = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    try {
      const length = readSync(0, part);
      if (length === 0) return Buffer.concat(parts);
      parts.push(Buffer.from(part.subarray(0, length)));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EAGAIN") throw error;
      Atomics.wait(pause, 0, 0, 20);
    }
  }
}

/** The file that a flag names, or standard input for `-`. */
function read(path: string, flag: Flag): Text {
  const name = path === "-" ? "standard input" : path;
  try {
    return { name, bytes: path === "-" ? readTyped() : readFileSync(path) };
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (code === "ENOENT") throw new Problem(`There is no file ${path}. Type the path to one after --${flag}.`);
    if (code === "EISDIR") throw new Problem(`${name} is a folder. Type the path to a file after --${flag}.`);
    throw new Problem(`Everyroom can't read ${name}: ${message}.`);
  }
}

function write(path: string, bytes: Uint8Array) {
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
  } catch (error) {
    throw new Problem(`Everyroom can't write ${path}: ${(error as Error).message}.`);
  }
  console.log(`${path}  ${Math.ceil(bytes.length / 1024)} KB`);
}

// --- The proved programs ---

const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

/** Beside this command in the download, or where Bazel puts it. In the source, a folder has the program's name. */
function programOf(name: string): string {
  const path = [join(HOME, name), join(HOME, "bazel-bin", name, name)].find(isFile);
  if (!path) throw new Problem(`There is no ${name} in ${HOME}. Unpack the whole download again, or build it: ${ORDERS}/build.md`);
  return path;
}

const orderOf = ({ order }: Given) => [read(order!, "order")];

function tiled(given: Given): number {
  const parts = orderOf(given);
  if (given.tiles !== undefined) parts.push(read(given.tiles, "tiles"));
  if (!parts.some(({ bytes }) => /^\s*tile\s/m.test(bytes.toString())))
    throw new Problem("This order has no tiles. Add a tile set, such as --tiles examples/tiles/sides.tiles.");
  return build("build_tiled", "map", parts, given);
}

/** Gives the parts to a program as one text, and passes on what it prints. Nothing is written unless it gives 0. */
function build(name: string, gives: string, parts: Text[], { seed, out }: Given): number {
  // The programs take the later line where one comes twice, so the seed goes last.
  if (seed !== undefined) parts = [...parts, { name: "--seed", bytes: Buffer.from(`seed ${seed}\n`) }];
  const input = parts.length === 1 ? parts[0]!.bytes : Buffer.concat(parts.map(whole));
  const run = spawnSync(programOf(name), { input, maxBuffer: Infinity });
  if (run.status === null) throw new Problem(`${name} can't run here (${run.signal ?? run.error?.message}). It needs x86-64 Linux with AVX2.`);
  process.stderr.write(run.stderr);
  if (run.status === 2) {
    const line = whereabouts(parts, Number(/can't read line (\d+)/.exec(run.stderr.toString())?.[1]));
    if (line) console.error(line);
  }
  if (out === undefined) process.stdout.write(run.stdout);
  else if (run.status === 0) write(out, run.stdout);
  if (run.status === 1 && name.startsWith("build_"))
    console.error(`Everyroom found no ${gives} for this order${out === undefined ? "" : `, so it did not write ${out}`}. Try another --seed.`);
  return run.status;
}

/** A part's bytes, with an end to its last line. */
const whole = ({ bytes }: Text) => (bytes.length === 0 || bytes.at(-1) === 10 ? bytes : Buffer.concat([bytes, Buffer.from("\n")]));

/** Which line of which file is the program's bad line. */
function whereabouts(parts: Text[], line: number): string | undefined {
  for (const part of parts) {
    const lines = whole(part).toString().split("\n").slice(0, -1);
    if (line <= lines.length) return `Line ${line} of ${part.name} is ${JSON.stringify(lines[line - 1])}. Change that line and run it again.`;
    line -= lines.length;
  }
  return undefined;
}

// --- The exporter ---

type Kind = "tiles" | "pieces";
interface Exporter {
  FORMATS: Record<Kind, string[]>;
  readMap(json: string): unknown;
  exportMap(ask: { map: string; kit: Kit; read: (path: string) => Uint8Array; format: string; name: string }):
    Promise<{ files: { name: string; bytes: Uint8Array }[]; misfits: { needs: string }[] }>;
}
interface Kit { kind: Kind }

const kitFile = (name: string) => join(KITS, name, "kit.json");
const kits = () => readdirSync(KITS).filter((name) => isFile(kitFile(name)));
const kitsOf = (kind: Kind) => kits().filter((name) => (JSON.parse(readFileSync(kitFile(name), "utf8")) as Kit).kind === kind);

function json(text: string, name: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Problem(`${name} isn't JSON: ${(error as Error).message}.`);
  }
}

async function exportFile({ map, kit, out }: Given): Promise<number> {
  const { FORMATS, readMap, exportMap } = await import(new URL("../export/src/index.js", import.meta.url).href) as Exporter;

  const named = kits().includes(kit!);
  if (!named && !/[/\\]|\.json$/.test(kit!)) throw new Problem(`There is no kit named "${kit}". Type ${kits().join(", ")}, or the path to a kit.json.`);
  const path = named ? kitFile(kit!) : kit!;
  const art = json(read(path, "kit").bytes.toString(), path) as Kit, formats = FORMATS[art?.kind];
  if (!formats) throw new Problem(`${path} isn't a kit: its "kind" should be "tiles" or "pieces".`);
  const format = extname(out!).slice(1), name = basename(out!, extname(out!));
  if (!formats.includes(format)) {
    const good = formats.map((each) => `--out ${join(dirname(out!), name)}.${each}`).join(" or ");
    throw new Problem(`${kit} is a ${art.kind === "tiles" ? "2D" : "3D"} kit. Type ${good}.`);
  }

  const { name: from, bytes } = read(map!, "map"), text = bytes.toString();
  if (text.trim() === "null") throw new Problem(`${from} holds no map. Make one with everyroom map and another --seed.`, 1);
  try {
    readMap(text);
  } catch {
    throw new Problem(`${from} isn't a map. Make one with everyroom map.`);
  }
  const readPiece = (piece: string) => {
    try {
      return readFileSync(join(dirname(path), piece));
    } catch {
      throw new Problem(`The kit ${path} names ${piece}, and that file isn't beside it.`);
    }
  };
  const { files, misfits } = await exportMap({ map: text, kit: art, format, name, read: readPiece }).catch((error: Error) => {
    throw error instanceof Problem ? error : new Problem(`Everyroom can't use the kit ${path}: ${error.message}`);
  });
  for (const file of files) write(join(dirname(out!), file.name), file.bytes);
  if (misfits.length) {
    const needs = [...new Set(misfits.map((each) => each.needs))].join("; ");
    console.log(`On ${misfits.length} squares of wall the kit has no exact tile, so a near one is there. It lacks: ${needs}`);
  }
  return 0;
}

// --- What a person types ---

const list = (words: string[]) => words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
const flags = (names: Flag[]) => list(names.map((name) => `--${name}`));
const usage = (name: string) => `everyroom ${name} ${ACTIONS[name]!.example}`;

const HELP = `Maps for 2D and 3D games, with a way into every room.

${Object.entries(ACTIONS).map(([name, { does }]) => `  ${name.padEnd(8)}${does}`).join("\n")}

For example:
  ${usage("map")}

everyroom ACTION --help tells you more.`;

function helpFor(name: string): string {
  const { does, needs, takes, help, more } = ACTIONS[name]!;
  const row = (flag: Flag) => `  --${flag.padEnd(7)}${help[flag]}${takes.includes(flag) ? " (optional)" : ""}`;
  return [`${does}.`, "", `  ${usage(name)}`, "", ...[...needs, ...takes].map(row), ...(more ? ["", more()] : [])].join("\n");
}

function readFlags(name: string, args: string[]): Given | "help" {
  const { needs, takes } = ACTIONS[name]!, known = [...needs, ...takes], given: Given = {};
  const options = Object.fromEntries(known.map((flag) => [flag, { type: "string" as const }]));
  const { tokens } = parseArgs({ args, options: { ...options, help: { type: "boolean", short: "h" } }, strict: false, tokens: true });
  if (tokens.some((token) => token.kind === "option" && token.name === "help")) return "help";
  for (const token of tokens) {
    if (token.kind === "option-terminator") continue;
    if (token.kind === "positional") throw new Problem(`Put a flag before ${token.value}, as in: ${usage(name)}`);
    const flag = known.find((each) => each === token.name);
    if (!flag) throw new Problem(`everyroom ${name} has no flag "${token.rawName}". It takes ${flags(known)}.`);
    if (flag === "seed" && !(/^\d+$/.test(token.value ?? "") && BigInt(token.value!) < 2n ** 64n))
      throw new Problem("--seed needs a whole number after it, such as --seed 7.");
    if (!token.value || (!token.inlineValue && token.value.startsWith("--")))
      throw new Problem(`--${flag} needs a ${flag === "kit" ? "kit" : "file"} after it, as in: ${usage(name)}`);
    given[flag] = token.value;
  }
  if (given.out === "-" && takes.includes("out")) delete given.out;  // the result is printed
  const missing = needs.filter((flag) => given[flag] === undefined);
  if (missing.length) throw new Problem(`everyroom ${name} needs ${flags(missing)}, as in: ${usage(name)}`);
  return given;
}

async function main([name, ...args]: string[]): Promise<number> {
  if (name === undefined || ["--help", "-h", "help"].includes(name)) {
    console.log(HELP);
    return name === undefined ? 2 : 0;
  }
  if (!Object.hasOwn(ACTIONS, name)) throw new Problem(`There is no action "${name}". Type everyroom and one of these: ${Object.keys(ACTIONS).join(", ")}.`);
  const given = readFlags(name, args);
  if (given === "help") {
    console.log(helpFor(name));
    return 0;
  }
  return ACTIONS[name]!.run(given);
}

// A reader that stops early, as `| head` does, is no fault.
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EPIPE") return;
  console.error(`Everyroom can't print the result: ${error.message}.`);
  process.exit(2);
});
try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof Problem)) throw error;
  console.error(error.message);
  process.exitCode = error.code;
}
