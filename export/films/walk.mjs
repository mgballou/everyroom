// node films/walk.mjs GLB-FOLDER KITS OUT-FOLDER [wide|tall|quick] [first] [end]
// Renders the walk, one JPEG a frame. KITS is six ids, one for each room of the ring, in walking order.
// Each room and the hallway out of it show their own kit's export, so the next kit stands beyond each opening.
import { mkdir, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { open } from "./browser.mjs";
import { RING, loadMap, route } from "./path.mjs";
import { territory } from "./territory.mjs";

export const CUTS = {
  wide: { width: 1280, height: 720, lens: 62 },
  tall: { width: 720, height: 1280, lens: 82 },
  quick: { width: 640, height: 360, lens: 62 },
};
if (basename(process.argv[1]) === "walk.mjs") {
  const [glbs, list, out, cut = "wide", first = "0", end] = process.argv.slice(2);
  const kits = list.split(","), { width, height, lens } = CUTS[cut];
  if (kits.length !== RING.length) throw new Error(`Name ${RING.length} kits, one for each room of the ring.`);
  await mkdir(out, { recursive: true });
  const map = await loadMap(), { frames } = route(map), step = cut === "quick" ? 2 : 1;
  const { page, close } = await open("film.html", glbs, { width, height });
  try {
    await page.evaluate((m) => setUp(m), map);
    for (const id of new Set(kits)) await page.evaluate((k) => loadKit(k, `/files/${k}.glb`), id);
    await page.evaluate(([w, h]) => { size(w, h); light(); }, [width, height]);
    await page.evaluate((o) => dress(o), territory(map).map((row) => row.map((beat) => kits[beat])));
    console.log("drawn by", await page.evaluate(() => gpu()));
    const t0 = Date.now(), last = Math.min(frames.length, +(end ?? frames.length));
    for (let f = +first; f < last; f += step) {
      const jpeg = await page.evaluate(([p, v]) => { eye(p, v); return shot(0.93); }, [frames[f], { lens }]);
      await writeFile(`${out}/f${String(f / step).padStart(4, "0")}.jpg`, Buffer.from(jpeg, "base64"));
      if ((f / step) % 60 === 0) console.log(f, "of", last, `${((Date.now() - t0) / ((f - first) / step + 1)).toFixed(0)} ms a frame`);
    }
  } finally { await close(); }
}
