// Builds the page into out/hero-dist: the page, its fonts, the headings' pen lines, and each mine as the builder printed
// it beside the 3D scenes that export/ makes of it, with the films and the files to download. It writes over its last output and deletes nothing.
//
//   node site-hero/build.mjs [--url <the page's public address>] [--out <folder>] [--seeds <folder of maps>]
//     [--modules <folder with three>] [--esbuild <path to esbuild>]
// With --url, the page names its picture for links that people share. Sites that show one want its full address.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { brotliCompressSync, crc32, deflateSync } from "node:zlib";
import { exportMap } from "../export/src/index.js";
import { factsOf, loopsOf, routeOf } from "./src/plan.js";
import { zip } from "../export/src/zip.js";

const HERE = dirname(fileURLToPath(import.meta.url)), TREE = resolve(HERE, "..");
const { values: args } = parseArgs({ options: {
  modules: { type: "string", default: join(HERE, "node_modules") }, esbuild: { type: "string", default: join(HERE, "node_modules", ".bin", "esbuild") },
  seeds: { type: "string", default: join(HERE, "maps") }, url: { type: "string" },
  out: { type: "string", default: join(TREE, "out", "hero-dist") },
} });
const DIST = args.out, SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
for (const folder of ["maps", "kit", "fonts", "files", "media"]) mkdirSync(join(DIST, folder), { recursive: true });

// --- The headline, from the pen lines of Routed Gothic ---

/** The pen lines of one letter, and how far it moves the pen along. */
function letter(char) {
  if (char === " ") return { width: 250, paths: [] };
  const code = char.codePointAt(0).toString(16).toUpperCase().padStart(4, "0");
  const file = readdirSync(join(HERE, "lettering")).find((name) => name.startsWith(`U+${code}_`));
  const svg = readFileSync(join(HERE, "lettering", file), "utf8");
  const width = +svg.match(/<svg[^>]*? width="([\d.]+)"/s)[1];
  const paths = new Map(), moves = [[0, 0]];
  for (const [tag] of svg.slice(svg.indexOf("</metadata>")).matchAll(/<\/g>|<g\b[^>]*>|<path\b[^>]*>/gs)) {
    const [, x = 0, y = 0] = tag.match(/transform="translate\(([-\d.]+),([-\d.]+)\)"/) ?? [];
    const [ox, oy] = moves.at(-1), at = [ox + +x, oy + +y];
    if (tag.startsWith("</g")) moves.pop();
    else if (tag.startsWith("<g")) { if (!tag.endsWith("/>")) moves.push(at); }
    else paths.set(tag.match(/\sd="([^"]+)"/)[1], at);
  }
  return { width, paths: [...paths] };
}

/** One line of lettering as an SVG. Each pen line is a path of length 1, so that CSS can draw it. */
function lettering(text, tracking, name) {
  let x = 0, i = 0, body = "";
  const kern = { "Ev": -62, "d,": -40, "ry": -40, "y ": -30, "ro": -30 };
  [...text].forEach((char, n) => {
    const { width, paths } = letter(char);
    for (const [d, [mx, my]] of paths)
      body += `<path pathLength="1" style="--i:${i++}" transform="translate(${+(x + mx).toFixed(1)} ${my})" d="${d}"/>`;
    x += width + tracking + (kern[char + text[n + 1]] ?? 0);
  });
  return `<svg class="pen ${name}" viewBox="60 40 ${Math.round(x - 120)} 910" aria-hidden="true">${body}</svg>`;
}

/** A heading: the words for a screen reader, and each word in pen, so that they wrap. */
function heading(text) {
  let n = 0;
  const words = text.split(" ").map((word) => lettering(word, -46, "").replace(/--i:(\d+)/g, () => `--i:${n++}`));
  return `<span class="read">${text}</span><span class="pens" aria-hidden="true">${words.join("")}</span>`;
}
const orderText = readFileSync(join(TREE, "examples", "layouts", "dungeon.order"), "utf8").trim().split("\n").filter((line) => !line.startsWith("#"));
const lower = readFileSync(join(HERE, "src", "page.html"), "utf8")
  .replace(/<!-- pen: (.+?) -->/g, (_, text) => heading(text))
  .replace("<!-- order -->", `<div class="lines">${orderText.map((line) => `<button data-key="${line.split(" ")[0]}" aria-pressed="false">${line}</button>`).join("")}</div>`);

