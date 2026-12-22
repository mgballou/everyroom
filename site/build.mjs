import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKTREE = resolve(HERE, "..");
const REPO_OUT = existsSync(join(WORKTREE, "out", "site-seeds"))
  ? join(WORKTREE, "out")
  : resolve(WORKTREE, "..", "..");
const DIST = join(WORKTREE, "out", "site-dist");
const THREE_ROOT = existsSync(join(WORKTREE, "export", "node_modules", "three"))
  ? join(WORKTREE, "export", "node_modules", "three")
  : "export/node_modules/three";

function ensureExists(path) {
  if (!existsSync(path)) throw new Error(`Missing required source path: ${path}`);
}

function copyFile(src, dest) {
  ensureExists(src);
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(src, dest);
}

function copyDir(src, dest) {
  ensureExists(src);
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(src, dest, { recursive: true });
}

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

// 1. Static site entry files
for (const name of ["index.html", "styles.css", "app.js"]) {
  copyFile(join(HERE, name), join(DIST, name));
}

// 2. Exporter ES module library
copyDir(join(WORKTREE, "export", "src"), join(DIST, "export", "src"));

// 3. Art kits (2D & 3D)
for (const kit of ["tiny-dungeon", "kenney-caves", "kaykit-dungeon", "kenney-space"]) {
  copyDir(join(WORKTREE, "export", "kits", kit), join(DIST, "kits", kit));
}

// 4. Three.js ES modules + all transitive relative imports inside build/ and examples/jsm/
const threeFiles = [
  "build/three.module.js",
  "build/three.core.js",
  "examples/jsm/loaders/GLTFLoader.js",
  "examples/jsm/controls/OrbitControls.js",
  "examples/jsm/utils/BufferGeometryUtils.js",
  "examples/jsm/utils/SkeletonUtils.js",
];
for (const rel of threeFiles) {
  copyFile(join(THREE_ROOT, rel), join(DIST, "vendor", "three", rel));
}

// 5. Pre-built proved layout seeds (index.json + plain layout JSONs for mine-north, dungeon, separate 1..12)
const seedsSrc = join(REPO_OUT, "site-seeds");
const seedsDest = join(DIST, "seeds");
ensureExists(seedsSrc);
mkdirSync(seedsDest, { recursive: true });
copyFile(join(seedsSrc, "index.json"), join(seedsDest, "index.json"));
const seedPattern = /^(mine-north|dungeon|separate)-([1-9]|1[0-2])\.json$/;
let seedCount = 0;
for (const entry of readdirSync(seedsSrc)) {
  if (seedPattern.test(entry)) {
    copyFile(join(seedsSrc, entry), join(seedsDest, entry));
    seedCount++;
  }
}

// 6. Videos & renders
const mediaFiles = [
  "showcase/video/from-2d-to-3d-16x9.mp4",
  "showcase/video/from-2d-to-3d-16x9-still.jpg",
  "exports/video/mine-4-walk.mp4",
  "exports/video/mine-4-walk-still.jpg",
  "showcase/video/one-room-many-kits-16x9.mp4",
  "showcase/video/one-room-many-kits-16x9-still.jpg",
  "exports/pictures/mine-4-both.png",
  "exports/pictures/mine-4-godot.png",
  "exports/pictures/mine-4-unity.png",
  "exports/pictures/mine-4-2d-unity.png",
  "exports/pictures/dungeon-1-godot.png",
  "exports/pictures/dungeon-1-unity.png",
  "exports/pictures/dungeon-3-godot.png",
  "exports/pictures/dungeon-3-unity.png",
  "exports/pictures/dungeon-3-tiny.png",
  "exports/pictures/rooms-1-godot.png",
  "exports/pictures/rooms-1-unity.png",
  "showcase/pictures/dungeon-1-sheet.jpg",
  "showcase/pictures/mine-north-4-sheet.jpg",
];
for (const rel of mediaFiles) {
  const filename = rel.split("/").pop();
  copyFile(join(REPO_OUT, rel), join(DIST, "media", filename));
}

function countFiles(dir) {
  let total = 0;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    total += statSync(p).isDirectory() ? countFiles(p) : 1;
  }
  return total;
}

console.log(`Built site-dist at ${DIST}`);
console.log(`  seeds: ${seedCount} layout JSONs + index.json`);
console.log(`  media: ${mediaFiles.length} files`);
console.log(`  three: ${threeFiles.length} ES modules`);
console.log(`  total files in site-dist: ${countFiles(DIST)}`);
