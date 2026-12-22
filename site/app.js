import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { exportMap, jobSpots, zip } from "./export/src/index.js";

// --- Hero Media Mode Switcher ---
const HERO_CAPTIONS = {
  film2d3d: "Mine 4 from one layout JSON: 2D Tiled in Kenney Tiny Dungeon and 3D glTF in KayKit Dungeon.",
  walk: "Eye-level walkthrough of Mine 4 in KayKit Dungeon with the 2D map beside it.",
  still: "The same Mine 4 layout side by side: 2D Tiny Dungeon on the left, 3D KayKit Dungeon on the right.",
};

const heroTabs = document.querySelectorAll("[data-hero-mode]");
const heroViews = {
  film2d3d: document.getElementById("hero-video-film"),
  walk: document.getElementById("hero-video-walk"),
  still: document.getElementById("hero-img-still"),
};
const heroCaption = document.getElementById("hero-caption");

heroTabs.forEach((btn) => {
  btn.addEventListener("click", () => {
    const mode = btn.dataset.heroMode;
    heroTabs.forEach((b) => {
      const active = b === btn;
      b.classList.toggle("on", active);
      b.setAttribute("aria-selected", String(active));
    });
    for (const [k, el] of Object.entries(heroViews)) {
      const active = k === mode;
      el.classList.toggle("active", active);
      if (el.tagName === "VIDEO") {
        if (active) el.play().catch(() => {});
        else el.pause();
      }
    }
    heroCaption.textContent = HERO_CAPTIONS[mode];
  });
});

// --- Section 01: One layout, any look (6 distinct looks, short labels, no near-repeats) ---
const LOOKS = [
  {
    id: "mine-4-godot",
    label: "Dungeon 3D",
    meta: "Mine 4 · Godot 3D · KayKit Dungeon",
    type: "single",
    src: "media/mine-4-godot.png",
    caption: "Mine 4 exported to .glb and opened in Godot 3D (KayKit Dungeon, CC0).",
  },
  {
    id: "mine-4-2d-unity",
    label: "Dungeon 2D",
    meta: "Mine 4 · Unity 2D · Tiny Dungeon",
    type: "single",
    src: "media/mine-4-2d-unity.png",
    caption: "The same Mine 4 layout exported to Tiled (.tmx) and opened in Unity 2D (Kenney Tiny Dungeon, CC0).",
  },
  {
    id: "dungeon-1-unity",
    label: "Space station",
    meta: "Dungeon 1 · Unity 3D · Kenney Space",
    type: "single",
    src: "media/dungeon-1-unity.png",
    caption: "Dungeon 1 swapped to Kenney's Modular Space Kit in Unity 3D—only the kit file changed.",
  },
  {
    id: "dungeon-3-caves",
    label: "Caves 2D",
    meta: "Dungeon 3 · Godot & Unity 2D · Kenney Caves",
    type: "pair",
    srcA: "media/dungeon-3-godot.png",
    capA: "Godot 2D (YATI)",
    srcB: "media/dungeon-3-unity.png",
    capB: "Unity 2D (SuperTiled2Unity)",
    caption: "Dungeon 3 with Kenney Caves & Dungeons opened in Godot and Unity 2D.",
  },
  {
    id: "separate-1-2d",
    label: "Separate rooms",
    meta: "Separate Rooms 1 · Godot & Unity 2D",
    type: "pair",
    srcA: "media/rooms-1-godot.png",
    capA: "Godot 2D",
    srcB: "media/rooms-1-unity.png",
    capB: "Unity 2D",
    caption: "Separate Rooms 1 with paired door triggers opened in Godot and Unity 2D.",
  },
  {
    id: "one-room-video",
    label: "Kit swap film",
    meta: "Mine 4 · Four kits · 10 s",
    type: "video",
    src: "media/one-room-many-kits-16x9.mp4",
    poster: "media/one-room-many-kits-16x9-still.jpg",
    caption: "One room fading across four CC0 kits with no code changes.",
  },
];

