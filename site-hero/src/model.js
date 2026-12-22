// The map filled with art. It loads after the drawing is up, and draws only when asked.
//
// 2D tiles come from the 2D exporter, which runs here on the map's JSON. 3D pieces come from the .glb files that the 3D
// exporter made when the page was built. Both kinds fill the map in order of the walk from the start.
import {
  AmbientLight, BufferAttribute, BufferGeometry, Camera, CanvasTexture, DirectionalLight, DoubleSide, Group, HemisphereLight,
  InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, NearestFilter,
  PCFShadowMap, PlaneGeometry, SRGBColorSpace, Scene, ShaderMaterial, ShadowMaterial, TextureLoader, WebGLRenderer,
} from "three";
import { readMap } from "../../export/src/map.js";
import { toTiled } from "../../export/src/tiled.js";

const TILES = ["tiny-dungeon", "kenney-caves"];
const AMBER = 0xffc24d, NAVY = 0x0a2347;

const clamp = (t) => Math.min(1, Math.max(0, t));
const smooth = (t) => t * t * (3 - 2 * t);
/** Rises to 1, goes a little past it, and settles. */
const settle = (t) => { const u = t - 1; return 1 + 2.2 * u * u * u + 1.2 * u * u; };

const WAVE = 0.26;
/** How far a square at distance `d` (0 at the start, 1 at the farthest square) is through a change that is at `p`. */
const turnOf = (p, d) => clamp((p * (1 + WAVE) - d) / WAVE);
const grown = (k) => settle(clamp((k - 0.42) / 0.58));
const left = (k) => 1 - smooth(clamp(k / 0.45));

const image = (url) => new Promise((done, fail) => {
  const img = new Image();
  img.onload = () => done(img);
  img.onerror = () => fail(new Error(`Could not load ${url}`));
  img.src = url;
});
const json = async (url) => { const answer = await fetch(url); if (!answer.ok) throw new Error(url); return answer.json(); };

