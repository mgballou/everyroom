// node check/pair.mjs 2D.png 3D-TOP.png OUT.png "2D title" "2D note" "3D title" "3D note"
// Puts two pictures of one map side by side, at the same scale. Both must lie in one folder.
import { basename, dirname } from "node:path";
import { open } from "./browser.mjs";

const [flat, deep, out, title, note, title3, note3] = process.argv.slice(2);
const { page, close } = await open("pair.html", dirname(flat), { width: 1000, height: 800 });
const [width, height] = await page.evaluate((a) => show(...a), [[
  { title, note, url: `/files/${basename(flat)}` },
  { title: title3, note: note3, url: `/files/${basename(deep)}`, extra: true },
], 1]);
await page.setViewportSize({ width, height });
await page.screenshot({ path: out });
await close();
