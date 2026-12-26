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
| `maps/` | 36 maps to show: seeds 1 to 12 of `mine-north`, `mine-east` and `dungeon`, as `build_layout` printed them |
| `library/` | [8,003 maps made ahead](library/README.md), packed small, and a reader for them |
| `media/` | The films, made by [`export/films/`](../export/films/), their stills, and `preview.jpg` for shared links |
| `fonts/`, `lettering/` | The letters, and [where they are from](fonts/SOURCE.md) |

The art comes from [`export/kits/`](../export/kits/). [three.js](https://github.com/mrdoob/three.js) (MIT) draws the 3D, and the build puts its license beside the page.

## Try the maps

Pick **Plan** and tap any hall to wall it up. Tap it again to open it. With a keyboard, Tab to a hall and press Space. Escape clears the walls. The dungeon below the order has loops, so try the hall just left of the start.

The page counts again on a copy of the floor. It keeps the hall on the list and blocks its squares. Even if a loop keeps every room in reach, the floor no longer matches the listed halls. Everyroom would reject it. The experiment is unproved and runs entirely in the browser.

Choose **Step inside** for a walk through the original mine. Drag up to walk and sideways to turn, or use WASD, the arrow keys and a mouse drag. Tap the corner plan and pick a room to walk there. Change kits along the way. **Back to map** or Escape takes you up. With reduced motion the camera skips the flight.

## Checks

Check types and walk six maps with Node 24. The walk starts afresh for each room. A separate search counts which rooms each wall cuts off.

```sh
node_modules/.bin/tsc -p .
node check-walk.ts
```

The browser checks run in Playwright's Chromium, which must be installed already. Serve the page first.

```sh
P=$PWD/node_modules/playwright-core/index.mjs
node check-page.mjs --playwright $P --url http://localhost:8788/ --size 393x852
node check-start.mjs --playwright $P --url http://localhost:8788/ --size 393x852
node check.mjs --playwright $P --url http://localhost:8788/ --sizes phone --mines 4,7
```