const lookChips = document.getElementById("look-chips");
const lookImgSingle = document.getElementById("look-img-single");
const lookPair = document.getElementById("look-pair");
const lookImgA = document.getElementById("look-img-a");
const lookCapA = document.getElementById("look-cap-a");
const lookImgB = document.getElementById("look-img-b");
const lookCapB = document.getElementById("look-cap-b");
const lookVideo = document.getElementById("look-video");
const lookMeta = document.getElementById("look-plate-meta");
const lookCaption = document.getElementById("look-caption");

function selectLook(look) {
  for (const btn of lookChips.children) {
    const active = btn.dataset.lookId === look.id;
    btn.classList.toggle("on", active);
    btn.setAttribute("aria-selected", String(active));
  }
  lookMeta.textContent = look.meta;
  lookCaption.textContent = look.caption;

  lookImgSingle.classList.toggle("hidden", look.type !== "single");
  lookPair.classList.toggle("hidden", look.type !== "pair");
  lookVideo.classList.toggle("hidden", look.type !== "video");

  if (look.type === "single") {
    lookVideo.pause();
    lookImgSingle.src = look.src;
    lookImgSingle.alt = look.label;
  } else if (look.type === "pair") {
    lookVideo.pause();
    lookImgA.src = look.srcA;
    lookCapA.textContent = look.capA;
    lookImgB.src = look.srcB;
    lookCapB.textContent = look.capB;
  } else {
    lookVideo.poster = look.poster;
    if (!lookVideo.src.endsWith(look.src)) lookVideo.src = look.src;
    lookVideo.play().catch(() => {});
  }
}

LOOKS.forEach((look, i) => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `chip${i === 0 ? " on" : ""}`;
  btn.role = "tab";
  btn.setAttribute("aria-selected", String(i === 0));
  btn.dataset.lookId = look.id;
  btn.textContent = look.label;
  btn.addEventListener("click", () => selectLook(look));
  lookChips.appendChild(btn);
});

// --- Section 03: Planted Bugs Tabs ---
const BUGS = {
  hallway: {
    term: [
      { cls: "dim", text: "$ python3 tools/plant_bugs.py\n== layout-hallway-too-long: off-by-one (> instead of >=)\n" },
      { cls: "dim", text: "-    if here >= longest || at.x == usize::MAX || at.y == usize::MAX {\n+    if here > longest || at.x == usize::MAX || at.y == usize::MAX {\n\n" },
      { cls: "bad", text: "error: `is_led` has goals that its tactic doesn't prove --> layouts/src/lib.rt:692:1\n" },
      { cls: "dim", text: "without the proof: shipped a hallway one step longer than ordered" },
    ],
    summary: "The map checker lost one '=' and the search changed to match. Rattle refused the build.",
  },
  corners: {
    term: [
      { cls: "dim", text: "$ python3 tools/plant_bugs.py\n== layout-corner-walls: wall check stops early at diagonal corners\n" },
      { cls: "dim", text: "-    if at.x == to.x && at.y == to.y {\n+    if (at.x == to.x) == (at.y == to.y) {\n\n" },
      { cls: "bad", text: "error: `has_way_toward` has goals that its tactic doesn't prove --> layouts/src/lib.rt:1033:1\n" },
      { cls: "dim", text: "without the proof: left thin walls where two rooms met near a corner" },
    ],
    summary: "The search stopped keeping walls thick at corners, and the wall checker refused to compile.",
  },
  skip: {
    term: [
      { cls: "dim", text: "$ python3 tools/plant_bugs.py\n== builder-skip-check: room builder bypasses rooms::is_valid\n" },
      { cls: "dim", text: "-                if rooms::is_valid(&room) {\n+                if true {\n\n" },
      { cls: "bad", text: "error: `build` has goals that its tactic doesn't prove --> builder/src/lib.rt:53:1\nopen goal: returns-then, line 73\n" },
      { cls: "dim", text: "without the proof: shipped a room with no reachable entrance" },
    ],
    summary: "Skipping the checker breaks the contract: Rattle stops the build before any binary is emitted.",
  },
};