const html = readFileSync(join(HERE, "src", "index.html"), "utf8")
  .replace("<!-- line 1 -->", lettering("Every room", -46, "l1"))
  .replace("<!-- line 2 -->", lettering("can be reached.", -46, "l2"))
  .replace("<!-- line 3 -->", lettering("Proved, not just tested.", -10, "l3"))
  .replace("<!-- the address -->", () => {
    if (!args.url) return "";
    const url = new URL(args.url.replace(/\/?$/, "/"));
    return `<link rel="canonical" href="${url}">\n<meta property="og:url" content="${url}">\n<meta property="og:image" content="${new URL("media/preview.jpg", url)}">\n<meta name="twitter:image" content="${new URL("media/preview.jpg", url)}">`;
  })
  .replace("<!-- the rest of the page -->", () => lower);

// --- The 3D scenes: the exporter's own .glb of each mine, taken apart into pieces and places ---

const KITS = join(TREE, "export", "kits"), SOLID = ["kaykit-dungeon", "kaykit-restaurant", "kenney-holiday", "kenney-town", "kenney-nature"], TILES = ["tiny-dungeon", "kenney-caves"];
const pieces = new Map(), pictures = new Map(), chunks = [], paint = { n: undefined, colors: [] };
let length = 0, count = 0;
const store = (array) => {
  const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength), at = length;
  const pad = (4 - (bytes.length % 4)) % 4;
  chunks.push(bytes, Buffer.alloc(pad));
  length += bytes.length + pad;
  return [at, array.length];
};

/** Numbers squeezed into 16 bits (or 8, for the direction that a face looks), which is finer than a screen can show. */
const squeeze = (array, wide) => {
  const low = Array(wide).fill(Infinity), high = Array(wide).fill(-Infinity);
  array.forEach((v, i) => { low[i % wide] = Math.min(low[i % wide], v); high[i % wide] = Math.max(high[i % wide], v); });
  const step = low.map((v, i) => (high[i] - v) / 65535);
  return [...store(Uint16Array.from(array, (v, i) => (step[i % wide] ? Math.round((v - low[i % wide]) / step[i % wide]) : 0))), low, step];
};

const times = (a, b) => { // 4 by 4 matrices, column by column
  const out = Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
};
const matrixOf = ({ translation: [x, y, z] = [0, 0, 0], rotation: [a, b, c, w] = [0, 0, 0, 1], scale: [i, j, k] = [1, 1, 1] }) => [
  (1 - 2 * (b * b + c * c)) * i, 2 * (a * b + c * w) * i, 2 * (a * c - b * w) * i, 0,
  2 * (a * b - c * w) * j, (1 - 2 * (a * a + c * c)) * j, 2 * (b * c + a * w) * j, 0,
  2 * (a * c + b * w) * k, 2 * (b * c - a * w) * k, (1 - 2 * (a * a + b * b)) * k, 0, x, y, z, 1,
];

