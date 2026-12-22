// The whole library. It uses only what both Node and browsers have, and needs no other package.

import { readMap } from "./map.js";
import { pngSize, toTiled, toTmx } from "./tiled.js";
import { toGlb } from "./gltf.js";
import { zip } from "./zip.js";

export { readMap, jobSpots } from "./map.js";
export { toTiled, toTmx, pngSize } from "./tiled.js";
export { toGlb } from "./gltf.js";
export { zip } from "./zip.js";

/** What each kind of kit can be turned into. */
export const FORMATS = { tiles: ["tmj", "tmx"], pieces: ["glb"] };

/**
 * Turns a map into files to download.
 *
 * map: the map's JSON, as text or as an object. kit: the kit file, as text or as an object.
 * read(path): gives the bytes of a file that the kit names, as a Uint8Array or a promise of one.
 * format: "tmj", "tmx" or "glb". name: what to call the files.
 *
 * Gives { files, misfits }. files is a list of { name, bytes }. A .glb comes alone. A Tiled map comes with the art's
 * sheet, and `zip` packs both into one download. misfits lists the squares for which the kit has no exact tile.
 */
export async function exportMap({ map: mapJson, kit: kitJson, read, format, name = "map" }) {
  const map = readMap(mapJson), kit = typeof kitJson === "string" ? JSON.parse(kitJson) : kitJson;
  const formats = FORMATS[kit.kind];
  if (!formats) throw new Error(`A kit's kind is "tiles" or "pieces", not ${JSON.stringify(kit.kind)}.`);
  format ??= formats[0];
  if (!formats.includes(format)) throw new Error(`A kit of ${kit.kind} gives ${formats.join(" or ")}, not ${format}.`);

  if (kit.kind === "pieces") return { files: [{ name: `${name}.glb`, bytes: await toGlb(map, kit, read) }], misfits: [] };

  const sheet = await read(kit.image), image = kit.image.split("/").pop();
  const { tiled, misfits } = toTiled(map, kit, pngSize(sheet), image);
  const text = format === "tmx" ? toTmx(tiled) : JSON.stringify(tiled);
  return { files: [{ name: `${name}.${format}`, bytes: new TextEncoder().encode(text) }, { name: image, bytes: sheet }], misfits };
}