const bugTabs = document.querySelectorAll("[data-bug]");
const bugOutput = document.getElementById("bug-output");
const bugSummary = document.getElementById("bug-summary");

function renderBug(key) {
  const bug = BUGS[key];
  bugOutput.textContent = "";
  for (const part of bug.term) {
    const span = document.createElement("span");
    span.className = part.cls;
    span.textContent = part.text;
    bugOutput.appendChild(span);
  }
  bugSummary.textContent = bug.summary;
}

bugTabs.forEach((btn) => {
  btn.addEventListener("click", () => {
    bugTabs.forEach((b) => {
      const on = b === btn;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", String(on));
    });
    renderBug(btn.dataset.bug);
  });
});
renderBug("hallway");

// --- Section 04: Copy Agent Commands ---
const copyAgentBtn = document.getElementById("copy-agent-cmd");
const agentCode = document.getElementById("agent-code");
copyAgentBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(agentCode.textContent);
    copyAgentBtn.textContent = "Copied";
    setTimeout(() => { copyAgentBtn.textContent = "Copy commands"; }, 1600);
  } catch {
    copyAgentBtn.textContent = "Copy failed";
  }
});

// --- Section 02: Live Seed Workbench (2D Blueprint + 3D Three.js + Export Downloads) ---
const ORDER_NAMES = {
  "mine-north": "Mine",
  dungeon: "Dungeon",
  separate: "Separate rooms",
};

const state = {
  order: "mine-north",
  seed: 4,
  kit: "kaykit-dungeon",
  currentMap: null,
  renderSeq: 0,
};

const seedCache = new Map();
const kitJsonCache = new Map();
const kitAssetCache = new Map();

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.json();
}

async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function loadSeed(order, seed) {
  const key = `${order}-${seed}`;
  if (!seedCache.has(key)) seedCache.set(key, fetchJson(`seeds/${key}.json`));
  return seedCache.get(key);
}

async function loadKit(kitName) {
  if (!kitJsonCache.has(kitName)) kitJsonCache.set(kitName, fetchJson(`kits/${kitName}/kit.json`));
  return kitJsonCache.get(kitName);
}

function makeKitReader(kitName) {
  return async (relPath) => {
    const key = `${kitName}/${relPath}`;
    if (!kitAssetCache.has(key)) kitAssetCache.set(key, fetchBytes(`kits/${key}`));
    return kitAssetCache.get(key);
  };
}

// 2D Architectural Blueprint Canvas Renderer
const blueprintCanvas = document.getElementById("blueprint-canvas");
const planMeta = document.getElementById("plan-meta");
const witnessText = document.getElementById("seed-witness-text");