async function sceneOf(map, name) {
  const kit = JSON.parse(readFileSync(join(KITS, name, "kit.json"), "utf8"));
  const read = async (path) => new Uint8Array(readFileSync(join(KITS, name, path)));
  // The kit's own lights, so that the page can paint their glow on the floor.
  const lamps = new Set((kit.dressing?.on_walls?.parts ?? []).filter(({ file }) => /torch|lights/.test(file)).flatMap(({ file }) => {
    const glb = readFileSync(join(KITS, name, file));
    return JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12))).meshes.map((mesh) => mesh.name);
  }));
  const { files: [{ bytes }] } = await exportMap({ map, kit, read, format: "glb" });
  const glb = Buffer.from(bytes), text = glb.readUInt32LE(12), json = JSON.parse(glb.subarray(20, 20 + text));
  const data = glb.subarray(28 + text);
  const numbers = (i) => {
    const { bufferView, byteOffset = 0, count, type, componentType } = json.accessors[i], view = json.bufferViews[bufferView];
    const wide = { SCALAR: 1, VEC2: 2, VEC3: 3 }[type];
    const Kind = { 5126: Float32Array, 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array }[componentType];
    if (!wide || !Kind) throw new Error(`Can't read numbers of type ${type} ${componentType}.`);
    if (view.byteStride && view.byteStride !== wide * Kind.BYTES_PER_ELEMENT) throw new Error("Interleaved data.");
    const from = data.byteOffset + (view.byteOffset ?? 0) + byteOffset;
    return new Kind(data.buffer.slice(from, from + count * wide * Kind.BYTES_PER_ELEMENT));
  };
  /** Each picture is kept once, and goes by its place in the list. */
  const picture = (material) => {
    if (!json.materials[material].pbrMetallicRoughness.baseColorTexture) return paint.n ??= pictures.set("paint", { n: pictures.size }).get("paint").n;
    const { index } = json.materials[material].pbrMetallicRoughness.baseColorTexture;
    const { byteOffset, byteLength } = json.bufferViews[json.images[json.textures[index].source].bufferView];
    const bytes = Buffer.from(data.subarray(byteOffset, byteOffset + byteLength)), key = bytes.toString("base64");
    if (!pictures.has(key)) pictures.set(key, { n: pictures.size, bytes });
    return pictures.get(key).n;
  };

  /** A material of one plain color takes its color from one square of a small picture that holds them all. */
  const spotOf = (material, count) => {
    const { baseColorFactor: factor = [1, 1, 1] } = json.materials[material].pbrMetallicRoughness;
    const color = factor.slice(0, 3).map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))).join();
    if (!paint.colors.includes(color)) paint.colors.push(color);
    if (paint.colors.length > 64) throw new Error("More plain colors than the small picture holds.");
    return Float32Array.from({ length: count * 2 }, (_, i) => (i % 2 ? 0.5 : (paint.colors.indexOf(color) + 0.5) / 64));
  };

  const places = [];
  const visit = (i, under, group) => {
    const node = json.nodes[i], at = times(under, matrixOf(node));
    if (node.mesh !== undefined) {
      const mesh = json.meshes[node.mesh], key = `${name} ${mesh.name}`;
      if (!pieces.has(key)) pieces.set(key, mesh.primitives.map(({ attributes: a, indices, material }) => ({
        n: count++, picture: picture(material), position: squeeze(numbers(a.POSITION), 3),
        normal: store(Int8Array.from(numbers(a.NORMAL), (v) => Math.round(v * 127))),
        uv: squeeze(json.materials[material].pbrMetallicRoughness.baseColorTexture ? numbers(a.TEXCOORD_0) : spotOf(material, json.accessors[a.POSITION].count), 2), index: store(Uint16Array.from(numbers(indices))),
        ...(lamps.has(mesh.name) && { lamp: true }),
      })));
      const place = [group[0], ...at.filter((_, k) => k % 4 !== 3).map((v) => +v.toFixed(3))];
      for (const { n } of pieces.get(key)) places.push([n, ...place]);
    }
    for (const child of node.children ?? []) visit(child, at, group);
  };
  const root = json.nodes[json.scenes[0].nodes[0]];
  const still = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const child of root.children) visit(child, still, json.nodes[child].name);
  return places;
}

