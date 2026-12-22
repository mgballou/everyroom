// node films/stills.mjs GLB-FOLDER KITS OUT-FOLDER FRAME   One spot of the walk, in one picture for each kit, all framed alike.
import { mkdir, writeFile } from "node:fs/promises";
import { open } from "./browser.mjs";
import { loadMap, route } from "./path.mjs";

const [glbs, list, out, frame] = process.argv.slice(2);
const map = await loadMap(), pose = route(map).frames[+frame], kits = list.split(",");
await mkdir(out, { recursive: true });
const { page, close } = await open("film.html", glbs, { width: 1600, height: 900 });
try {
  await page.evaluate((m) => { setUp(m); size(1600, 900); }, map);
  for (const id of kits) await page.evaluate((k) => loadKit(k, `/files/${k}.glb`), id);
  await page.evaluate(() => light());
  for (const id of kits) {
    const jpeg = await page.evaluate(([id, p]) => { dress(id); eye(p, { lens: 62 }); return shot(0.86); }, [id, pose]);
    await writeFile(`${out}/same-spot-${id}.jpg`, Buffer.from(jpeg, "base64"));
  }
} finally { await close(); }
