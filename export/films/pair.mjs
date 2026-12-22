// node films/pair.mjs WORK-FOLDER OUT.mp4 POSTERS [wide|tall]
// The Tiled map and the 3D map of one layout, on the page's blueprint paper, with the page's amber way drawn round both at once.
// Writes a still of each pair as well: POSTERS-1.jpg and so on. The first is the film's poster.
// No word is drawn. The outer edge of every frame is plain PAPER, so that the film has no edge on a page of that color.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { open } from "./browser.mjs";
import { PAIRS, PAIR_COUNT, PAIR_FADE, pairFades } from "./pairs.mjs";
import { FPS, drawnWay, loadMap } from "./path.mjs";

const PAPER = "#123a6e", TIP = 50, FAR = 150; // degrees down, and squares away
const SUN = { from: 222, up: 40 }; // the first screen's side of the sky, a little lower, for longer shadows
const LIGHTS = {
  "kaykit-dungeon": { sun: "#ffd9a6", bright: 4.6, sky: "#e6e6ee", ground: "#a08a78", soft: 2.6, ...SUN },
  "kenney-town": { sun: "#ffdfae", bright: 3.3, sky: "#ece8e6", ground: "#a08a78", soft: 1.7, ...SUN },
};
// flat and solid: where the middle of each map comes, and how many pixels one square is wide. Side by side, the 3D map is
// larger by as much as the tilt takes from its height, so that each room is level with its twin. One above the other, both are equally
// wide, so that each room is straight below its twin.
const UP = Math.sin((TIP * Math.PI) / 180);
const CUTS = {
  wide: { width: 2160, height: 880, flat: { x: 480, y: 440, scale: 16 }, solid: { x: 1512, y: 446, scale: 16 / UP } },
  tall: { width: 960, height: 1400, flat: { x: 480, y: 384, scale: 16.5 }, solid: { x: 480, y: 1040, scale: 16.5 } },
};
const [work, out, posters, cut = "wide"] = process.argv.slice(2), c = CUTS[cut], map = await loadMap(), way = drawnWay(map, PAIR_COUNT);
const { page, close } = await open("film.html", work, { width: 900, height: 760 });
const film = spawn("nice", ["-n", "10", "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-",
  "-vf", "scale=in_color_matrix=bt601:in_range=full:out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
  "-an", "-c:v", "libx264", "-preset", process.env.PRESET ?? "medium", "-crf", process.env.CRF ?? "22", "-profile:v", "high", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
try {
  await page.evaluate((m) => setUp(m, false), map);
  for (const [, id] of PAIRS) await page.evaluate((k) => loadKit(k, `/files/glb/${k}.glb`), id);
  await page.evaluate(async ({ PAIRS, LIGHTS, PAPER, TIP, FAR, UP, c, map, way }) => {
    const [mx, my] = [map.width / 2, map.height / 2], canvasOf = () => Object.assign(document.createElement("canvas"), { width: c.width, height: c.height });
    /** Where a spot of floor comes in each picture. */
    const flatAt = (x, y) => [c.flat.x + (x - mx) * c.flat.scale, c.flat.y + (y - my) * c.flat.scale];
    const solidAt = (x, y) => { const k = FAR / (FAR - (y - my) * Math.sqrt(1 - UP * UP)); return [c.solid.x + (x - mx) * c.solid.scale * k, c.solid.y + (y - my) * c.solid.scale * k * UP]; };
    // The paper's grid is the map's own, so in 3D it lies down with the map. It fades out before the edge, and between the maps.
    const paper = canvasOf(), p = paper.getContext("2d");
    for (const [at, spot] of [[flatAt, c.flat], [solidAt, c.solid]]) {
      const sheet = canvasOf(), g = sheet.getContext("2d");
      for (const heavy of [false, true]) {
        g.beginPath();
        for (let x = -30; x <= map.width + 30; x++) if ((x % 10 === 0) === heavy) { g.moveTo(...at(x, -30)); g.lineTo(...at(x, map.height + 30)); }
        for (let y = -30; y <= map.height + 30; y++) if ((y % 10 === 0) === heavy) { g.moveTo(...at(-30, y)); g.lineTo(...at(map.width + 30, y)); }
        g.lineWidth = 1.5; g.strokeStyle = `rgba(234, 243, 255, ${heavy ? 0.2 : 0.09})`; g.stroke();
      }
      const wide = (map.width / 2 + 1) * spot.scale, high = (map.height / 2 + 1) * spot.scale * (at === solidAt ? UP : 1);
      g.globalCompositeOperation = "destination-in";
      for (const [i, middle, half, full] of [[0, spot.x, wide, c.width], [1, spot.y, high, c.height]]) {
        const near = [Math.max(6, middle - half - 90), Math.min(full - 6, middle + half + 90)], fade = i ? g.createLinearGradient(0, near[0], 0, near[1]) : g.createLinearGradient(near[0], 0, near[1], 0);
        for (const [stop, a] of [[0, 0], [0.12, 1], [0.88, 1], [1, 0]]) fade.addColorStop(stop, `rgba(0, 0, 0, ${a})`);
        g.fillStyle = fade; g.fillRect(0, 0, c.width, c.height);
      }
      p.drawImage(sheet, 0, 0);
    }
    const isFloor = (x, y) => map.floor[y]?.[x] === ".", layers = [];
    for (const [flat, solid] of PAIRS) {
      const layer = canvasOf(), g = layer.getContext("2d"), plan = new Image();
      g.fillStyle = PAPER; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(paper, 0, 0);
      plan.src = `/files/flat/${flat}-map.png`;
      await plan.decode();
      // As on the first screen, only the rock next to the floor shows: one square round it, and two above, for the wall's face.
      const rim = Object.assign(document.createElement("canvas"), { width: plan.width, height: plan.height }), r = rim.getContext("2d"), T = plan.width / map.width;
      for (let y = -1; y < map.height; y++) for (let x = 0; x < map.width; x++)
        if ([-1, 0, 1].some((i) => [-1, 0, 1, 2].some((j) => isFloor(x + i, y + j)))) r.drawImage(plan, x * T, (y + 1) * T, T, T, x * T, (y + 1) * T, T, T);
      g.imageSmoothingQuality = "high";
      g.drawImage(rim, ...flatAt(0, -1), map.width * c.flat.scale, (map.height + 1) * c.flat.scale);
      dress(solid);
      lowSun(LIGHTS[solid]);
      stand({ tip: TIP, far: FAR, ...c.solid, width: c.width, height: c.height });
      g.drawImage(document.querySelector("canvas"), 0, 0);
      layers.push({ layer, hidden: hiddenFrom(way) });
    }
    const canvas = canvasOf(), g = canvas.getContext("2d"), N = way.length, LONG = Math.round(N * 0.62), INK = "255, 194, 77", CASE = "6, 20, 46";
    g.lineCap = g.lineJoin = "round";
    /** The way behind the pen, which thins out at its far end. Where a wall hides it, it is dashed, as in any drawing. */
    const trail = (at, f, hidden, thick) => {
      const spots = Array.from({ length: LONG }, (_, k) => (f - LONG + 1 + k + N) % N), runs = [];
      spots.forEach((n, k) => { const last = runs.at(-1), dashed = Boolean(hidden?.[n]); if (last && last.dashed === dashed) last.to = k; else runs.push({ from: Math.max(0, k - 1), to: k, dashed }); });
      for (const [color, width] of [[`rgba(${CASE}, .8)`, thick * 2], [`rgb(${INK})`, thick]]) for (const { from, to, dashed } of runs) {
        g.strokeStyle = color; g.lineWidth = dashed ? width * 0.75 : width;
        g.setLineDash(dashed ? [thick * 1.2, thick * 2.4] : []);
        for (let k = from; k < to; ) {
          // One stroke for the whole of it, but the first part in steps, so that it can fade in.
          const faint = k < 60, end = faint ? Math.min(to, k + 4) : to;
          g.globalAlpha = faint ? k / 60 : 1;
          g.lineCap = faint || dashed ? "butt" : "round"; // round ends would lie over one another, and show as beads
          g.lineDashOffset = spots[k] * reach(at, spots[k]); // so the dashes stay put on the map
          g.beginPath();
          for (let j = k; j <= end; j++) { const [x, y] = way[spots[j]], q = at(x, y); j === k ? g.moveTo(...q) : g.lineTo(...q); }
          g.stroke();
          k = end;
        }
      }
      g.setLineDash([]); g.globalAlpha = 1;
      const [x, y] = at(...way[f]);
      for (const [color, size] of [[`rgba(${INK}, .3)`, 3.6], [`rgba(${CASE}, .9)`, 2.2], [`rgb(${INK})`, 1.75], ["#fff6e0", 0.9]]) { g.fillStyle = color; g.beginPath(); g.arc(x, y, thick * size, 0, 7); g.fill(); }
    };
    /** How many pixels one step of the way is, near this spot. */
    const reach = (at, n) => { const [a, b] = [at(...way[n]), at(...way[(n + 1) % N])]; return Math.hypot(b[0] - a[0], b[1] - a[1]); };
    window.compose = (f, a, b, blend, quality = 0.95) => {
      g.globalAlpha = 1; g.drawImage(layers[a].layer, 0, 0);
      if (blend > 0) { g.globalAlpha = blend; g.drawImage(layers[b].layer, 0, 0); g.globalAlpha = 1; }
      trail(flatAt, f, null, 6.5);
      trail(solidAt, f, layers[blend >= 0.5 ? b : a].hidden, 6.5);
      return canvas.toDataURL("image/jpeg", quality).split(",")[1];
    };
  }, { PAIRS, LIGHTS, PAPER, TIP, FAR, UP, c, map, way });
  for (let f = 0; f < PAIR_COUNT; f++) {
    // Both sides change kit together, on the beat, in a short crossfade.
    const i = pairFades.findIndex((end) => f < end), left = pairFades[i] - f, next = (i + 1) % PAIRS.length;
    if (process.env.ONLY && !process.env.ONLY.split(",").includes(String(f))) continue; // for a quick look
    const jpeg = Buffer.from(await page.evaluate((a) => compose(...a), [f, i, next, left <= PAIR_FADE ? (PAIR_FADE - left + 1) / (PAIR_FADE + 1) : 0]), "base64");
    if (!film.stdin.write(jpeg)) await once(film.stdin, "drain");
    const start = i ? pairFades[i - 1] : 0;
    if (f === start + 120) await writeFile(`${posters}-${i + 1}.jpg`, Buffer.from(await page.evaluate((a) => compose(...a), [f, i, next, 0, 0.8]), "base64"));
  }
} finally { film.stdin.end(); await close(); }
await once(film, "close");
console.log(out, (PAIR_COUNT / FPS).toFixed(1), "s; both sides change kit every", (PAIR_COUNT / PAIRS.length / FPS).toFixed(1), "s");
