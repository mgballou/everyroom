// node check/draw-tiled.mjs FILE.tmj PICTURE.png [SCALE] [labels]
import { basename, dirname } from "node:path";
import { open } from "./browser.mjs";

const [file, out, scale = "2", labels] = process.argv.slice(2);
const { page, close } = await open("tiled.html", dirname(file), { width: 800, height: 800 });
const [width, height] = await page.evaluate((a) => draw(...a), [`/files/${basename(file)}`, +scale, Boolean(labels)]);
await page.setViewportSize({ width, height });
await page.screenshot({ path: out });
await close();
