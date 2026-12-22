// node films/near.mjs GLB-FOLDER KITS [wide|tall] [PATH.mjs]   Counts the frames where a wall fills the picture, for each kit's whole walk and for the film.
// PATH.mjs is another walk to count, in place of films/path.mjs. OUT=file.json keeps the figures of every frame.
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { open } from "./browser.mjs";
import * as ours from "./path.mjs";

const OLD = { wide: { lens: 62, dip: 5 }, tall: { lens: 82, dip: 14 } }; // how the first film was held
const CLOSE = 2.5, AWAY = 5; // squares. A square is two meters
const [glbs, list, cut = "wide", other] = process.argv.slice(2), { route, VIEW } = other ? await import(resolve(other)) : ours;
const map = await ours.loadMap(), { frames, fades } = route(map), view = (VIEW ?? OLD)[cut];
const [width, height] = cut === "tall" ? [90, 160] : [160, 90], out = {};
const report = (name, band, all) => {
  const part = (test) => `${((100 * all.filter(test).length) / all.length).toFixed(1)}%`.padStart(6), mean = (k) => `${((100 * all.reduce((s, a) => s + a[k], 0)) / all.length).toFixed(0)}%`;
  console.log(`${name.padEnd(18)} ${cut}${band < 1 ? " middle" : ""}: one close surface over 40% of the picture ${part((a) => a.one > 0.4)}, over a third ${part((a) => a.one > 1 / 3)}; all that is close over half ${part((a) => a.near > 0.5)}; no depth ${part((a) => a.deep < 0.1)}; on average ${mean("near")} close, ${mean("deep")} deep`);
};
for (const kit of list.split(",")) {
  const { page, close } = await open("film.html", glbs, { width, height });
  try {
    await page.evaluate(([m, w, h]) => { setUp(m); size(w, h); }, [map, width, height]);
    await page.evaluate((k) => loadKit(k, `/files/${k}.glb`), kit);
    // The page shows only the middle of the tall cut on a phone, nearly square, so that part is counted too.
    for (const band of cut === "tall" ? [1, 0.577] : [1]) {
      const all = out[`${kit}${band < 1 ? " middle" : ""}`] = await page.evaluate(([f, v, o]) => fills(f, v, o), [frames, view, { close: CLOSE, away: AWAY, band }]);
      report(kit, band, all);
    }
  } finally { await close(); }
}
// The film itself: of each kit, only the frames that it is on show.
const kits = list.split(",");
if (kits.length === fades.length) for (const band of cut === "tall" ? [1, 0.577] : [1])
  report("THE FILM", band, kits.flatMap((kit, i) => out[`${kit}${band < 1 ? " middle" : ""}`].slice(i ? fades[i - 1] - 8 : 0, fades[i] - 8)));
if (process.env.OUT) await writeFile(process.env.OUT, JSON.stringify(out));
