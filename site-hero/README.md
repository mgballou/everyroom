# The website

One page, with no server behind it. All of it is JavaScript and CSS, unproved.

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

## Checks

They run in Playwright's Chromium, which must be installed already. Serve the page first.

```sh
P=$PWD/node_modules/playwright-core/index.mjs
node check-page.mjs --playwright $P --url http://localhost:8788/ --size 393x852
node check-start.mjs --playwright $P --url http://localhost:8788/ --size 393x852
node check.mjs --playwright $P --url http://localhost:8788/ --sizes phone --mines 4,7
```
