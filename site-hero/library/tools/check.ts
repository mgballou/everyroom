// Unproved. Unpacks every order from the library's files, through reader.js, and compares it with what build_layout
// printed, byte for byte. With a second path, it also writes what it unpacked, for check.py.
//
//   node tools/check.ts <printed.jsonl.gz> [<unpacked.jsonl.gz>]
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { openLibrary } from "../reader.js";
import { asks, readPrinted } from "./pack.ts";

const library = join(dirname(fileURLToPath(import.meta.url)), "..");
const [input, output] = process.argv.slice(2);
const printed = readPrinted(input!);
let fetched = 0;
const opened = await openLibrary(async (name) => {
  fetched++;
  return new Uint8Array(await readFile(join(library, name)));
});
let same = 0, maps = 0, none = 0;
const lines: string[] = [];
for (const ask of asks(opened.grid)) {
  const order = opened.order(ask), text = await opened.map(ask);
  if (text !== printed.get(order)) throw new Error(`Not what the program printed:\n${order}`);
  same++;
  if (opened.has(ask)) maps++;
  else none++;
  lines.push(JSON.stringify({ order, exit: opened.has(ask) ? 0 : 1, stdout: text }));
}
if (same !== printed.size) throw new Error(`Unpacked ${same} orders, but the program was asked for ${printed.size}.`);
if (output) await writeFile(output, gzipSync(`${lines.join("\n")}\n`));
console.log(`${same} of ${printed.size} orders came back byte for byte: ${maps} maps and ${none} with none, from ${fetched} files`);
