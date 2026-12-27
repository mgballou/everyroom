// Finds surfaces that lie in one plane, overlap, differ in color and can be seen. A screen shows such a spot as flicker.
// They may belong to two pieces, or to one. The page draws each face from its front only. Unproved, like the page.
//   node site-hero/check-overlap.ts [how many maps] [kit, from 0, or all] [--both: as if each face showed from both sides]
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { factsOf } from "./src/plan.js";
import { placements, type Catalog } from "./src/placements.ts";
import { openLibrary } from "./library/reader.js";

type V = [number, number, number];
type Tri = { p: [V, V, V]; uv: [number, number][]; n: V; d: number; low: V; high: V };
type Hit = { area: number; at: V; n: V; gap: number; colors: string };
const wanted = +(process.argv[2] ?? 100), only = process.argv[3] && process.argv[3] !== "all" ? +process.argv[3] : undefined;
// Two surfaces further apart than CLOSE are told apart 30 squares away in the walk. LEAST is 4 cm by 4 cm.
const both = process.argv.includes("--both"), CLOSE = .0015, LEAST = 4e-4;
const dist = new URL("../out/hero-dist/kit/", import.meta.url);
const bytes = readFileSync(new URL("pieces.bin", dist)), parts = JSON.parse(readFileSync(new URL("pieces.json", dist), "utf8"));
const catalogs: (Catalog & { kit: { name: string } })[] = JSON.parse(readFileSync(new URL("catalog.json", dist), "utf8"));

function readPng(file: URL) {
  const png = readFileSync(file), data: Buffer[] = [];
  let wide = 0, tall = 0, kind = 0, colors = Buffer.alloc(0);
  for (let at = 8; at < png.length;) {
    const long = png.readUInt32BE(at), name = png.toString("latin1", at+4, at+8), body = png.subarray(at+8, at+8+long);
    if (name === "IHDR") { wide = body.readUInt32BE(0); tall = body.readUInt32BE(4); kind = body[9]; if (body[8] !== 8) throw new Error("Only 8 bits."); }
    if (name === "PLTE") colors = body;
    if (name === "IDAT") data.push(body);
    at += long + 12;
  }
  const step = { 2: 3, 3: 1, 6: 4 }[kind]!, raw = inflateSync(Buffer.concat(data)), out = Buffer.alloc(wide*tall*step), row = wide*step;
  for (let y=0; y<tall; y++) for (let x=0; x<row; x++) {
    const a = x>=step ? out[y*row+x-step] : 0, b = y ? out[(y-1)*row+x] : 0, c = x>=step && y ? out[(y-1)*row+x-step] : 0;
    const p = a+b-c, pa = Math.abs(p-a), pb = Math.abs(p-b), pc = Math.abs(p-c);
    out[y*row+x] = raw[y*(row+1)+1+x] + [0, a, b, (a+b)>>1, pa<=pb && pa<=pc ? a : pb<=pc ? b : c][raw[y*(row+1)]];
  }
  return ([u, v]: number[]) => {
    const wrap = (t: number, n: number) => Math.min(n-1, Math.floor((t-Math.floor(t))*n));
    const i = (wrap(v,tall)*wide+wrap(u,wide))*step;
    return kind === 3 ? [...colors.subarray(out[i]*3, out[i]*3+3)] : [...out.subarray(i, i+3)];
  };
}
const pictures = new Map<number, ReturnType<typeof readPng>>();
for (const { picture } of parts) if (!pictures.has(picture)) pictures.set(picture, readPng(new URL(`picture-${picture}.png`, dist)));

const minus = (a: V, b: V): V => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const cross = (a: V, b: V): V => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const dot = (a: V, b: V) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const wide = ([at, length, low, step]: any) => Array.from(new Uint16Array(bytes.buffer, bytes.byteOffset+at, length), (v, i) => low[i%low.length]+v*step[i%low.length]);
const raw = parts.map((part: any) => ({ xyz: wide(part.position), uv: wide(part.uv), index: [...new Uint16Array(bytes.buffer, bytes.byteOffset+part.index[0], part.index[1])] }));

