// node films/look.mjs GLB-FOLDER KITS OUT.jpg FRAME...   Lays the same frames of the walk side by side, a row for each kit.
import { writeFile } from "node:fs/promises";
import { open } from "./browser.mjs";
import { VIEW, loadMap, route } from "./path.mjs";
const [glbs, list, out, ...wanted] = process.argv.slice(2);
const map = await loadMap(), { frames } = route(map), [w, h] = (process.env.SIZE ?? "480x270").split("x").map(Number);
const { page, close } = await open("film.html", glbs, { width: w, height: h });
try {
  await page.evaluate(([m, w, h]) => { setUp(m); size(w, h); }, [map, w, h]);
  const kits = list.split(",");
  for (const id of kits) await page.evaluate((k) => loadKit(k, `/files/${k}.glb`), id);
  await page.evaluate(([c, r, w, h]) => { light(); window.sheet = Object.assign(document.createElement("canvas"), { width: c * w, height: r * h }); }, [wanted.length, kits.length, w, h]);
  for (const [r, id] of kits.entries()) for (const [c, f] of wanted.entries())
    await page.evaluate(([id, p, x, y, view]) => { dress(id); eye(p, view); sheet.getContext("2d").drawImage(document.querySelector("canvas"), x, y); }, [id, frames[+f], c * w, r * h, VIEW.wide]);
  await writeFile(out, Buffer.from(await page.evaluate(() => sheet.toDataURL("image/jpeg", 0.85).split(",")[1]), "base64"));
} finally { await close(); }