function drawBlueprint2D(map) {
  const rect = blueprintCanvas.parentElement.getBoundingClientRect();
  const cssW = Math.max(260, Math.floor(rect.width));
  const cssH = Math.max(220, Math.floor(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  blueprintCanvas.width = cssW * dpr;
  blueprintCanvas.height = cssH * dpr;
  const ctx = blueprintCanvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.fillStyle = "#082042";
  ctx.fillRect(0, 0, cssW, cssH);

  const pad = 26;
  const cell = Math.min((cssW - pad * 2) / map.width, (cssH - pad * 2) / map.height);
  const ox = Math.round((cssW - map.width * cell) / 2);
  const oy = Math.round((cssH - map.height * cell) / 2);

  // Square grid
  ctx.strokeStyle = "rgba(156, 196, 255, 0.10)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= map.width; x++) {
    const px = ox + x * cell;
    ctx.moveTo(px, oy);
    ctx.lineTo(px, oy + map.height * cell);
  }
  for (let y = 0; y <= map.height; y++) {
    const py = oy + y * cell;
    ctx.moveTo(ox, py);
    ctx.lineTo(ox + map.width * cell, py);
  }
  ctx.stroke();

  ctx.strokeStyle = "rgba(207, 227, 255, 0.42)";
  ctx.strokeRect(ox, oy, map.width * cell, map.height * cell);

  const isFloor = (x, y) => y >= 0 && y < map.height && x >= 0 && x < map.width && map.floor[y][x] === ".";

  // Hatch rock squares bordering floor
  ctx.strokeStyle = "rgba(143, 179, 230, 0.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (isFloor(x, y)) continue;
      const nearFloor =
        isFloor(x + 1, y) || isFloor(x - 1, y) || isFloor(x, y + 1) || isFloor(x, y - 1) ||
        isFloor(x + 1, y + 1) || isFloor(x - 1, y - 1) || isFloor(x + 1, y - 1) || isFloor(x - 1, y + 1);
      if (!nearFloor) continue;
      const px = ox + x * cell;
      const py = oy + y * cell;
      ctx.moveTo(px, py + cell);
      ctx.lineTo(px + cell, py);
    }
  }
  ctx.stroke();

  ctx.fillStyle = "rgba(116, 179, 255, 0.14)";
  for (const h of map.hallways ?? []) {
    for (const part of h.parts) {
      ctx.fillRect(ox + part.x * cell, oy + part.y * cell, part.width * cell, part.height * cell);
    }
  }

  ctx.fillStyle = "rgba(186, 219, 255, 0.22)";
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (isFloor(x, y)) {
        ctx.fillRect(ox + x * cell, oy + y * cell, cell + 0.3, cell + 0.3);
      }
    }
  }

  // Wall edges
  ctx.strokeStyle = "#e8f1ff";
  ctx.lineWidth = Math.max(1.2, cell * 0.14);
  ctx.lineCap = "square";
  ctx.beginPath();
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (!isFloor(x, y)) continue;
      const px = ox + x * cell;
      const py = oy + y * cell;
      if (!isFloor(x, y - 1)) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (!isFloor(x + 1, y)) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
      if (!isFloor(x, y + 1)) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
      if (!isFloor(x - 1, y)) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
    }
  }
  ctx.stroke();

  // Room guides and IDs
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = "rgba(156, 196, 255, 0.4)";
  ctx.lineWidth = 1;
  ctx.font = `${Math.max(9, Math.min(12, cell * 0.9))}px "DejaVu Sans Mono", monospace`;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  for (const room of map.rooms) {
    ctx.strokeRect(ox + room.x * cell, oy + room.y * cell, room.width * cell, room.height * cell);
    ctx.fillStyle = "rgba(188, 214, 255, 0.72)";
    ctx.fillText(`R${room.id}`, ox + room.x * cell + 3, oy + room.y * cell + 2);
  }
  ctx.restore();

  // Doors
  const doorById = new Map((map.doors ?? []).map((d) => [d.id, d]));
  ctx.fillStyle = "rgba(255, 182, 119, 0.72)";
  ctx.strokeStyle = "#ffb677";
  ctx.lineWidth = 1.4;
  for (const door of map.doors ?? []) {
    const dx = ox + door.x * cell;
    const dy = oy + door.y * cell;
    ctx.fillRect(dx, dy, door.width * cell, door.height * cell);
    ctx.strokeRect(dx, dy, door.width * cell, door.height * cell);
  }

  // Paired door arcs
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = "rgba(255, 182, 119, 0.85)";
  ctx.lineWidth = 1.4;
  for (const door of map.doors ?? []) {
    if (door.leads_to === null || door.leads_to === undefined || door.id > door.leads_to) continue;
    const other = doorById.get(door.leads_to);
    if (!other) continue;
    const ax = ox + (door.x + door.width / 2) * cell;
    const ay = oy + (door.y + door.height / 2) * cell;
    const bx = ox + (other.x + other.width / 2) * cell;
    const by = oy + (other.y + other.height / 2) * cell;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const bulge = Math.min(26, len * 0.2);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(mx - (dy / len) * bulge, my + (dx / len) * bulge, bx, by);
    ctx.stroke();
  }
  ctx.restore();

  // Job markers
  const JOB_STYLE = {
    start: { letter: "S", color: "#9ef7c8" },
    exit: { letter: "E", color: "#ff9478" },
    boss: { letter: "B", color: "#ff9478" },
    fight: { letter: "F", color: "#ffd166" },
    item: { letter: "I", color: "#8fd3ff" },
  };
  const spots = jobSpots({ ...map, isFloor });
  const badgeR = Math.max(6, Math.min(9.5, cell * 0.72));
  ctx.font = `700 ${Math.max(8, Math.round(badgeR * 1.15))}px "DejaVu Sans Mono", monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const spot of spots) {
    const st = JOB_STYLE[spot.job] ?? { letter: spot.job[0].toUpperCase(), color: "#e8f1ff" };
    const cx = ox + (spot.x + 0.5) * cell;
    const cy = oy + (spot.y + 0.5) * cell;
    ctx.beginPath();
    ctx.arc(cx, cy, badgeR, 0, Math.PI * 2);
    ctx.fillStyle = "#082042";
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = st.color;
    ctx.stroke();
    ctx.fillStyle = st.color;
    ctx.fillText(st.letter, cx, cy + 0.5);
  }

  // Ruler scale ticks & bar
  ctx.fillStyle = "rgba(188, 214, 255, 0.75)";
  ctx.font = '10px "DejaVu Sans Mono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  for (let x = 0; x <= map.width; x += 10) {
    ctx.fillText(String(x), ox + x * cell, oy - 4);
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const barW = 5 * cell;
  const barY = cssH - 15;
  ctx.strokeStyle = "#e8f1ff";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(ox, barY);
  ctx.lineTo(ox + barW, barY);
  ctx.moveTo(ox, barY - 3);
  ctx.lineTo(ox, barY + 3);
  ctx.moveTo(ox + barW, barY - 3);
  ctx.lineTo(ox + barW, barY + 3);
  ctx.stroke();
  ctx.fillText("5 sq = 10 m", ox + barW + 8, barY - 5);
}

// 3D Three.js Scene Renderer
const threeCanvas = document.getElementById("three-canvas");
const viewerStatus = document.getElementById("viewer-status");
const exportMeta = document.getElementById("export-meta");

const renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color("#0a2244");
scene.fog = new THREE.Fog("#0a2244", 180, 520);

const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 2000);
const controls = new OrbitControls(camera, threeCanvas);
controls.enableDamping = false;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 8;
controls.maxDistance = 600;
let renderQueued = false;
function requestRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    renderer.render(scene, camera);
  });
}
controls.addEventListener("change", requestRender);

const hemiLight = new THREE.HemisphereLight("#fff6ea", "#2a4e84", 2.0);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight("#ffe8c8", 2.4);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.normalBias = 0.06;
scene.add(keyLight, keyLight.target);

const fillLight = new THREE.DirectionalLight("#8cc4ff", 0.75);
scene.add(fillLight);

let activeRoot = null;
let defaultCameraPos = new THREE.Vector3(40, 50, 70);
let defaultTarget = new THREE.Vector3(20, 0, 20);
const loader = new GLTFLoader();

function resizeThree() {
  const box = threeCanvas.parentElement.getBoundingClientRect();
  const w = Math.max(260, Math.floor(box.width));
  const h = Math.max(220, Math.floor(box.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

// Exact projected bounding-box fit so the whole 3D map stays inside the frame at any aspect ratio
function fitCameraToScene(root, map, square) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  if (box.isEmpty()) {
    center.set((map.width * square) / 2, 0, (map.height * square) / 2);
    size.set(map.width * square, 6, map.height * square);
  } else {
    box.getCenter(center);
    box.getSize(size);
  }

  const dir = new THREE.Vector3(0.45, 0.82, 0.65).normalize();
  const corners = [
    new THREE.Vector3(box.min.x, box.min.y, box.min.z),
    new THREE.Vector3(box.min.x, box.min.y, box.max.z),
    new THREE.Vector3(box.min.x, box.max.y, box.min.z),
    new THREE.Vector3(box.min.x, box.max.y, box.max.z),
    new THREE.Vector3(box.max.x, box.min.y, box.min.z),
    new THREE.Vector3(box.max.x, box.min.y, box.max.z),
    new THREE.Vector3(box.max.x, box.max.y, box.min.z),
    new THREE.Vector3(box.max.x, box.max.y, box.max.z),
  ];

  const look = center.clone();
  let dist = Math.max(size.x, size.z, 20) * 1.6;
  const aim = () => {
    camera.position.copy(look).addScaledVector(dir, dist);
    camera.lookAt(look);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
  };
  aim();

  // Iteratively center and zoom until all 8 corners sit cleanly within 84% of the viewport
  for (let i = 0; i < 8; i++) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const c of corners) {
      const p = c.clone().project(camera);
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const spanX = (maxX - minX) / 2;
    const spanY = (maxY - minY) / 2;
    const fill = Math.max(spanX, spanY);
    if (fill > 0.01) {
      dist *= fill / 0.84;
    }
    const offX = (minX + maxX) / 2;
    const offY = (minY + maxY) / 2;
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    look.addScaledVector(right, offX * halfH * camera.aspect * 0.5);
    look.addScaledVector(up, offY * halfH * 0.5);
    aim();
  }

  defaultTarget.copy(look);
  defaultCameraPos.copy(camera.position);
  controls.target.copy(defaultTarget);
  controls.update();

  const span = Math.max(size.x, size.z, 20);
  scene.fog.near = dist * 1.3;
  scene.fog.far = dist * 3.5;
  keyLight.position.set(defaultTarget.x - span * 0.5, span * 1.15, defaultTarget.z - span * 0.35);
  keyLight.target.position.copy(defaultTarget);
  const r = span * 0.75;
  Object.assign(keyLight.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: span * 4 });
  keyLight.shadow.camera.updateProjectionMatrix();
  fillLight.position.set(defaultTarget.x + span * 0.7, span * 0.6, defaultTarget.z + span * 0.6);
}

function disposeObject(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.geometry?.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) m?.dispose();
    }
  });
}

document.getElementById("reset-camera-btn").addEventListener("click", () => {
  camera.position.copy(defaultCameraPos);
  controls.target.copy(defaultTarget);
  controls.update();
  renderer.render(scene, camera);
});

async function refreshWorkbench() {
  const seq = ++state.renderSeq;
  window.siteReady = false;
  viewerStatus.textContent = "Building .glb...";
  planMeta.textContent = `${ORDER_NAMES[state.order] ?? state.order} #${state.seed}`;

  try {
    const [map, kit] = await Promise.all([loadSeed(state.order, state.seed), loadKit(state.kit)]);
    if (seq !== state.renderSeq) return;
    state.currentMap = map;

    witnessText.textContent = `${map.width} × ${map.height} squares · ${map.rooms.length} rooms · ${map.join}`;
    drawBlueprint2D(map);

    const { files } = await exportMap({
      map,
      kit,
      read: makeKitReader(state.kit),
      format: "glb",
      name: `${state.order}-${state.seed}-${state.kit}`,
    });
    if (seq !== state.renderSeq) return;

    const glbBytes = files[0].bytes;
    const ab = glbBytes.buffer.slice(glbBytes.byteOffset, glbBytes.byteOffset + glbBytes.byteLength);
    const gltf = await loader.parseAsync(ab, "");
    if (seq !== state.renderSeq) return;

    if (activeRoot) {
      scene.remove(activeRoot);
      disposeObject(activeRoot);
    }
    activeRoot = gltf.scene;
    let meshCount = 0;
    activeRoot.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = !o.name.startsWith("floor") && !o.parent?.name.startsWith("floor");
      o.receiveShadow = true;
      meshCount++;
    });
    scene.add(activeRoot);

    resizeThree();
    fitCameraToScene(activeRoot, map, kit.square ?? 2);
    renderer.render(scene, camera);

    const kb = (glbBytes.byteLength / 1024).toFixed(0);
    viewerStatus.textContent = `${meshCount} meshes · ${kb} KB .glb`;
    exportMeta.textContent = `${ORDER_NAMES[state.order] ?? state.order} #${state.seed} ready`;
    window.lastMeshCount = meshCount;
    window.siteReady = true;
  } catch (err) {
    console.error("Workbench error:", err);
    viewerStatus.textContent = `Error: ${err.message}`;
  }
}

