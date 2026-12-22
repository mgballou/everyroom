// node check/library.mjs : runs the library in a browser, and checks that it gives the same bytes as in Node.
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { exportMap, zip } from "../src/index.js";
import { open } from "./browser.mjs";

const home = fileURLToPath(new URL("..", import.meta.url));
const { page, close } = await open("pair.html", home, { width: 400, height: 300 });
for (const kit of await readdir(`${home}/kits`)) {
  const there = await page.evaluate(async (kit) => {
    const { exportMap, zip } = await import("/src/index.js");
    const text = async (path) => (await fetch(path)).text();
    const read = async (path) => new Uint8Array(await (await fetch(`/kits/${kit}/${path}`)).arrayBuffer());
    const { files } = await exportMap({ map: await text("/test/maps/mine-north-4.json"), kit: await text(`/kits/${kit}/kit.json`), read, name: "my" });
    return Array.from(files.length > 1 ? zip(files) : files[0].bytes);
  }, kit);
  const { files } = await exportMap({
    map: await readFile(`${home}/test/maps/mine-north-4.json`, "utf8"), kit: await readFile(`${home}/kits/${kit}/kit.json`, "utf8"),
    read: (path) => readFile(`${home}/kits/${kit}/${path}`), name: "my",
  });
  const same = Buffer.compare(Buffer.from(there), Buffer.from(files.length > 1 ? zip(files) : files[0].bytes)) === 0;
  console.log(`${kit}: ${there.length} bytes in the browser, ${same ? "the same as in Node" : "NOT THE SAME as in Node"}`);
  if (!same) process.exitCode = 1;
}
await close();
