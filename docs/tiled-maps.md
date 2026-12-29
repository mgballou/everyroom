[← Everyroom](../README.md)

# Tiled maps

## What a tiled map as ordered is

`everyroom tiled` takes an order and a tile set, and gives a map with a tile on each square. These hold for every tiled map that it gives, and [`tiled/specs/Meaning.antt`](../tiled/specs/Meaning.antt) states each one:

1. **The map keeps all of its promises.** It is a [map as ordered](maps.md#what-a-map-as-ordered-is).
2. **Each square of the map has one tile.** The tiles are as wide and as high as the map, and each names a tile of the set that was ordered.
3. **Each tile fits the tiles beside it.** Its right label equals the left label of the tile on its right, and its bottom label the top label of the tile below. It is the rule for rooms.
4. **One can stand on a square's tile exactly where the map has floor.** So each square of a room, hallway or door has a tile that one can walk on, and every other square has one that one can't.
5. **One can walk on the tiles from each tile that one can stand on to each other one.** One steps left, right, up or down onto a tile that one can stand on, or goes in at a door and out at the door that it leads to. So one can walk on the tiles from the start to every room, and back.

Nothing is asked of the labels on the map's outer edge, as for a room. Which tile goes on a wall square is up to the tile set: the proof only says that it is one that one can't stand on, and that it fits.

The checker asks the map checker about the map. It asks the room checker about the tiles, as if the whole map were one room: whether each cell names a tile, and whether the tiles fit. Then it compares each square's tile with the map's floor. The room checker's own test of a room, that one can walk between its entrances, is left out, since rooms joined by doors are not joined on foot. Promise 5 is proved from 1 and 4 instead: each way on the map is a way on the tiles.

## Outside the proof

- **How often it gives a tiled map.** `tools/measure_tiled.py` measures it, [below](#how-it-works).
- **Which wall tile goes where.** Any tile that one can't stand on and that fits will do.
- **Reading the order and printing the JSON.** As for maps. `tools/measure_tiled.py` checks what was printed, and that the map's fields are those that `build_layout`, the program behind `everyroom map`, prints for the same order, byte for byte.
- **The same points for [maps](maps.md#outside-the-proof) and [rooms](rooms.md#outside-the-proof).**

## Ask for a tiled map

Write an [order for a map](maps.md#ask-for-a-map), and a tile set with the same `tile` lines as for a [room](rooms.md#ask-for-a-room). One more line may say how often to start over with the tiles:

| Line | What it says | Without it |
|---|---|---|
| `tile 0 1 0 1 wall 6` | A tile: the labels of its top, right, bottom and left edges, `floor` or `wall`, and its weight | no tiles |
| `tile_retries 20` | How often to start over with the tiles at most. The map is built once | 20 |

Two tile sets are in [`examples/tiles/`](../examples/tiles/). `sides.tiles` has 32 tiles: each says whether it is floor, and which of the four squares beside it are floor, so that a wall tile knows where to show a face. `plain.tiles` has the tiles of [`examples/plain.order`](../examples/plain.order).

```sh
everyroom tiled --order examples/layouts/dungeon.order --tiles examples/tiles/sides.tiles --out my.json
```

Leave out `--tiles` if the order holds the `tile` lines itself. `--seed` and `--out` work as for [maps](maps.md#ask-for-a-map). It exits with 0 for a tiled map, 1 for none, and 2 for an order that it can't read. It says how many tries at the map and at the tiles were lost.

## What it prints

The JSON of `everyroom map` for the same order, with the same fields in the same order, and two more:

| Field | What it holds |
|---|---|
| `tile_set` | Each tile's `top`, `right`, `bottom` and `left` labels, whether it is `walkable`, and its `weight` |
| `tiles` | A list of tile numbers for each row, each a place in `tile_set` from 0 |

## How it works

1. Build the map, as the map builder does. If there is none, give none.
2. Pin each square: on floor, only tiles that one can stand on may go; elsewhere, only those that one can't.
3. Fill in the rest by wave function collapse, as for a room, on the whole map at once.
4. Ask `is_tiled`. If it says no, or step 3 got stuck, start over from 2 with the same map.

Step 4 is why the promises hold, so steps 2 and 3 need no proof. It gives none for a map of more than 65,536 squares, or more than 4,194,304 squares times tiles.

Here are 1,000 seeds of each example order with each tile set, and at most 20 retries for the tiles. A time is for a whole run of the program behind it, `build_tiled`, map included:

| Order | Tiles | Gave a tiled map | Tiles on the first try | Most retries | Mean time | Slowest |
|---|---|---|---|---|---|---|
| `mine-north` | `sides` | **100%** | 100% | 0 | 11.6 ms | 29.5 ms |
| `mine-east` | `sides` | **100%** | 100% | 0 | 11.1 ms | 20.4 ms |
| `dungeon` | `sides` | **100%** | 100% | 0 | 12.7 ms | 18.7 ms |
| `separate` | `sides` | **100%** | 100% | 0 | 19.1 ms | 32.6 ms |
| `mine-north` | `plain` | 95.1% | 41.4% | 20 | 19.6 ms | 91.3 ms |
| `mine-east` | `plain` | 96.5% | 39.5% | 20 | 19.4 ms | 87.3 ms |
| `dungeon` | `plain` | 19.5% | 1.6% | 20 | 66.3 ms | 117.5 ms |
| `separate` | `plain` | 0.1% | 0% | 13 | 141.9 ms | 287.1 ms |

`is_tiled` turned none away: every failed try got stuck. All the tiled maps of one order and set were different, and all passed a slow check in Python that shares no code with the builder. The tile set matters most. `sides` never got stuck, since each of its tiles says which of its neighbors are floor. `plain`, the room builder's set, has no solid wall tile: each of its wall tiles carries a wall line across two edges. It often got stuck on `dungeon`, and nearly always on `separate`.
