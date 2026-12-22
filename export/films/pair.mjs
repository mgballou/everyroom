// node films/pair.mjs WORK-FOLDER OUT.mp4 POSTERS [wide|tall]
// Writes a still of each pair as well: POSTERS-1.jpg and so on. The first is the film's poster.
// The plan in 2D and the same map in 3D, at one size, with one marker walking the ring in both at the same moment.
// The 3D camera is shifted, not tipped, so its floor keeps the plan's shape and every room lines up across the gap.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { open } from "./browser.mjs";
import { NAMES } from "./names.mjs";
import { FPS, loadMap, route } from "./path.mjs";

export const PAIRS = [["tiny-dungeon", "kaykit-dungeon"], ["kenney-caves", "kenney-cave"]];
export const VIEW = { mode: "shift", pitch: 53, lens: 40 };
const TILE = 16, FAST = 2, FADE = 15; // the marker walks twice as fast as the camera of the first film
// Each panel's plan is 832 by 656, the 2D art's own pixels, with room round it for the 3D walls.
const CUTS = {
  wide: { width: 1792, height: 1008, panels: [[32, 196], [928, 196]], heads: [[32, 128], [928, 128]], foot: [896, 948] },
  tall: { width: 900, height: 1600, panels: [[34, 122], [34, 898]], heads: [[34, 82], [34, 852]], foot: null },
};
const [work, out, posters, cut = "wide"] = process.argv.slice(2), c = CUTS[cut];
const map = await loadMap(), { frames } = route(map), count = Math.floor(frames.length / FAST);
const { page, close } = await open("film.html", work, { width: 900, height: 760 });
const film = spawn("nice", ["-n", "10", "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-",
  "-an", "-c:v", "libx264", "-preset", process.env.PRESET ?? "medium", "-crf", process.env.CRF ?? "22", "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
try {
  await page.evaluate((m) => { setUp(m, "#0f1d33"); size(896, 752); }, map);
  for (const [, id] of PAIRS) await page.evaluate((k) => loadKit(k, `/files/glb/${k}.glb`), id);
  await page.evaluate(async ({ PAIRS, NAMES, VIEW, TILE, c, map, frames }) => {
    light();
    const M = 32; // room round the plan
    const layers = [];
    for (const [flat, solid] of PAIRS) {
      const plan = new Image();
      plan.src = `/files/flat/${flat}-map.png`;
      await plan.decode();
      dress(solid);
      whole({ ...VIEW, width: 896, height: 752, box: { x: M, y: M + TILE, width: map.width * TILE, height: map.height * TILE } });
      const model = await createImageBitmap(document.querySelector("canvas"));
      const layer = Object.assign(document.createElement("canvas"), { width: c.width, height: c.height }), g = layer.getContext("2d");
      g.fillStyle = "#0f1d33"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(model, c.panels[1][0] - M, c.panels[1][1] - M);
      g.drawImage(plan, ...c.panels[0]);
      layers.push(layer);
    }
    // The names stand on a layer of their own, since two names blended can't be read.
    const names = PAIRS.map(([flat, solid]) => {
      const layer = Object.assign(document.createElement("canvas"), { width: c.width, height: c.height }), g = layer.getContext("2d");
      for (const [i, big, id, kind] of [[0, "2D", flat, "tiles"], [1, "3D", solid, "models"]]) {
        const [x, y] = c.heads[i];
        g.fillStyle = "#fff"; g.font = "700 64px 'Ubuntu Sans', sans-serif"; g.fillText(big, x, y);
        const at = x + g.measureText(big).width + 22;
        g.font = "600 28px 'Ubuntu Sans', sans-serif"; g.fillText(NAMES[id][0], at, y - 26);
        g.fillStyle = "#b9c9de"; g.font = "400 24px 'Ubuntu Sans', sans-serif"; g.fillText(`${kind} by ${NAMES[id][1]}`, at, y + 3);
      }
      if (c.foot) { g.fillStyle = "#b9c9de"; g.font = "400 28px 'Ubuntu Sans', sans-serif"; g.textAlign = "center"; g.fillText("One map file, exported both ways", ...c.foot); }
      return layer;
    });
    const canvas = Object.assign(document.createElement("canvas"), { width: c.width, height: c.height }), g = canvas.getContext("2d");
    const spots = frames.map(({ x, y }) => [x * TILE, (y + 1) * TILE]);
    window.compose = (f, a, b, blend) => {
      g.globalAlpha = 1; g.drawImage(layers[a], 0, 0);
      if (blend > 0) { g.globalAlpha = blend; g.drawImage(layers[b], 0, 0); g.globalAlpha = 1; }
      g.drawImage(names[blend >= 0.5 ? b : a], 0, 0);
      for (const [px, py] of c.panels) {
        g.save(); g.translate(px, py);
        // The way that it has come, then the marker.
        g.lineCap = g.lineJoin = "round";
        for (const [width, color] of [[9, "#0f1d33"], [5, "#ffd23f"]]) {
          g.beginPath();
          for (let k = 110; k >= 0; k -= 2) { const [x, y] = spots[(f - k + spots.length) % spots.length]; k === 110 ? g.moveTo(x, y) : g.lineTo(x, y); }
          g.lineWidth = width; g.strokeStyle = color; g.stroke();
        }
        const [x, y] = spots[f];
        g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x - 6, y - 16, x - 20, y - 24, x - 20, y - 38); g.arc(x, y - 38, 20, Math.PI, 0); g.bezierCurveTo(x + 20, y - 24, x + 6, y - 16, x, y); g.closePath();
        g.fillStyle = "#ffd23f"; g.fill(); g.lineWidth = 4; g.strokeStyle = "#0f1d33"; g.stroke();
        g.beginPath(); g.arc(x, y - 38, 7, 0, 7); g.fillStyle = "#0f1d33"; g.fill();
        g.restore();
      }
      return canvas.toDataURL("image/jpeg", 0.95).split(",")[1];
    };
  }, { PAIRS, NAMES, VIEW, TILE, c, map, frames });
  const beat = count / PAIRS.length;
  for (let f = 0; f < count; f++) {
    // Both sides change kit together, on the beat, in a short crossfade.
    const i = Math.min(PAIRS.length - 1, Math.floor(f / beat)), left = Math.ceil((i + 1) * beat) - f, next = (i + 1) % PAIRS.length;
    const jpeg = Buffer.from(await page.evaluate((a) => compose(...a), [f * FAST, i, next, left <= FADE ? (FADE - left + 1) / (FADE + 1) : 0]), "base64");
    if (!film.stdin.write(jpeg)) await once(film.stdin, "drain");
    if (f === Math.round(beat * (i + 0.45))) await writeFile(`${posters}-${i + 1}.jpg`, jpeg);
  }
} finally { film.stdin.end(); await close(); }
await once(film, "close");
console.log(out, (count / FPS).toFixed(1), "s; both sides change kit every", (count / PAIRS.length / FPS).toFixed(1), "s");
