# The website

One page, with no server behind it. The page is unproved. It uses JavaScript, strict TypeScript and CSS.

```sh
cd site-hero
npm ci
node build.mjs --url https://example.com/everyroom/
node serve.mjs 8788
```

The page lands in `out/hero-dist/`, and any host for plain files can serve it, from any folder. Leave out `--url` to look at it at home. With it, the page names its picture for links that people share.

| Path | What it is |
|---|---|
| `src/` | The page. `page.html` has the words |
| `maps/` | 36 examples for the films, diagrams and mine previews, seeds 1 to 12 of `mine-north`, `mine-east` and `dungeon`, as `everyroom map` gives them |
| `library/` | [8,003 maps made ahead](library/README.md), packed small, and a reader for them |
| `media/` | The films, made by [`export/films/`](../export/films/), their stills, and `preview.jpg` for shared links |
| `fonts/`, `lettering/` | The letters, and [where they are from](fonts/SOURCE.md) |

The art comes from [`export/kits/`](../export/kits/). [three.js](https://github.com/mrdoob/three.js) (MIT) draws the 3D, and the build puts its license beside the page.

## Try the maps

Use **−** and **+** under **Your order** to change the path, side rooms, loops, room size, hallway width or seed. **Another map** advances the seed and wraps from 8 to 1. Each change draws the plan for that order. Of the 10,368 orders in the library, 2,365 gave no map. Try the suggested change or edit the order again.

Pick **Plan**, or **Wall up a hall on the plan** in the box, and tap any hall to wall it up. Tap it again to open it. With a keyboard, Tab to a hall and press Space. Escape clears the walls. They also come down when you step inside or pick a kit, and the page says so.

The page counts again on a copy of the floor. It keeps the hall on the list and blocks its squares. Even if a loop keeps every room in reach, the floor no longer matches the listed halls. Everyroom would reject it. The experiment is unproved and runs entirely in the browser.

Choose **Step inside** for a walk through the map you ordered. It sets off slowly toward the next room by itself, and your first touch or key takes over. Hold and drag up to walk and sideways to turn, or use WASD, the arrow keys and a mouse drag. **Walk me through** visits every room for you. Tap the corner plan and pick a room to walk there. Change kits along the way. **Back to map** or Escape takes you up. With reduced motion the camera skips the flight, and the walk stands still until you move.

Three designs for the way in are on trial. Add `?in=a` to the address for a view through a door, `?in=b` for a figure on the map, or `?in=c` for a thumb stick. Without it the page has the plain button.

**Copy link** opens the same order, seed and kit. Walls you put up stay local. **JSON** saves the original map. **Tiled** packs it with Tiny Dungeon, or with Caves if you select that kit. The .glb lower down is a sample.

Open **See the order & command** to copy the order or run it with the Linux download. Run the command with `everyroom` on your PATH, as in [Get it](../README.md#get-it). It writes `map.json`.

## Checks

Check types and walk six maps with Node 24. The walk starts afresh for each room. A separate search counts which rooms each wall cuts off.

```sh
node_modules/.bin/tsc -p .
node check-walk.ts
```

Two surfaces in one place flicker. `check-overlap.ts` builds 100 maps in every 3D kit and looks for faces that lie in one plane, overlap, differ in color and can be seen. Build first. The kits may run side by side, 0 to 4, and take about two minutes. `--both` counts each face from behind too, which is how a viewer that ignores a kit's sides would draw it.

```sh
for kit in 0 1 2 3 4; do node check-overlap.ts 100 $kit & done; wait
```

The browser checks run in Playwright's Chromium, which must be installed already. Serve the page first. The order check compares 200 random choices with the library, then checks touch and keyboard controls, downloads, copying and a shared link. The visit check moves the mouse while **Step inside** says Entering, and every kit must still load. It also reads what the page says about walls, the proof and the code, and tries the walk's slow start, **Walk me through** and reduced motion. Name a part, such as `restless`, to run it alone. `check-in.ts` tries one of the three ways in by touch, mouse and keyboard, with reduced motion and with no 3D.

```sh
node check-order.ts http://localhost:8788/
node check-visit.ts http://localhost:8788/ 1366x850
node check-visit.ts http://localhost:8788/ 393x852
node check-in.ts http://localhost:8788/ a 390x760
P=$PWD/node_modules/playwright-core/index.mjs
node check-page.mjs --playwright $P --url http://localhost:8788/ --size 393x852
node check-start.mjs --playwright $P --url http://localhost:8788/ --size 393x852
node check.mjs --playwright $P --url http://localhost:8788/ --sizes phone --mines 4,7
```

## Measure it on a phone

Only a build made with `--measure` can do this, and it goes in a folder of its own. The last word tells the server where to save.

```sh
node build.mjs --measure --out ../out/hero-preview
node serve.mjs 8792 ../out/hero-preview 0.0.0.0 ../out/phone
```

Open the page with `?measure`, watch a few kits go by, step inside and walk. Every five seconds it sends its frame times, stalls, draw counts, screen size and graphics chip. Each visit leaves one file, without an address or a browser's name. The public page has none of this: `node check-public.mjs` builds both kinds and compares them, and `node check-public.mjs ../out/hero-dist` reads one folder.

`node card.mjs --playwright $P --url http://localhost:8788/` takes `media/preview.jpg` again from the served page. Run it when the headline changes, then build.