/** The triangles of a piece, turned and scaled but not moved. */
const turned = new Map<string, Tri[]>();
function trianglesOf(n: number, m: number[]) {
  const key = `${n} ${m.slice(0,9)}`;
  if (turned.has(key)) return turned.get(key)!;
  const { xyz, uv, index } = raw[n], tris: Tri[] = [];
  const spot = (i: number): V => [0,1,2].map(r => (m[r]*xyz[i*3]+m[3+r]*xyz[i*3+1]+m[6+r]*xyz[i*3+2])/2) as V;
  for (let i=0; i<index.length; i+=3) {
    const ids = index.slice(i,i+3), p = ids.map(spot) as [V,V,V], c = cross(minus(p[1],p[0]),minus(p[2],p[0])), long = Math.hypot(...c);
    if (long < 1e-6) continue;
    const normal = c.map(v => v/long) as V;
    tris.push({ p, n: normal, d: dot(normal,p[0]), uv: ids.map((id: number) => [uv[id*2],uv[id*2+1]]),
      low: [0,1,2].map(k => Math.min(...p.map(q => q[k]))) as V, high: [0,1,2].map(k => Math.max(...p.map(q => q[k]))) as V });
  }
  turned.set(key, tris);
  return tris;
}
const boxOf = (tris: Tri[]) => [[0,1,2].map(k => tris.reduce((a,t) => Math.min(a,t.low[k]),Infinity)), [0,1,2].map(k => tris.reduce((a,t) => Math.max(a,t.high[k]),-Infinity))];
const move = (tris: Tri[], by: V) => tris.map(t => ({ ...t, p: t.p.map(q => q.map((v,i) => v+by[i])) as [V,V,V], d: t.d+dot(t.n,by), low: t.low.map((v,i) => v+by[i]) as V, high: t.high.map((v,i) => v+by[i]) as V }));

/** Where triangle b, dropped onto the plane of a, lies inside a. */
function shared(a: Tri, b: Tri) {
  let poly: V[] = [...b.p];
  for (let i=0; i<3 && poly.length; i++) {
    const from = a.p[i], inward = cross(a.n,minus(a.p[(i+1)%3],from)), next: V[] = [];
    poly.forEach((q, j) => {
      const r = poly[(j+1)%poly.length], s = dot(inward,minus(q,from)), t = dot(inward,minus(r,from));
      if (s >= 0) next.push(q);
      if (s*t < 0) next.push(q.map((v,k) => v+(r[k]-v)*s/(s-t)) as V);
    });
    poly = next;
  }
  let sum: V = [0,0,0];
  for (let i=2; i<poly.length; i++) sum = sum.map((v,k) => v+cross(minus(poly[i-1],poly[0]),minus(poly[i],poly[0]))[k]) as V;
  return { poly, area: Math.hypot(...sum)/2 };
}
function colorAt(t: Tri, n: number, at: V) {
  const [e, f, g] = [minus(t.p[1],t.p[0]), minus(t.p[2],t.p[0]), minus(at,t.p[0])];
  const ee = dot(e,e), ef = dot(e,f), ff = dot(f,f), ge = dot(g,e), gf = dot(g,f), under = ee*ff-ef*ef;
  const v = (ff*ge-ef*gf)/under, w = (ee*gf-ef*ge)/under;
  return pictures.get(parts[n].picture)!([0,1].map(k => t.uv[0][k]*(1-v-w)+t.uv[1][k]*v+t.uv[2][k]*w));
}
function meets(from: V, way: V, { p, n }: Tri) {
  const facing = dot(n,way);
  if (Math.abs(facing) < 1e-9) return false;
  const far = dot(n,minus(p[0],from))/facing;
  if (far < 1e-3) return false;
  const at = from.map((v,i) => v+way[i]*far) as V;
  return [0,1,2].every(i => dot(n,cross(minus(p[(i+1)%3],p[i]),minus(at,p[i]))) >= -1e-9);
}
const WAYS: V[] = [6,15,30,50,75].flatMap(up => [0,45,90,135,180,225,270,315].map(round => {
  const [u, r] = [up*Math.PI/180, (round+11)*Math.PI/180];
  return [Math.cos(u)*Math.cos(r), Math.sin(u), Math.cos(u)*Math.sin(r)] as V;
}));
/** Whether somebody level with it or above it can see this spot past these pieces. */
const seen = (at: V, n: V, around: Tri[]) => (both ? [1,-1] : [1]).some(side => {
  const from = at.map((v,i) => v+n[i]*side*.004) as V;
  return WAYS.some(way => dot(way,n)*side > .03 && !around.some(t => (both || dot(t.n,way) > 0) && meets(from,way,t)));
});

const memory = new Map<string, Hit[]>();
function compare(a: { n: number; m: number[] }, b: { n: number; m: number[] }, apart: V) {
  const key = [a.n, a.m.slice(0,9), b.n, b.m.slice(0,9), apart.map(v => v.toFixed(3))].join(" ");
  if (memory.has(key)) return memory.get(key)!;
  const first = trianglesOf(a.n,a.m), second = move(trianglesOf(b.n,b.m),apart), hits: Hit[] = [];
  const inside = (t: Tri, [low, high]: number[][]) => [0,1,2].every(k => t.low[k] <= high[k]+CLOSE && t.high[k] >= low[k]-CLOSE);
  const same = a === b, [ourBox, theirBox] = [boxOf(first), boxOf(second)], ours = first.filter(t => inside(t,theirBox)), theirs = second.filter(t => inside(t,ourBox));
  for (const [i, s] of ours.entries()) for (const [j, t] of theirs.entries()) {
    if (same && j <= i) continue;
    if ((both ? Math.abs(dot(s.n,t.n)) : dot(s.n,t.n)) < .9998 || [0,1,2].some(k => s.low[k] > t.high[k]+CLOSE || t.low[k] > s.high[k]+CLOSE)) continue;
    const gaps = t.p.map(q => dot(s.n,q)-s.d);
    if (gaps.some(g => Math.abs(g) > CLOSE*1.5)) continue;
    const { poly, area } = shared(s,t);
    if (area < LEAST) continue;
    const at = [0,1,2].map(k => poly.reduce((v,q) => v+q[k],0)/poly.length) as V, gap = Math.abs(dot(s.n,at)-s.d);
    if (gap > CLOSE) continue;
    const [c, d] = [colorAt(s,a.n,at), colorAt(t,b.n,at)];
    if (Math.max(...c.map((v,i) => Math.abs(v-d[i]))) < 10 || !seen(at,s.n,[...first,...second])) continue;
    hits.push({ area, at, n: s.n, gap, colors: `${c} / ${d}` });
  }
  memory.set(key,hits);
  return hits;
}

