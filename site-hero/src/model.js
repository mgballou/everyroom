// The map filled with art. It loads after the drawing is up, and draws only when asked.
//
// 2D tiles come from the 2D exporter, which runs here on the map's JSON. 3D pieces come from the .glb files that the 3D
// exporter made when the page was built. Both kinds fill the map in order of the walk from the start.
import {
  BackSide, BufferAttribute, BufferGeometry, Camera, CanvasTexture, Color, DataTexture, DirectionalLight, DoubleSide, FrontSide, Group, HemisphereLight,
  InstancedBufferAttribute, InstancedMesh, LessDepth, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshDepthMaterial,
  MeshLambertMaterial, PCFShadowMap, PlaneGeometry, SRGBColorSpace, Scene, ShaderMaterial, ShadowMaterial, TextureLoader, WebGLRenderer,
} from "three";
import { placements } from "./placements.ts";
import { readMap } from "../../export/src/map.js";
import { toTiled } from "../../export/src/tiled.js";
import { TALL, WALL, isOpen } from "./draw.js";
import { loopsOf, outside } from "./plan.js";
import { isSolid, stagesOf } from "./view.js";

const TILES = ["tiny-dungeon", "kenney-caves"];
// The way in 3D: brighter than on paper and with a darker rim, so that torchlight does not swallow it.
const BRIGHT = 0xffd95c, DARK = 0x06142e, tint = new Color();

const clamp = (t) => Math.min(1, Math.max(0, t));
const smooth = (t) => t * t * (3 - 2 * t);

const WAVE = 0.26;
/** The same wave for the shaders: how far a square at distance `far` (0 at the start, 1 at the farthest) has come. */
const WAVES = `
  float waveOf(float p, float far, float wide) { return clamp((p * (1. + wide) - far) / wide, 0., 1.); }
  float settle(float t) { float u = t - 1.; return 1. + 2.2 * u * u * u + 1.2 * u * u; }`;

/** How each 3D kit is lit. `from` is where the sun stands, in degrees round the map, and `up` is how high. */
const LIGHTS = [
  { sun: 0xffd9a6, bright: 3.3, sky: 0x9dbcf5, ground: 0x3a3550, soft: 1.55, from: 222, up: 47, lamp: 0xff9b38, glow: 2.3 },
  { sun: 0xfff0d6, bright: 3.5, sky: 0xd4e4ff, ground: 0x6a5a58, soft: 1.5, from: 205, up: 50, lamp: 0xffffff, glow: 0 },
  { sun: 0xffd9a8, bright: 2.5, sky: 0xa9c4ff, ground: 0x5a4a6a, soft: 1.2, from: 238, up: 42, lamp: 0xffb057, glow: 0.45 },
  { sun: 0xffe2b8, bright: 3.0, sky: 0xb4ccf8, ground: 0x4a4458, soft: 1.35, from: 222, up: 44, lamp: 0xffb057, glow: 0.8 },
  { sun: 0xfff0cc, bright: 3.2, sky: 0xc4dcff, ground: 0x4a5a40, soft: 1.4, from: 214, up: 48, lamp: 0xffffff, glow: 0 },
];

const image = (url) => new Promise((done, fail) => {
  const img = new Image();
  img.onload = () => done(img);
  img.onerror = () => fail(new Error(`Could not load ${url}`));
  img.src = url;
});
const json = async (url) => { const answer = await fetch(url); if (!answer.ok) throw new Error(url); return answer.json(); };

