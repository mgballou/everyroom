// node films/walk.mjs GLB-FOLDER KIT OUT.mp4 [wide|tall]
// Films the whole walk with the whole map in one kit. Every kit's walk has the same path, speed, lens, light and number of
// frames, so frame N of each stands on the same spot. films/cut-walk.mjs edits between them.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { basename } from "node:path";
import { open } from "./browser.mjs";
import { FPS, loadMap, route } from "./path.mjs";

export const CUTS = { wide: { width: 1280, height: 720, lens: 62, dip: 5 }, tall: { width: 720, height: 1280, lens: 82, dip: 14 } };
if (basename(process.argv[1]) === "walk.mjs") {
  const [glbs, kit, out, cut = "wide"] = process.argv.slice(2), { width, height, lens, dip } = CUTS[cut];
  const map = await loadMap(), { frames } = route(map);
  const { page, close } = await open("film.html", glbs, { width, height });
  // Nearly lossless: this is the edit's source, not the web's film.
  const film = spawn("nice", ["-n", "10", "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-",
    "-an", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12", "-g", "15", "-pix_fmt", "yuv420p", out], { stdio: ["pipe", "inherit", "inherit"] });
  const ended = once(film, "close");
  try {
    await page.evaluate((m) => setUp(m), map);
    await page.evaluate((k) => loadKit(k, `/files/${k}.glb`), kit);
    await page.evaluate(([w, h]) => { size(w, h); light(); }, [width, height]);
    const t0 = Date.now();
    for (let f = 0; f < frames.length; f += 12) {
      // toBlob copies the picture before it returns, so a dozen frames can be packed at once.
      const jpegs = await page.evaluate(([poses, v]) => Promise.all(poses.map((p) => { eye(p, v); return shot(0.95); })), [frames.slice(f, f + 12), { lens, dip }]);
      for (const jpeg of jpegs) if (!film.stdin.write(Buffer.from(jpeg, "base64"))) await once(film.stdin, "drain");
    }
    console.log(kit, cut, frames.length, "frames,", ((Date.now() - t0) / frames.length).toFixed(0), "ms each, drawn by", await page.evaluate(() => gpu()));
  } finally { film.stdin.end(); await close(); }
  if ((await ended)[0]) throw new Error("ffmpeg failed");
}
