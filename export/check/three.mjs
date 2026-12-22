// node check/three.mjs MAP.json FILE.glb [PICTURES.png]
// Opens a .glb with three.js in a headless browser, reads floor and walls back with rays, and takes pictures.
import { readFile } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { readMap } from "../src/index.js";
import { open } from "./browser.mjs";
import { compare } from "./compare.mjs";

const [mapPath, file, out] = process.argv.slice(2);
const map = readMap(await readFile(mapPath, "utf8"));
const { page, close } = await open("three.html", dirname(file), { width: 1600, height: 1600 });
try {
  const loaded = await page.evaluate(([url]) => load(url, "#17141c"), [`/files/${basename(file)}`]);
  const square = JSON.parse(await glbJson(file)).nodes[0].extras.square;
  const found = await page.evaluate(([w, h, s]) => readBack(w, h, s), [map.width, map.height, square]);
  const { ok, lines } = compare(map, found);
  console.log(`three.js r${loaded.three}: ${loaded.meshes} meshes, ${loaded.triangles} triangles`);
  for (const line of lines) console.log(line);
  console.log((await page.evaluate(() => names())).map((n) => n.name).join(", "));
  if (out) {
    const w = map.width * square, h = map.height * square, scale = 32 / square;
    await page.setViewportSize({ width: w * scale, height: h * scale });
    await page.evaluate((a) => draw(...a), ["top", [w, h], w * scale, h * scale]);
    await page.screenshot({ path: out.replace(/\.png$/, "-top.png") });
    await page.setViewportSize({ width: 1600, height: 1300 });
    await page.evaluate((a) => draw(...a), [{ turn: 28, pitch: 50 }, [w, h], 1600, 1300]);
    await page.screenshot({ path: out.replace(/\.png$/, "-angle.png") });
  }
  process.exitCode = ok ? 0 : 1;
} finally {
  await close();
}

async function glbJson(path) {
  const bytes = await readFile(path);
  return bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString();
}