const library = await openLibrary(async (name: string) => new Uint8Array(readFileSync(new URL(`library/${name}`, import.meta.url))));
const maps: { name: string; json: any }[] = [];
const sizes = ["small","medium","large"];
for (let i=0; maps.length < wanted && i < 5000; i++) {
  // Steps that share no factor with the ranges, so that every setting turns up with every other.
  const ask = { path: 3+i%6, sides: (i*5+1)%6, loops: Math.floor(i/7)%4, size: sizes[(i+Math.floor(i/3))%3], hallway: 1+Math.floor(i/2)%3, seed: 1+(i*3)%8 };
  if (!library.has(ask)) continue;
  maps.push({ name: Object.values(ask).join("-"), json: JSON.parse(await library.map(ask)) });
}
const names = (kit: Catalog, n: number) => Object.entries(kit.templates).find(([,list]) => list.some(each => each.n === n))?.[0] ?? String(n);
let total = 0;
for (const [k, kit] of catalogs.entries()) {
  if (only !== undefined && only !== k) continue;
  const found = new Map<string, { spots: number; maps: Set<string>; area: number; example: string }>();
  let pairs = 0;
  for (const { name, json } of maps) {
    const all = placements(factsOf(json).map, kit).map(([n, kind, ...m]) => {
      const box = boxOf(trianglesOf(n,m)), at = m.slice(9).map(v => v/2) as V;
      return { n, kind, m, at, low: box[0].map((v,i) => v+at[i]), high: box[1].map((v,i) => v+at[i]) };
    });
    const cells = new Map<string, number[]>();
    all.forEach((p, i) => { for (let x=Math.floor(p.low[0]-.01); x<=p.high[0]+.01; x++) for (let y=Math.floor(p.low[2]-.01); y<=p.high[2]+.01; y++) (cells.get(`${x},${y}`) ?? cells.set(`${x},${y}`,[]).get(`${x},${y}`)!).push(i); });
    const done = new Set<number>();
    for (const list of cells.values()) for (const i of list) for (const j of list) {
      if (i > j || done.has(i*all.length+j)) continue;
      done.add(i*all.length+j);
      const a = all[i], b = all[j];
      if ([0,1,2].some(q => a.low[q] > b.high[q]+CLOSE || b.low[q] > a.high[q]+CLOSE)) continue;
      pairs++;
      for (const hit of compare(a,b,minus(b.at,a.at))) {
        const at = hit.at.map((v,q) => v+a.at[q]) as V;
        // Everything else that stands near may hide it.
        const near = [...new Set([0,1,-1].flatMap(dx => [0,1,-1].flatMap(dy => cells.get(`${Math.floor(at[0])+dx},${Math.floor(at[2])+dy}`) ?? [])))].filter(q => q !== i && q !== j);
        if (!seen(at,hit.n,near.flatMap(q => { const o = all[q]; return Math.abs(o.at[0]-at[0]) + Math.abs(o.at[2]-at[2]) < 3 ? move(trianglesOf(o.n,o.m),o.at) : []; }))) continue;
        const what = (i === j ? `inside ${a.kind} ${names(kit,a.n)}` : [`${a.kind} ${names(kit,a.n)}`, `${b.kind} ${names(kit,b.n)}`].sort().join(" + ")) + (Math.abs(hit.n[1]) > .9 ? ", level" : ", upright");
        const row = found.get(what) ?? found.set(what,{ spots: 0, maps: new Set(), area: 0, example: `${name} at ${at.map(v => v.toFixed(2))}, ${hit.gap.toFixed(4)} apart, ${hit.colors}` }).get(what)!;
        row.spots++; row.maps.add(name); row.area += hit.area;
      }
    }
  }
  console.log(`${found.size ? "BAD " : "ok  "} ${kit.kit.name}: ${maps.length} maps, ${pairs} pairs that touch, ${found.size} kinds of overlap`);
  for (const [what, { spots, maps: on, area, example }] of [...found].sort((a,b) => b[1].area-a[1].area)) console.log(`     ${what}: ${spots} spots on ${on.size} maps, ${area.toFixed(2)} squares. ${example}`);
  total += found.size;
}
process.exitCode = total ? 1 : 0;