// Seed chip setup (1 .. 12)
const seedChipsEl = document.getElementById("seed-chips");
for (let s = 1; s <= 12; s++) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `chip${s === state.seed ? " on" : ""}`;
  btn.dataset.seed = String(s);
  btn.textContent = String(s);
  btn.addEventListener("click", () => {
    state.seed = s;
    for (const b of seedChipsEl.children) b.classList.toggle("on", Number(b.dataset.seed) === s);
    refreshWorkbench();
  });
  seedChipsEl.appendChild(btn);
}

const orderChipsEl = document.getElementById("order-chips");
orderChipsEl.querySelectorAll("[data-order]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.order = btn.dataset.order;
    orderChipsEl.querySelectorAll("[data-order]").forEach((b) => b.classList.toggle("on", b === btn));
    refreshWorkbench();
  });
});

const kitChipsEl = document.getElementById("kit-chips");
kitChipsEl.querySelectorAll("[data-kit]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.kit = btn.dataset.kit;
    kitChipsEl.querySelectorAll("[data-kit]").forEach((b) => b.classList.toggle("on", b === btn));
    refreshWorkbench();
  });
});

function triggerDownload(filename, bytes, mime = "application/octet-stream") {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.getElementById("download-glb-btn").addEventListener("click", async () => {
  if (!state.currentMap) return;
  exportMeta.textContent = "Packing .glb...";
  const kit = await loadKit(state.kit);
  const name = `${state.order}-${state.seed}-${state.kit}`;
  const { files } = await exportMap({ map: state.currentMap, kit, read: makeKitReader(state.kit), format: "glb", name });
  triggerDownload(files[0].name, files[0].bytes, "model/gltf-binary");
  exportMeta.textContent = `Downloaded ${files[0].name}`;
});

document.getElementById("download-zip-btn").addEventListener("click", async () => {
  if (!state.currentMap) return;
  exportMeta.textContent = "Packing .tmj + PNG...";
  const tinyKit = await loadKit("tiny-dungeon");
  const name = `${state.order}-${state.seed}-tiny-dungeon`;
  const { files } = await exportMap({ map: state.currentMap, kit: tinyKit, read: makeKitReader("tiny-dungeon"), format: "tmj", name });
  const archive = zip(files);
  triggerDownload(`${name}.zip`, archive, "application/zip");
  exportMeta.textContent = `Downloaded ${name}.zip`;
});

window.addEventListener("resize", () => {
  if (state.currentMap) drawBlueprint2D(state.currentMap);
  resizeThree();
  if (activeRoot && state.currentMap) {
    fitCameraToScene(activeRoot, state.currentMap, 2);
  }
  renderer.render(scene, camera);
});

resizeThree();
refreshWorkbench();