/** files: the promises of { parts, bytes }, the pieces of every 3D kit. rest: waits for a time when nothing moves. */
export async function createModel(canvas, files, rest) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const [parts, bytes, sheets] = await Promise.all([
    files.parts, files.bytes,
    Promise.all(TILES.map(async (name) => ({ kit: await json(`kit/${name}.json`), sheet: await image(`kit/${name}.png`) }))),
  ]);
  const loader = new TextureLoader();
  const pictures = await Promise.all([...new Set(parts.map((part) => part.picture))].sort((a, b) => a - b).map(async (n) => {
    const texture = await loader.loadAsync(`kit/picture-${n}.png`);
    texture.flipY = false;
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }));
  // The graphics chip takes them one at a time. All at once, with the first shaders, they held up a phone for 129 ms.
  for (const picture of pictures) { await rest(); renderer.initTexture(picture); }
  /** Undoes the squeeze in build.mjs. */
  const wide = ([at, length, low, step]) => Float32Array.from(new Uint16Array(bytes, at, length), (v, i) => low[i % low.length] + v * step[i % low.length]);
  const shapes = [];
  const shapeOf = (n, { position, normal, uv, index } = parts[n]) => (shapes[n] ??= {
    position: new BufferAttribute(wide(position), 3), normal: new BufferAttribute(new Int8Array(bytes, ...normal), 3, true),
    uv: new BufferAttribute(wide(uv), 2), index: new BufferAttribute(new Uint16Array(bytes, ...index), 1),
  });
  await rest();

  const scene = new Scene(), camera = new Camera(), sun = new DirectionalLight(0xffffff, 3), sky = new HemisphereLight(0xffffff, 0x444444, 1.5);
  camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target, sky);

  const paper = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ color: 0x020c1e, opacity: 0.55 }));
  paper.rotation.x = -Math.PI / 2;
  paper.receiveShadow = true;
  scene.add(paper);

  let world, walls, middle, near, map, shared, looks = [], sparing = false, odd = false, primed = false, unseen;

  /** Every tile of the 2D export that lies on the floor or its walls, as squares that can grow and shrink. */
  function tileLook(map, near, { kit, sheet }) {
    const { tiled } = toTiled(map, kit, { width: sheet.width, height: sheet.height });
    const size = kit.tile_size, picture = document.createElement("canvas"), pen = picture.getContext("2d");
    picture.width = tiled.width * size;
    picture.height = tiled.height * size;
    pen.imageSmoothingEnabled = false;
    const columns = sheet.width / size, above = tiled.height - map.height;
    for (const { data } of tiled.layers.filter((layer) => layer.data)) data.forEach((number, i) => {
      if (!number) return;
      const id = (number & 0x1fffffff) - 1, across = number & 0x80000000, down = number & 0x40000000, turned = number & 0x20000000;
      pen.save();
      pen.translate((i % tiled.width + 0.5) * size, (Math.floor(i / tiled.width) + 0.5) * size);
      if (across) pen.scale(-1, 1);
      if (down) pen.scale(1, -1);
      if (turned) pen.transform(0, 1, 1, 0, 0, 0);
      pen.drawImage(sheet, (id % columns) * size, Math.floor(id / columns) * size, size, size, -size / 2, -size / 2, size, size);
      pen.restore();
    });
    const texture = new CanvasTexture(picture);
    texture.flipY = false;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    const middle = [], corner = [], spot = [], far = [], index = [];
    for (let y = -above; y < map.height; y++) for (let x = 0; x < map.width; x++) {
      const d = near(x, y, 2);
      // Nothing is drawn behind the way out: only rock and dark lie there.
      if (d === undefined || map.doors.some((door) => door.leads_to === null && door.side === "north" && y < door.y - 1 && y > door.y - 4 && x >= door.x - 1 && x <= door.x + door.width)) continue;
      const n = middle.length / 3;
      for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        middle.push(x + 0.5, 0.015, y + 0.5);
        corner.push(i - 0.5, j - 0.5);
        spot.push((x + i) / tiled.width, (y + above + j) / tiled.height);
        far.push(d);
      }
      index.push(n, n + 2, n + 1, n, n + 3, n + 2);
    }
    const shape = new BufferGeometry();
    shape.setAttribute("position", new BufferAttribute(new Float32Array(middle), 3));
    shape.setAttribute("corner", new BufferAttribute(new Float32Array(corner), 2));
    shape.setAttribute("spot", new BufferAttribute(new Float32Array(spot), 2));
    shape.setAttribute("far", new BufferAttribute(new Float32Array(far), 1));
    shape.setIndex(index);
    const paint = new ShaderMaterial({
      uniforms: { art: { value: texture }, size: { value: [picture.width, picture.height] }, p: { value: 0 }, leaving: { value: 0 } },
      vertexShader: `
        attribute vec2 corner, spot; attribute float far; uniform float p, leaving; varying vec2 at;
        void main() {
          float k = clamp((p * ${(1 + WAVE).toFixed(3)} - far) / ${WAVE.toFixed(3)}, 0., 1.);
          float g = clamp((k - .42) / .58, 0., 1.) - 1.;
          float size = leaving > .5 ? 1. - smoothstep(0., .45, k) : 1. + 2.2 * g * g * g + 1.2 * g * g;
          at = spot;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(corner.x, 0., corner.y) * min(size, 1.004), 1.);
        }`,
      fragmentShader: `
        uniform sampler2D art; uniform vec2 size; varying vec2 at;
        void main() {
          vec2 dot = at * size, seam = floor(dot + .5), wide = max(fwidth(dot), vec2(.0001));
          vec4 c = texture2D(art, (seam + clamp((dot - seam) / wide, -.5, .5)) / size);
          if (c.a < .5) discard;
          gl_FragColor = vec4(c.rgb, 1.);
        }`,
    });
    const mesh = new Mesh(shape, paint);
    mesh.frustumCulled = false;
    return {
      group: mesh, solid: false,
      set(p, leaving) { paint.uniforms.p.value = p; paint.uniforms.leaving.value = leaving ? 1 : 0; },
      free() { shape.dispose(); paint.dispose(); texture.dispose(); },
    };
  }

  /**
   * What the sun leaves out, painted once for each map: red is how open a spot of floor is (dark along the walls and
   * darker in corners), and green is the glow of the kit's own lights, which walls stop.
   */
  function shadeOf(map, lamps, shared) {
    const FINE = 6, EDGE = 3, wide = (map.width + EDGE * 2) * FINE, tall = (map.height + EDGE * 2) * FINE;
    const isFloor = (x, y) => map.isFloor(Math.floor(x), Math.floor(y));
    // How much rock lies near each spot. It is the same for every kit.
    let rock = shared.rock ?? new Float32Array(wide * tall);
    if (!shared.rock) for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) rock[j * wide + i] = isFloor((i + 0.5) / FINE - EDGE, (j + 0.5) / FINE - EDGE) ? 0 : 1;
    const blur = (from, step, reach) => {
      const to = new Float32Array(from.length), last = from.length - 1;
      for (let n = 0; n <= last; n++) {
        let sum = 0;
        for (let m = n - reach * step, k = -reach; k <= reach; k++, m += step) sum += from[m < 0 ? 0 : m > last ? last : m];
        to[n] = sum / (reach * 2 + 1);
      }
      return to;
    };
    if (!shared.rock) for (const reach of [4, 3]) rock = blur(blur(rock, 1, reach), wide, reach);
    shared.rock = rock;
    const glow = new Float32Array(wide * tall), REACH = 2.7;
    for (const [x, y] of lamps) for (let j = Math.max(0, Math.floor((y - REACH + EDGE) * FINE)); j < Math.min(tall, (y + REACH + EDGE) * FINE); j++)
      for (let i = Math.max(0, Math.floor((x - REACH + EDGE) * FINE)); i < Math.min(wide, (x + REACH + EDGE) * FINE); i++) {
        const [px, py] = [(i + 0.5) / FINE - EDGE, (j + 0.5) / FINE - EDGE], long = Math.hypot(px - x, py - y);
        if (long >= REACH) continue;
        let seen = true;
        for (let k = 0.3; k < long && seen; k += 0.3) seen = isFloor(x + ((px - x) * k) / long, y + ((py - y) * k) / long);
        if (seen) glow[j * wide + i] += (1 - long / REACH) ** 2;
      }
    const data = new Uint8Array(wide * tall * 4);
    for (let n = 0; n < wide * tall; n++) {
      data[n * 4] = 255 * (1 - 0.9 * Math.min(1, rock[n] * 1.25));
      data[n * 4 + 1] = 255 * Math.min(1, glow[n]);
      data[n * 4 + 3] = 255;
    }
    const texture = new DataTexture(data, wide, tall);
    texture.magFilter = texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
    return { texture, edge: EDGE, size: [map.width + EDGE * 2, map.height + EDGE * 2] };
  }

  /**
   * Every piece of a 3D export. Floor grows from the middle of its square. All else is cut off level, at a height that
   * climbs as the wave goes by, so a wall is built up from its foot and never squashed.
   */
  async function solidLook(map, near, places, light, shared, rest, stop, tell) {
    const group = new Group(), byPiece = new Map(), lamps = [];
    for (const place of places) {
      if (!byPiece.has(place[0])) byPiece.set(place[0], []);
      byPiece.get(place[0]).push(place);
    }
    for (const [n, , ...m] of places) if (parts[n].lamp) {
      const [x, y, dx, dy] = [m[9] / 2, m[11] / 2, m[6], m[8]], long = Math.hypot(dx, dy) || 1;
      const spot = [1, -1].map((way) => [x + (dx / long) * 0.35 * way, y + (dy / long) * 0.35 * way]).find(([a, b]) => map.isFloor(Math.floor(a), Math.floor(b)));
      if (spot) lamps.push(spot);
    }
    await rest();
    if (stop()) return;
    const shade = shadeOf(map, lamps, shared);
    const uniforms = {
      p: { value: 0 }, side: { value: 1 }, top: { value: 3 }, shade: { value: shade.texture }, shadeSize: { value: shade.size },
      lamp: { value: new Color(light.lamp).multiplyScalar(light.glow) },
    };
    /** Adds the wave, the painted shade and the lit edge of the cut to one of three.js's own materials. */
    const patch = (material, isFloor, lit) => {
      material.defines = { ...material.defines, ...(isFloor && { GROUND: 1 }) };
      material.customProgramCacheKey = () => `everyroom ${isFloor} ${lit}`;
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = `attribute float far; uniform float p, side, top; varying vec3 vSpot, vFace; varying float vLevel;${WAVES}\n${shader.vertexShader}`
          .replace("#include <begin_vertex>", `#include <begin_vertex>
            float k = waveOf(p, far, ${WAVE.toFixed(2)});
            vLevel = k <= .16 ? -9. : k >= 1. ? 99. : top * (k - .16) / .84;
            #ifdef GROUND
              transformed.xz *= side > 0. ? min(1., 1.02 * smoothstep(.0, .18, k)) : 1. - smoothstep(0., .14, k);
            #endif
            vSpot = (instanceMatrix * vec4(transformed, 1.)).xyz;
            ${lit ? "vFace = normalize(mat3(instanceMatrix) * objectNormal);" : ""}`);
        shader.fragmentShader = `uniform float side; uniform sampler2D shade; uniform vec2 shadeSize; uniform vec3 lamp; varying vec3 vSpot, vFace; varying float vLevel;\n${shader.fragmentShader}`
          .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
            #ifndef GROUND
              if (side * (vSpot.y - vLevel) > 0.) discard;
            #endif`)
          .replace("#include <opaque_fragment>", `
            vec4 painted = texture2D(shade, (vSpot.xz + vFace.xz * .3 + ${shade.edge.toFixed(1)}) / shadeSize);
            outgoingLight *= mix(painted.r, 1., smoothstep(0., 1.9, vSpot.y));
            outgoingLight += diffuseColor.rgb * lamp * painted.g * (1. - smoothstep(1.3, 2.4, vSpot.y));
            #ifndef GROUND
              // The pieces are hollow: what shows inside a cut one is painted as the cut itself.
              #ifdef FLIP_SIDED
                if (side > 0.) outgoingLight = vec3(.93, .66, .33); else
              #endif
              if (vLevel < 50.) outgoingLight = mix(outgoingLight, vec3(1., .78, .42), .9 * smoothstep(.13, .02, abs(vSpot.y - vLevel)));
            #endif
            #include <opaque_fragment>`);
      };
      return material;
    };
    // Each face shows from its front only. Many boards have a face for each side, and the two would flicker.
    const paintOf = (picture, isFloor, side) => {
      const key = `${picture} ${isFloor} ${side}`;
      if (!paints.has(key)) made.push(paints.set(key, patch(new MeshLambertMaterial({ map: pictures[picture], side, shadowSide: DoubleSide }), isFloor, true)).get(key));
      return paints.get(key);
    };
    const paints = new Map(), insides = [], dark = patch(new MeshDepthMaterial({ side: DoubleSide }), false, false), made = [dark];
    let top = 0, count = 0;
    const free = () => { made.forEach((each) => each.dispose()); shade.texture.dispose(); };
    for (const [n, list] of byPiece) {
      // A few pieces at a time, so that no frame waits long.
      if (count++ % 8 === 0) { tell(count / byPiece.size); await rest(); if (stop()) return void free(); }
      const isFloor = list[0][1] === "f";
      const shape = new BufferGeometry(), { index, ...own } = shapeOf(n);
      for (const [name, value] of Object.entries(own)) shape.setAttribute(name, value);
      shape.setIndex(index);
      const mesh = new InstancedMesh(shape, paintOf(parts[n].picture, isFloor, FrontSide), list.length), far = new Float32Array(list.length);
      shape.computeBoundingBox();
      list.forEach(([, , ...m], i) => {
        // The exporter works in meters, 2 to a square. The page works in squares.
        const at = m.map((v) => v / 2);
        mesh.instanceMatrix.array.set([at[0], at[1], at[2], 0, at[3], at[4], at[5], 0, at[6], at[7], at[8], 0, at[9], at[10], at[11], 1], i * 16);
        far[i] = near(at[9], at[11], 2, true) ?? 1;
        if (!isFloor) top = Math.max(top, at[10] + shape.boundingBox.max.y * at[4]);
      });
      shape.setAttribute("far", new InstancedBufferAttribute(far, 1));
      mesh.frustumCulled = false;
      mesh.userData.kind = list[0][1];
      mesh.receiveShadow = true;
      mesh.castShadow = mesh.userData.casts = !isFloor;
      mesh.customDepthMaterial = dark;
      made.push(mesh, shape);
      group.add(mesh);
      if (isFloor || !parts[n].closed) continue;
      // The inside, which shows only while the piece is cut.
      const hollow = new BufferGeometry(), inside = new InstancedMesh(hollow, paintOf(parts[n].picture, false, BackSide), 0);
      for (const [name, value] of Object.entries(shape.attributes)) hollow.setAttribute(name, value);
      hollow.setIndex(index);
      hollow.setDrawRange(0, parts[n].closed);
      inside.instanceMatrix = mesh.instanceMatrix;
      inside.count = list.length;
      inside.frustumCulled = false;
      inside.receiveShadow = true;
      insides.push(inside);
      made.push(inside, hollow);
      group.add(inside);
    }
    uniforms.top.value = Math.max(2.2, top) + 0.1;
    return {
      group, solid: true, light, top: uniforms.top.value,
      /** way: 1 while the pieces build up (or, run backward, come down), and -1 while others build up in their place. */
      set(p, way) {
        uniforms.p.value = p;
        uniforms.side.value = way;
        // On a phone the kit that is going drops its shadows at once: the new one brings its own.
        for (const each of group.children) each.castShadow = Boolean(each.userData.casts) && (way > 0 || !sparing);
        for (const inside of insides) inside.visible = p > 0 && p < 1;
      },
      free,
    };
  }

  /**
   * The plan's own walls, standing up: the same two outlines and the same hatching as on the paper, with sides. At
   * height 0 they lie right on the drawing, so the drawing itself seems to rise.
   */
  function wallsLook(map, near, small) {
    const loops = loopsOf(map), outer = outside(loops, WALL), at = [], face = [], rim = [], far = [], high = [], index = [];
    const quad = (points, normal, rims, highs, d) => {
      const n = at.length / 3;
      points.forEach(([x, y], i) => { at.push(x, 0, y); face.push(...normal); rim.push(...rims[i]); far.push(d[i]); high.push(highs[i]); });
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    loops.forEach((loop, l) => loop.forEach((to, i) => {
      const j = (i + loop.length - 1) % loop.length, from = loop[j], [a, b] = [outer[l][j], outer[l][i]];
      if (isOpen(map, from, to)) return;
      const long = Math.hypot(to[0] - from[0], to[1] - from[1]), n = Math.ceil(long), lerp = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
      // The floor is on the right hand of each side.
      const inward = [-(to[1] - from[1]) / long, 0, (to[0] - from[0]) / long], outward = inward.map((v) => -v);
      for (let k = 0; k < n; k++) {
        const [s, e] = [k / n, (k + 1) / n], [p, q, r, t] = [lerp(from, to, s), lerp(from, to, e), lerp(a, b, s), lerp(a, b, e)];
        const d = [p, q].map(([x, y]) => near(x, y, 1, true)), ends = [[s * long, (1 - s) * long], [e * long, (1 - e) * long]];
        quad([p, q, q, p], inward, [ends[0], ends[1], ends[1], ends[0]], [0, 0, 1, 1], [d[0], d[1], d[1], d[0]]);
        quad([r, t, t, r], outward, [ends[0], ends[1], ends[1], ends[0]], [0, 0, 1, 1], [d[0], d[1], d[1], d[0]]);
        quad([p, q, t, r], [0, 1, 0], [[0, 1], [0, 1], [1, 0], [1, 0]], [1, 1, 1, 1], [d[0], d[1], d[1], d[0]]);
      }
    }));
    const shape = new BufferGeometry(), give = (name, list, wide) => shape.setAttribute(name, new BufferAttribute(new Float32Array(list), wide));
    give("position", at, 3); give("normal", face, 3); give("rim", rim, 2); give("far", far, 1); give("high", high, 1);
    shape.setIndex(index);
    const uniforms = { rise: { value: 0 }, fill: { value: 0 }, top: { value: 3 }, light: { value: [0, 1, 0] } };
    const RISE = `attribute float far, high; uniform float rise, fill, top; varying float vLevel, vUp;${WAVES}
      float heightOf() { return ${TALL.toFixed(1)} * max(0., settle(waveOf(rise, far, .75))) * step(.0001, rise); }
      float levelOf() { float k = waveOf(fill, far, ${WAVE.toFixed(2)}); return k <= .16 ? -9. : k >= 1. ? 99. : top * (k - .16) / .84; }`;
    const paint = new ShaderMaterial({
      // A hair in front of the stone, so that the two don't flicker where they share a face.
      polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -6,
      side: DoubleSide, transparent: true, uniforms,
      vertexShader: `attribute vec2 rim; varying vec2 vRim; varying vec3 vFace, vSpot; varying float vTall;${RISE}
        void main() {
          vTall = heightOf(); vLevel = levelOf(); vRim = rim; vFace = normal; vUp = smoothstep(0., .22, vTall);
          vSpot = vec3(position.x, high * vTall, position.z);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(vSpot, 1.);
        }`,
      fragmentShader: `uniform vec3 light; varying vec2 vRim; varying vec3 vFace, vSpot; varying float vTall, vLevel, vUp;
        float lineAt(float gap, float wide) { return 1. - smoothstep(wide - .5, wide + .5, gap / max(fwidth(gap), .00001)); }
        void main() {
          if (vSpot.y < vLevel) discard;
          bool cap = vFace.y > .5;
          vec3 color = mix(vec3(.045, .15, .33), vec3(.13, .33, .62), cap ? .52 : .12 + .88 * max(0., dot(vFace, light)));
          float ink = max(lineAt(vRim.x, 1.), lineAt(vRim.y, 1.));
          if (cap) {
            float band = (vSpot.x + vSpot.z) / ${(small ? 0.62 : 0.4).toFixed(2)}, off = abs(fract(band + .5) - .5);
            ink = max(ink, .42 * (1. - smoothstep(.2, 1.2, off / max(fwidth(band), .00001))));
          } else {
            color *= mix(.72, 1., clamp(vSpot.y / ${TALL.toFixed(1)}, 0., 1.));
            ink = max(ink, max(lineAt(vTall - vSpot.y, 1.), .8 * lineAt(vSpot.y, 1.)));
          }
          color = mix(color, vec3(.92, .955, 1.), ink);
          if (vLevel > -1.) color = mix(vec3(1., .8, .45), color, smoothstep(0., .1, vSpot.y - vLevel));
          gl_FragColor = vec4(color, vUp);
        }`,
    });
    const dark = new MeshDepthMaterial({ side: DoubleSide });
    dark.customProgramCacheKey = () => "everyroom walls";
    dark.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = `${RISE}\n${shader.vertexShader}`.replace("#include <begin_vertex>", `#include <begin_vertex>
        vLevel = levelOf(); transformed.y = high * heightOf(); vUp = transformed.y;`);
      shader.fragmentShader = `varying float vLevel, vUp;\n${shader.fragmentShader}`.replace("#include <clipping_planes_fragment>", "if (vUp < vLevel) discard;");
    };
    const mesh = new Mesh(shape, paint);
    mesh.customDepthMaterial = dark;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    return {
      mesh,
      set(rise, fill, top) { Object.assign(uniforms.rise, { value: rise }); uniforms.fill.value = fill; uniforms.top.value = top; },
      aim(x, y, z) { const long = Math.hypot(x, y, z); uniforms.light.value = [x / long, y / long, z / long]; },
      free() { shape.dispose(); paint.dispose(); dark.dispose(); },
    };
  }

  /** The way from the start, as flat ribbon just above the floor, so that walls can hide it. */
  function ribbon(runs, wide, height, color, strength = 1) {
    const at = [], index = [];
    for (const { from: [a, b], to: [c, d] } of runs) {
      const [x0, x1, y0, y1] = [Math.min(a, c) - wide / 2, Math.max(a, c) + wide / 2, Math.min(b, d) - wide / 2, Math.max(b, d) + wide / 2];
      const n = at.length / 3;
      at.push(x0, height, y0, x1, height, y0, x1, height, y1, x0, height, y1);
      index.push(n, n + 2, n + 1, n, n + 3, n + 2);
    }
    const shape = new BufferGeometry();
    shape.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
    shape.setIndex(index);
    const mesh = new Mesh(shape, new MeshBasicMaterial({
      color, toneMapped: false,
      // Where two runs meet, only the first is drawn, so that a corner is no darker than the rest.
      ...(strength < 1 && { transparent: true, opacity: strength, depthFunc: LessDepth }),
    }));
    mesh.frustumCulled = false;
    return mesh;
  }

  return {
    /** Starts on a map, with no kit yet. facts and route come from plan.js. wide is how wide to draw the route. */
    begin(facts, route, wide, small) {
      map = readMap(facts.map);
      shared = {};
      if (sparing !== small) {
        sun.shadow.mapSize.setScalar(small ? 1536 : 2048);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
      sparing = small;
      /** The walk from the start to the nearest floor, from 0 to 1. Undefined if no floor is within `reach`. */
      near = (x, y, reach, loose) => {
        const [i, j] = [Math.floor(x), Math.floor(y)];
        let best;
        for (let b = -1; b <= reach; b++) for (let a = -1; a <= 1; a++) {
          const steps = facts.steps.get(`${i + a},${j + b}`);
          if (steps !== undefined && (best === undefined || steps < best)) best = steps;
        }
        if (best === undefined && loose) best = facts.most;
        return best === undefined ? undefined : best / facts.most;
      };
      if (world) {
        scene.remove(world);
        for (const ribbon of world.children.slice(0, 4)) { ribbon.geometry.dispose(); ribbon.material.dispose(); }
        looks.forEach((look) => look.free());
        walls.free();
      }
      world = new Group();
      looks = [];
      walls = wallsLook(map, near, small);
      // Under the way the floor is shaded, softly, so that the line stands out in torchlight and on snow.
      world.add(ribbon(route.runs, wide * 5.6, 0.06, DARK, 0.22), ribbon(route.runs, wide * 3.8, 0.067, DARK, 0.34), ribbon(route.runs, wide * 2.1, 0.075, DARK), ribbon(route.runs, wide * 1.1, 0.085, BRIGHT), walls.mesh);
      scene.add(world);
      const size = Math.hypot(map.width, map.height);
      paper.scale.set(map.width * 2.4, map.height * 2.4, 1);
      paper.position.set(map.width / 2, -0.01, map.height / 2);
      sun.target.position.set(map.width / 2, 0, map.height / 2);
      middle = [map.width / 2, map.height / 2, size];
      const box = sun.shadow.camera;
      [box.left, box.right, box.bottom, box.top, box.near, box.far] = [-size * 0.54, size * 0.54, -size * 0.54, size * 0.54, 1, size * 2.4];
      box.updateProjectionMatrix();
    },

    /** Builds look i. The catalog holds the meshes for every piece. `stop` says whether another map has been asked for. */
    async add(i, catalogs, rest, stop, tell) {
      const solid = isSolid(i), look = solid ? await solidLook(map, near, placements(map, catalogs[i - TILES.length]), LIGHTS[i - TILES.length], shared, rest, stop, tell) : tileLook(map, near, sheets[i]);
      if (!look) return;
      if (looks[i]) { world.remove(looks[i].group); looks[i].free(); }
      looks[i] = look;
      look.group.visible = false;
      world.add(look.group);
    },

    /** Draws look i once where nobody sees it, so that it doesn't stall when its turn comes. What is up must be drawn again. */
    async warm(i, view, place, ratio, rest, stop) {
      await rest();
      if (stop()) return;
      // Phones that can do so build its shaders beside the page. If the 3D is taken away meanwhile, they never answer.
      // The walls, the way and the paper have shaders of their own, which the first kit needs too.
      const paints = new Map([...looks[i].group.children, ...(primed ? [] : [...world.children.slice(0, 4), walls.mesh, paper])].map((mesh) => [mesh.material, mesh]));
      for (const mesh of paints.values()) {
        await Promise.race([renderer.compileAsync(mesh, camera, scene), new Promise((done) => setTimeout(done, 4000))]);
        await rest();
        if (stop()) return;
      }
      // The walk is on the canvas. Its next picture sends this kit to the graphics chip first.
      if (this.inside) return void (unseen = i);
      // The shadows have shaders of their own, so the first 3D kit is drawn without them and then with them. From then on
      // the canvas may hold a kit, which must be drawn again in the same turn, so there is no rest in between.
      const passes = looks[i].solid && !primed ? [false, true] : [true];
      for (const [n, shadows] of passes.entries()) {
        if (n) { await rest(); if (stop()) return; }
        renderer.setScissorTest(true);
        renderer.setScissor(0, 0, 1, 1);
        this.draw(view, place, ratio, i, looks[i].solid ? -1 : i, looks[i].solid ? 0.35 : 1, () => { renderer.shadowMap.autoUpdate = shadows; });
        renderer.setScissorTest(false);
        renderer.clear();
      }
      primed ||= looks[i].solid;
    },

    clear() { renderer.clear(); },
    get ratio() { return renderer.getPixelRatio(); },

    /** Draws look `to` coming in over look `from`, at `p` from 0 to 1. A look of -1 is the bare plan. */
    draw(view, { left: ox, top: oy, width, height }, ratio, from, to, p, frame) {
      // Setting it throws the canvas away and makes a new one, so only when it changes.
      if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
      const { x: w, y: h } = renderer.getSize({ x: 0, y: 0, set(x, y) { this.x = x; this.y = y; return this; } });
      if (w !== width || h !== height) renderer.setSize(width, height, false);
      if (frame && unseen !== undefined) {
        const next = unseen;
        unseen = undefined;
        renderer.setScissorTest(true);
        renderer.setScissor(0, 0, 1, 1);
        if (looks[next] && next !== to) this.draw(view, { left: ox, top: oy, width, height }, ratio, next, next, 1);
        renderer.setScissorTest(false);
      }
      const { rise, fill, turns } = stagesOf(from, to, p), solids = [from, to].filter(isSolid);
      looks.forEach((look, i) => {
        let on = (i === to && p > 0) || (i === from && p < 1);
        if (on && look.solid) {
          look.set(turns ? fill : p, turns || i === to ? 1 : -1);
          if (turns && fill <= 0) on = false;
        } else if (on) {
          // Tiles make way for the walls before those rise, and come back once they are down.
          look.set(!turns ? p : i === from ? clamp(p / 0.4) : clamp((p - 0.5) / 0.5), i === from);
        }
        look.group.visible = on;
      });
      walls.mesh.visible = turns && rise > 0 && fill < 1;
      world.visible = walls.mesh.visible || looks.some((look) => look.group.visible);
      paper.visible = solids.length > 0;
      if (solids.length) {
        // The sun comes up as the walls do, and swings round from one kit to the next.
        const [a, b] = [looks[solids[0]].light, looks[solids.at(-1)].light], k = smooth(p), up = smooth(turns ? Math.min(1, rise * 0.75 + fill * 0.25) : 1);
        const mixed = (key) => a[key] + (b[key] - a[key]) * k, turn = ((mixed("from") - 46 * (1 - up)) * Math.PI) / 180, lift = ((36 + (mixed("up") - 36) * up) * Math.PI) / 180;
        const [cx, cz, size] = middle, way = [Math.cos(turn) * Math.cos(lift), Math.sin(lift), Math.sin(turn) * Math.cos(lift)];
        sun.position.set(cx + way[0] * size, way[1] * size, cz + way[2] * size);
        sun.color.set(a.sun).lerp(tint.set(b.sun), k);
        sky.color.set(a.sky).lerp(tint.set(b.sky), k);
        sky.groundColor.set(a.ground).lerp(tint.set(b.ground), k);
        sun.intensity = mixed("bright") * (0.55 + 0.45 * up);
        sky.intensity = mixed("soft");
        if (turns) { walls.set(rise, fill, looks[solids[0]].top); walls.aim(...way); }
      }
      const { far, place: { s, x, y }, st, ct, sr, cr, mx, my } = view, near = far * 0.3, end = far * 2;
      const [kx, ky, cx, cy] = [(2 * s * far) / width, (2 * s * far) / height, (2 * (x - ox)) / width - 1, 1 - (2 * (y - oy)) / height];
      camera.projectionMatrix.set(kx, 0, -cx, 0, 0, ky, -cy, 0, 0, 0, (end + near) / (near - end), (2 * end * near) / (near - end), 0, 0, -1, 0);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      camera.matrixWorldInverse.set(
        cr, 0, sr, -(mx * cr + my * sr), sr * st, ct, -cr * st, -(mx * sr * st - my * cr * st),
        -sr * ct, st, cr * ct, mx * sr * ct - my * cr * ct - far, 0, 0, 0, 1,
      );
      camera.matrixWorld.copy(camera.matrixWorldInverse).invert();
      // On a phone the shadows move at half the rate of the rest. At the end of a change they are always drawn.
      odd = !odd;
      renderer.shadowMap.autoUpdate = !this.inside && (!sparing || odd || p <= 0.02 || p >= 0.98);
      frame?.({ renderer, camera, paper, group: looks[to]?.group, ribbons: world.children.slice(0, 4) });
      renderer.render(scene, camera);
    },
  };
}