for (const seed of SEEDS) {
  const map = JSON.parse(readFileSync(join(args.seeds, `mine-north-${seed}.json`), "utf8"));
  const facts = factsOf(map);
  if (facts.order.length !== map.rooms.length) throw new Error(`Mine ${seed}: some room is out of reach.`);
  const scenes = [];
  for (const name of SOLID) scenes.push(await sceneOf(map, name));
  writeFileSync(join(DIST, "maps", `mine-${seed}.json`), JSON.stringify(map));
  writeFileSync(join(DIST, "maps", `mine-${seed}-scenes.json`), JSON.stringify(scenes));
  console.log(`mine ${seed}: ${map.width} x ${map.height}, ${facts.order.length} of ${map.rooms.length} rooms reached, ` +
    `farthest ${facts.farthest.steps} steps, ${scenes.map((scene) => scene.length).join(" and ")} pieces`);
}
if (paint.n !== undefined) {
  const row = Buffer.from([0, ...Array.from({ length: 64 }, (_, i) => (paint.colors[i] ?? "0,0,0").split(",").map(Number)).flat()]);
  pictures.get("paint").bytes = png(64, 4, 2, Buffer.concat([row, row, row, row]));
}
writeFileSync(join(DIST, "kit", "pieces.bin"), Buffer.concat(chunks));
writeFileSync(join(DIST, "kit", "pieces.json"), JSON.stringify([...pieces.values()].flat()));
for (const { n, bytes } of pictures.values()) writeFileSync(join(DIST, "kit", `picture-${n}.png`), bytes);
for (const name of TILES) {
  const kit = JSON.parse(readFileSync(join(KITS, name, "kit.json"), "utf8"));
  cpSync(join(KITS, name, kit.image), join(DIST, "kit", `${name}.png`));
  writeFileSync(join(DIST, "kit", `${name}.json`), JSON.stringify(kit));
}
cpSync(join(args.modules, "three", "LICENSE"), join(DIST, "three-license.txt"));
for (const name of [...SOLID, ...TILES]) cpSync(join(KITS, name, "License.txt"), join(DIST, "kit", `${name}-license.txt`));

// --- What the rest of the page shows and gives ---

const mapOf = (name) => JSON.parse(readFileSync(join(args.seeds, `${name}.json`), "utf8"));
const withoutLast = (map) => {
  const own = new Set(map.hallways.at(-1).parts.flatMap(({ x, y, width, height }) => Array.from({ length: width * height }, (_, i) => `${x + (i % width)},${y + Math.floor(i / width)}`)));
  return { ...map, hallways: map.hallways.slice(0, -1), floor: map.floor.map((row, y) => [...row].map((c, x) => (own.has(`${x},${y}`) ? "#" : c)).join("")) };
};
// 36 maps to draw small. One of them, the one that the page draws large, has lost its last hallway.
const ODD = 21, names = SEEDS.flatMap((n) => [`mine-east-${n}`, `dungeon-${n}`, `mine-north-${n}`]);
names.splice(ODD, 0, ...names.splice(names.indexOf("mine-north-1"), 1));
writeFileSync(join(DIST, "maps", "crowd.json"), JSON.stringify(names.map((name, n) => {
  const facts = factsOf(n === ODD ? withoutLast(mapOf(name)) : mapOf(name)), { runs, length: long } = routeOf(facts), { width: w, height: h, rooms } = facts.map;
  if ((facts.order.length < rooms.length) !== (n === ODD)) throw new Error(`${name}: ${facts.order.length} of ${rooms.length} rooms reached.`);
  return { w, h, long, loops: loopsOf(facts.map).map((loop) => loop.flat()), runs: runs.flatMap(({ from, to, at }) => [...from, ...to, at]), ...(n === ODD && { odd: true }) };
})));
const dungeon = mapOf("dungeon-1"), kitOf = (name) => ({ kit: readFileSync(join(KITS, name, "kit.json"), "utf8"), read: async (path) => new Uint8Array(readFileSync(join(KITS, name, path))) });
writeFileSync(join(DIST, "maps", "dungeon-1.json"), JSON.stringify(dungeon));
const flat = await exportMap({ map: dungeon, ...kitOf("tiny-dungeon"), format: "tmj", name: "dungeon-1-tiny-dungeon" });
const solid = await exportMap({ map: dungeon, ...kitOf("kaykit-dungeon"), format: "glb", name: "dungeon-1-kaykit-dungeon" });
const files = { "dungeon-1-tiny-dungeon.zip": zip(flat.files), "dungeon-1-kaykit-dungeon.glb": solid.files[0].bytes };
for (const [name, bytes] of Object.entries(files)) writeFileSync(join(DIST, "files", name), bytes);
const sizeOf = (bytes) => (bytes.length < 1e6 ? `${Math.round(bytes.length / 1000)} KB` : `${(bytes.length / 1e6).toFixed(1)} MB`);
const [flatSize, solidSize] = Object.values(files).map(sizeOf);
for (const file of readdirSync(join(HERE, "media"))) cpSync(join(HERE, "media", file), join(DIST, "media", file));

