import { readFile } from "node:fs/promises";
import { open } from "./browser.mjs";
const dir = process.argv[2], outDir = process.argv[3];
const map = JSON.parse(await readFile(dir + "/mine-north-4.json", "utf8"));
const bytes = await readFile(dir + "/mine-4.glb");
const s = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()).nodes[0].extras.square;
console.log("square", s);
const { page, close } = await open("three.html", dir, { width: 1600, height: 900 });
await page.evaluate(() => load("/files/mine-4.glb", "#17141c"));
await page.evaluate(() => mood("#2b2838", 18, 70));
const w = map.width * s, h = map.height * s;
const views = {
  "eye-start": { turn: 0, pitch: 4, look: [28.5 * s, 1.0, 27 * s], far: 10 * s, lens: 62 },
  "eye-fight": { turn: 20, pitch: 6, look: [27 * s, 0.8, 15 * s], far: 11 * s, lens: 62 },
  "eye-hall": { turn: -90, pitch: 5, look: [16 * s, 1.0, 16 * s], far: 12 * s, lens: 62 },
};
for (const [name, v] of Object.entries(views)) {
  await page.evaluate((a) => draw(...a), [v, [w, h], 1600, 900]);
  await page.screenshot({ path: `${outDir}/mine-4-${name}.png` });
  console.log(name);
}
await close();