export async function createModel(canvas) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const [parts, bytes, sheets] = await Promise.all([
    json("kit/pieces.json"), fetch("kit/pieces.bin").then((answer) => answer.arrayBuffer()),
    Promise.all(TILES.map(async (name) => ({ kit: await json(`kit/${name}.json`), sheet: await image(`kit/${name}.png`) }))),
  ]);
  const loader = new TextureLoader();
  const pictures = await Promise.all([...new Set(parts.map((part) => part.picture))].sort().map(async (n) => {
    const texture = await loader.loadAsync(`kit/picture-${n}.png`);
    texture.flipY = false;
    texture.colorSpace = SRGBColorSpace;
    return new MeshLambertMaterial({ map: texture, side: DoubleSide });
  }));
  const shapes = parts.map(({ position, normal, uv, index }) => {
    const shape = new BufferGeometry();
    shape.setAttribute("position", new BufferAttribute(new Float32Array(bytes, ...position), 3));
    shape.setAttribute("normal", new BufferAttribute(new Float32Array(bytes, ...normal), 3));
    shape.setAttribute("uv", new BufferAttribute(new Float32Array(bytes, ...uv), 2));
    shape.setIndex(new BufferAttribute(new Uint16Array(bytes, ...index), 1));
    return shape;
  });

  const scene = new Scene(), camera = new Camera(), sun = new DirectionalLight(0xffecd0, 4.3);
  camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target, new HemisphereLight(0xcfe0ff, 0x35598f, 1.7), new AmbientLight(0xffffff, 0.7));

  const paper = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ color: 0x041226, opacity: 0.42 }));
  paper.rotation.x = -Math.PI / 2;
  paper.receiveShadow = true;
  scene.add(paper);

  let world, looks = [];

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

  /** Every piece of a 3D export. Walls rise from their line, and floor grows from the middle of its square. */
  function solidLook(map, near, places) {
    const group = new Group(), byPiece = new Map();
    for (const place of places) byPiece.set(place[0], [...(byPiece.get(place[0]) ?? []), place]);
    const sets = [...byPiece].map(([n, list]) => {
      const mesh = new InstancedMesh(shapes[n], pictures[parts[n].picture], list.length);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.castShadow = list[0][1] !== "f";
      group.add(mesh);
      const each = list.map(([, kind, ...m]) => {
        // The exporter works in meters, 2 to a square. The page works in squares.
        const at = m.map((v) => v / 2);
        const d = near(at[9], at[11], 2, true) ?? 1;
        return { kind, at, d };
      });
      return { mesh, each };
    });
    const write = (p, leaving) => {
      for (const { mesh, each } of sets) {
        const out = mesh.instanceMatrix.array;
        each.forEach(({ kind, at, d }, i) => {
          const k = turnOf(p, d), g = Math.max(0.0001, leaving ? left(k) : grown(k));
          // Floor grows across. Walls, corners and doorways grow up. Things do both.
          const wide = kind === "f" ? Math.min(g, 1) : kind === "j" ? g : g > 0.001 ? 1 : 0.0001, high = kind === "f" ? 1 : g;
          const o = i * 16;
          for (let c = 0; c < 3; c++) {
            out[o + c * 4] = at[c * 3] * wide;
            out[o + c * 4 + 1] = at[c * 3 + 1] * high;
            out[o + c * 4 + 2] = at[c * 3 + 2] * wide;
            out[o + c * 4 + 3] = 0;
          }
          out[o + 12] = at[9];
          out[o + 13] = at[10] * high;
          out[o + 14] = at[11];
          out[o + 15] = 1;
        });
        mesh.instanceMatrix.needsUpdate = true;
      }
    };
    let last;
    return {
      group, solid: true,
      set(p, leaving) { const now = `${p} ${leaving}`; if (now !== last) write(p, leaving); last = now; },
      free() { for (const { mesh } of sets) mesh.dispose(); },
    };
  }

  /** The way from the start, as flat ribbon just above the floor, so that walls can hide it. */
  function ribbon(runs, wide, height, color) {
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
    const mesh = new Mesh(shape, new MeshBasicMaterial({ color, toneMapped: false }));
    mesh.frustumCulled = false;
    return mesh;
  }

  return {
    /** facts and route come from plan.js. scenes are the 3D exports of this map. wide is how wide to draw the route. */
    setMap(facts, route, scenes, wide) {
      if (world) { scene.remove(world); looks.forEach((look) => look.free()); }
      const map = readMap(facts.map);
      /** The walk from the start to the nearest floor, from 0 to 1. Undefined if no floor is within `reach`. */
      const near = (x, y, reach, loose) => {
        const [i, j] = [Math.floor(x), Math.floor(y)];
        let best;
        for (let b = -1; b <= reach; b++) for (let a = -1; a <= 1; a++) {
          const steps = facts.steps.get(`${i + a},${j + b}`);
          if (steps !== undefined && (best === undefined || steps < best)) best = steps;
        }
        if (best === undefined && loose) best = facts.most;
        return best === undefined ? undefined : best / facts.most;
      };
      world = new Group();
      looks = [...sheets.map((sheet) => tileLook(map, near, sheet)), ...scenes.map((places) => solidLook(map, near, places))];
      world.add(ribbon(route.runs, wide * 1.9, 0.075, NAVY), ribbon(route.runs, wide, 0.085, AMBER), ...looks.map((look) => look.group));
      scene.add(world);
      const size = Math.max(map.width, map.height);
      paper.scale.set(map.width * 2, map.height * 2, 1);
      paper.position.set(map.width / 2, -0.01, map.height / 2);
      sun.target.position.set(map.width / 2, 0, map.height / 2);
      sun.position.set(map.width / 2 - size * 0.42, size * 0.95, map.height / 2 - size * 0.34);
      const box = sun.shadow.camera;
      [box.left, box.right, box.bottom, box.top, box.near, box.far] = [-size * 0.75, size * 0.75, -size * 0.75, size * 0.75, 1, size * 2.4];
      box.updateProjectionMatrix();
    },

    /** Draws look `to` coming in over look `from`, at `p` from 0 to 1. A look of -1 is the bare plan. */
    draw(view, { left: ox, top: oy, width, height }, ratio, from, to, p) {
      renderer.setPixelRatio(ratio);
      const { x: w, y: h } = renderer.getSize({ x: 0, y: 0, set(x, y) { this.x = x; this.y = y; return this; } });
      if (w !== width || h !== height) renderer.setSize(width, height, false);
      looks.forEach((look, i) => {
        look.group.visible = (i === to && p > 0) || (i === from && p < 1);
        if (look.group.visible) look.set(p, i === from);
      });
      world.visible = looks.some((look) => look.group.visible);
      paper.visible = looks.some((look) => look.solid && look.group.visible);
      const { far, place: { s, x, y }, st, ct, sr, cr, mx, my } = view, near = far * 0.3, end = far * 2;
      const [kx, ky, cx, cy] = [(2 * s * far) / width, (2 * s * far) / height, (2 * (x - ox)) / width - 1, 1 - (2 * (y - oy)) / height];
      camera.projectionMatrix.set(kx, 0, -cx, 0, 0, ky, -cy, 0, 0, 0, (end + near) / (near - end), (2 * end * near) / (near - end), 0, 0, -1, 0);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      camera.matrixWorldInverse.set(
        cr, 0, sr, -(mx * cr + my * sr), sr * st, ct, -cr * st, -(mx * sr * st - my * cr * st),
        -sr * ct, st, cr * ct, mx * sr * ct - my * cr * ct - far, 0, 0, 0, 1,
      );
      camera.matrixWorld.copy(camera.matrixWorldInverse).invert();
      renderer.render(scene, camera);
    },
  };
}