// --- Paper: a tile of soft blotches, as a blueprint has where the wash ran uneven ---

function paper(size) {
  let seed = 8;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const layers = [4, 9, 24, 64].map((n) => ({ n, dots: Float32Array.from({ length: n * n }, random) }));
  const smooth = (t) => t * t * (3 - 2 * t);
  const rows = Buffer.alloc((size * 2 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let sum = 0;
    layers.forEach(({ n, dots }, k) => {
      const u = (x / size) * n, v = (y / size) * n, i = Math.floor(u), j = Math.floor(v), a = smooth(u - i), b = smooth(v - j);
      const at = (p, q) => dots[(q % n) * n + (p % n)];
      const top = at(i, j) * (1 - a) + at(i + 1, j) * a, low = at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a;
      sum += [0.42, 0.28, 0.16, 0.06][k] * (top * (1 - b) + low * b);
    });
    const lift = (sum + 0.08 * random() - 0.5) * 2, i = y * (size * 2 + 1) + 1 + x * 2;
    rows[i] = lift > 0 ? 190 : 0;
    rows[i + 1] = Math.min(40, Math.abs(lift) * (lift > 0 ? 34 : 60));
  }
  return png(size, size, 4, rows);
}
/** kind: 4 for gray with see-through, 2 for red, green and blue. Each row starts with a 0. */
function png(width, height, kind, rows) {
  const part = (type, body) => {
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4);
    body.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, kind, 0, 0, 0], 8);
  const name = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([name, part("IHDR", head), part("IDAT", deflateSync(rows, { level: 9 })), part("IEND", Buffer.alloc(0))]);
}
writeFileSync(join(DIST, "paper.png"), paper(320));

// --- The page ---

for (const file of readdirSync(join(HERE, "fonts"))) cpSync(join(HERE, "fonts", file), join(DIST, "fonts", file));
const css = execFileSync(args.esbuild, ["--minify", "--loader=css", "--target=safari15"], { input: ["hero.css", "page.css"].map((file) => readFileSync(join(HERE, "src", file), "utf8")).join("\n") });
writeFileSync(join(DIST, "index.html"), html.replace("/* css */", () => css.toString().trim()).replace("<!-- tmj size -->", flatSize).replace("<!-- glb size -->", solidSize));
execFileSync(args.esbuild, [
  join(HERE, "src", "walk.ts"), join(HERE, "src", "main.js"), join(HERE, "src", "model.js"), join(HERE, "src", "debug.js"), join(HERE, "src", "page.js"), "--bundle", "--format=esm", "--minify", "--target=safari15",
  "--legal-comments=eof", "--external:./walk.js", "--loader:.css=text", "--external:./model.js", "--external:./debug.js", `--outdir=${DIST}`, "--log-level=warning",
], { env: { ...process.env, NODE_PATH: args.modules }, stdio: "inherit" });
for (const file of ["index.html", "main.js", "model.js", "page.js", "maps/crowd.json", "kit/pieces.bin", "maps/mine-8.json", "maps/mine-8-scenes.json"]) {
  const bytes = readFileSync(join(DIST, file));
  console.log(`${file}: ${bytes.length} bytes, ${brotliCompressSync(bytes).length} with brotli`);
}
