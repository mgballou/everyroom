#!/usr/bin/env node
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { exportMap } from "./src/index.js";

const HELP = `Turns a map's JSON into a file that game tools open. This exporter is tested, not proved.

  node cli.js MAP.json KIT.json OUT

OUT ends in .tmj or .tmx for a Tiled map, which needs a kit of tiles, or in .glb for a glTF file, which needs a kit
of 3D pieces. A Tiled map's sheet of tiles is written beside it.`;

const [mapPath, kitPath, out] = process.argv.slice(2);
if (!out) {
  console.log(HELP);
  process.exit(mapPath === "--help" ? 0 : 2);
}
try {
  const folder = dirname(kitPath), format = extname(out).slice(1);
  const { files, misfits } = await exportMap({
    map: await readFile(mapPath, "utf8"), kit: await readFile(kitPath, "utf8"),
    read: (path) => readFile(join(folder, path)), format, name: basename(out, extname(out)),
  });
  await mkdir(dirname(out), { recursive: true });
  for (const { name, bytes } of files) {
    await writeFile(join(dirname(out), name), bytes);
    console.log(`${join(dirname(out), name)}  ${(bytes.length / 1024).toFixed(0)} KB`);
  }
  if (misfits.length) {
    const needs = [...new Set(misfits.map((m) => m.needs))].join("; ");
    console.log(`On ${misfits.length} squares of wall the kit has no exact tile, so a near one is there. It lacks: ${needs}`);
  }
} catch (error) {
  console.error(`No file: ${error.message}`);
  process.exit(1);
}
