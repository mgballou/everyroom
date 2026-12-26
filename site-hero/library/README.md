[← The website](../README.md)

# The map library

Maps that `build_layout` made ahead, for a page that shows any order at once. The page doesn't run the builder. It picks the map that was made for the order, and it should say so.

The builder is proved, but not everything that one picks here is. It proves the number of rooms, `path` and `sides` together. How the two share them, the room sizes, the hallway width and the loops are tested on every map here, not proved: see [What the proof covers](../../README.md#what-the-proof-covers).

The packer, the reader and the checks here are unproved. The checks compare every unpacked map with what the program printed, byte for byte.

## Use it

In a script that sits beside the `library/` folder, as its page does:

```js
import { openLibrary } from "./library/reader.js";
const library = await openLibrary(async (name) => { const got = await fetch(`library/${name}`); if (!got.ok) throw new Error(`${got.status} for ${name}`); return new Uint8Array(await got.arrayBuffer()); });
const text = await library.map({ path: 5, sides: 3, loops: 1, size: "medium", hallway: 2, seed: 4 });
```

`text` is what the program printed for that order: the map's JSON, or `null\n` where it found none. `library.has(ask)` says which without a fetch, `library.order(ask)` gives the order's text, and `library.grid` lists what one can ask for. The values are numbers, not the text of a form field, and one that the library doesn't hold throws. In Node, pass a function that reads the file from this folder.

`build.mjs` doesn't copy this folder yet. A built page needs `reader.js`, `index.json` and `maps/`.

## What it holds

Every mix of these, with seeds 1 to 8:

| Ordered | Values |
|---|---|
| `path` | 3 to 8 |
| `sides` | 0 to 5 |
| `loops` | 0 to 3 |
| Room size | `small` (5 to 7 wide, 5 to 6 high), `medium` (7 to 11, 7 to 9), `large` (11 to 15, 9 to 12) |
| `hallway` | 1 to 3 |

That is 10,368 orders: 8,003 gave a map and 2,365 gave none. The files take 1.12 MB, of which `index.json` takes 2.2 KB, and no file is larger than 19.5 KB. The maps as printed take 38 MB.

The rest of each order is that of [`examples/layouts/dungeon.order`](../../examples/layouts/dungeon.order), with two limits loosened:

- `retries 2000`, not 200. It changes only orders that found no map in 200 tries.
- `longest_hallway 30`, not 12, for orders with 2 or 3 loops, since 12 leaves fewer places for them. So a map here with the settings of `dungeon.order` isn't always the one that `dungeon.order` gives.

Where an order gave no map, the library holds none, and no other order's map stands in for it. Loops are what mostly stop it:

| `loops` | Orders with no map, of 2,592 |
|---|---|
| 0 | 9 |
| 1 | 227 |
| 2 | 745 |
| 3 | 1,384 |

Most of those have few rooms: 1,728 of the 2,365 asked for a loop with 4 rooms or fewer, 2 loops with 5 or fewer, or 3 loops with 7 or fewer. 263 orders gave no map with any of the 8 seeds, so a page should show that, or grey them out.

A map is at most 124 squares wide and 119 high.

## The files

`index.json` lists what one can order:

| Field | What it holds |
|---|---|
| `version` | 1 |
| `path`, `sides`, `loops`, `hallway`, `seeds` | The values on offer for each |
| `sizes` | Each room size's `name`, `room_width` and `room_height` |
| `fixed` | The order lines that every order shares |
| `by_loops` | The lines that only orders with that many `loops` share |
| `made` | Base64, one byte for each order without its seed: bit `i` is set if `seeds[i]` gave a map |

An order's text is the `fixed` lines, then those of `by_loops` for its `loops`, then `path`, `sides`, `room_width`, `room_height`, `hallway`, `loops` and `seed`, each on its own line. In `made`, the orders go by `path`, then `sides`, size, `loops` and `hallway`, the last changing fastest.

`maps/p<path>-s<sides>-<size>.bin` holds the maps of one `path`, `sides` and size: one record for each `loops`, `hallway` and seed, the seed changing fastest. A record is its length in bytes, then its bytes. A length of 0 means no map.

Every number is unsigned, in bytes of 7 bits each, low ones first, with the top bit set on all but the last byte. A rectangle is `x`, `y`, `width`, `height`. A list is its count, then its items. A record holds:

1. `width`, `height`, `start`, `end`.
2. The list of rooms. Each is a rectangle, then `fight + 2 * items`, where `fight` is 1 for the big fight and `items` counts its `item` jobs, then the list of cuts. A cut's `x` and `y` count from the room's.
3. The list of hallways: `from`, `to`, then the list of parts.
4. The list of doors: `room`, `side` (0 north, 1 east, 2 south, 3 west), a rectangle, then 0 for `null` or `leads_to + 1`.

The rest of the JSON follows. `seed` comes from the order, and `join`, `heading` and the ending's name from its `fixed` lines. A room's jobs are `start` if it is room `start`, then the ending's name if it is room `end`, then `fight`, then `item`. The floor isn't stored: it is that of the rooms without their cuts, the hallways and the doors, which the builder's proof gives ([promise 6](../../docs/maps.md)).

## Make it again

The maps come from the programs on a throwaway machine, as [docs/build.md](../../docs/build.md) says. Never run a Rattle compiler anywhere else.

```sh
# On the machine, after the build, from the folder's root:
python3 site-hero/library/tools/make.py bazel-bin/build_layout/build_layout site-hero/library/grid.json printed.jsonl.gz

# Anywhere, with printed.jsonl.gz brought back, from site-hero/library/:
npm ci && npm test && npm run types && npm run build
node tools/pack.ts printed.jsonl.gz
node tools/check.ts printed.jsonl.gz unpacked.jsonl.gz
python3 tools/check.py unpacked.jsonl.gz
```

`check.py` runs the slow check of [`tools/measure_layouts.py`](../../tools/measure_layouts.py), which shares no code with the builder, on every map.
