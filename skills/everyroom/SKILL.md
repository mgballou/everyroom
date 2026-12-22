---
name: everyroom
description: Build proved room layouts and tiled maps with Everyroom, and export them to Tiled (.tmj/.tmx) or 3D glTF (.glb).
---

# Everyroom

Build tile-game maps and rooms by writing a short text order and running a proved Everyroom binary, then optionally export the layout JSON to 2D Tiled or 3D glTF.

## 1. Which program to run

| Program | Input | Output | When to use it |
|---|---|---|---|
| `build_layout` | Map order text (`stdin`) | Map JSON or `null` (`stdout`) | Multi-room maps to feed into `export/cli.js` or a game's own loader |
| `build_tiled` | Map order + `tile` lines (`stdin`) | Map JSON + `tile_set` + `tiles` or `null` (`stdout`) | Multi-room maps with your own edge-labeled 2D tile set where every square's tile is proved to fit its neighbors and match `floor` |
| `build_room` | Room order text (`stdin`) | Room text (`stdout`) | One WFC room from an edge-labeled tile set |
| `check_room` | Room text (`stdin`) | `valid` or `not valid` | Verify a room's text against `rooms::is_valid` |
| `list_floor` | Room text (`stdin`) | Reachable `x y` coordinates | List every square walkable from the room's entrances (`rooms::reachable`) |

## 2. Proved trust surface vs. unproved code

**Proved** (checked by Rattle before any binary builds):
- `layouts::is_as_ordered` (called by `build_layout`): reachability across all floor and paired doors, non-overlapping rooms, size limits, room counts and jobs (`start`, `exit` or `boss`), start farthest back on `exit` maps, `floor` matching rooms/hallways/doors, `longest_hallway` step bound, hallway isolation, and `wall` thickness.
- `tiled::is_tiled` (called by `build_tiled`): `layouts::is_as_ordered`, tile grid dimensions and valid tile indices, edge-label matching between neighbors, `walkable` tiles matching `floor`, and reachability over walkable tiles.
- `rooms::is_valid` and `rooms::reachable` (called by `build_room`, `check_room`, `list_floor`): valid tile grid, edge-label matching, and entrance-to-entrance walkability.
- Termination and no panics across the builders and checkers.

**Unproved:**
- Parsing order text and printing JSON or room text (proofs cover memory safety only).
- Seed variety, success rate, room/cut/loop distribution, and outer-border wall placement (tested by `tools/measure*.py`, not proved).
- **All of `export/` is unproved JavaScript** (tested, not proved). `export/cli.js` reads `floor`, `rooms`, and `doors` from `build_layout`'s JSON and picks kit tiles or 3D pieces in JS; it ignores `build_tiled`'s `tiles` field.

## 3. Getting the binaries

Work from the top folder of a checkout, since the orders, the tile sets and `export/` are in it:

```sh
git clone --depth 1 https://github.com/mgballou/everyroom.git && cd everyroom
```

On x86-64 Linux with AVX2, download the programs:

```sh
curl -fsSLO https://github.com/mgballou/everyroom/releases/latest/download/everyroom-linux-x86_64.tar.gz
curl -fsSLO https://github.com/mgballou/everyroom/releases/latest/download/SHA256SUMS
sha256sum --ignore-missing -c SHA256SUMS
tar -xzf everyroom-linux-x86_64.tar.gz
export PATH="$PWD/everyroom-linux-x86_64:$PATH"
```

A program downloaded by itself needs `chmod +x`.

Or build from source on a throwaway x86-64 Linux (AVX2, 16 GB RAM) or Colab High-RAM CPU machine using the official compiler artifacts (`rattle`, `checked.tar.gz`, `notices.tar.gz` from the `compiler-3237c149` release):

```sh
tools/setup_official.sh /content/kept
bazel build //check_room //list_floor //build_room //build_layout //build_tiled
```

Built programs are at `bazel-bin/NAME/NAME`. Run the Rattle compiler only on that throwaway machine. The README's "Build it yourself" has every step.

## 4. Writing an order & exit codes

Example map order (`examples/layouts/dungeon.order`):

```text
path 5
sides 4
room_width 7 11
room_height 7 9
hallway 1
gap 3 5
wall 2 3
loops 2
corners 15
heading north
join hallways
ending boss
most_product 10240 15 14
seed 1
```

Key directives and defaults:
- `path 5` / `sides 3`: main-path rooms and side rooms (`path 1`, `sides 0`, `join single` for a single room).
- `room_width 6 11` / `room_height 5 8`, `hallway 2`, `gap 3 7`.
- `longest_hallway 12`: max hallway walk length, bends included (default `12`, or `2 * max(gap)` if larger).
- `wall 2 3`: min horizontal/vertical wall thickness (default `0 0`). **Use `wall 2 3` when exporting to 2D tile kits with `face` bricks** (such as `tiny-dungeon` or `kenney-caves`).
- `join hallways|doors|single` (default `hallways`), `heading north|east|south|west` (default `east`), `ending exit|boss` (default `exit`).
- `most_size W H` (default `1024 1024`), `most_product MAX [DX DY]` (default `1048576`).
- `seed N` (default `1`), `retries N` (default `200`; `build_tiled` also accepts `tile_retries N`, default `20`).
- For `build_tiled`, append `tile TOP RIGHT BOTTOM LEFT floor|wall WEIGHT` lines (see `examples/tiles/sides.tiles`).

Run:

```sh
build_layout < my.order > map.json
cat my.order examples/tiles/sides.tiles | build_tiled > tiled.json
```

Exit codes for `build_layout`, `build_tiled`, `build_room`, `check_room`, and `list_floor`:
- `0`: valid map/room printed (or `valid`).
- `1`: `null` / none found (or `not valid`) — try another `seed`, raise `retries`, or loosen `loops`, `wall`, `longest_hallway`, or `most_size`/`most_product`.
- `2`: order or input text syntax error — fix the `.order` lines.

## 5. Exporting to engines & custom art kits (unproved)

Requires Node.js (tested on Node 24; zero npm dependencies in `export/src/`). Run on `build_layout` output:

```sh
# 2D Tiled JSON (.tmj): Godot with YATI. Nobody has opened one in the Tiled app yet (copy .tmj + sheet PNG together)
node export/cli.js map.json export/kits/tiny-dungeon/kit.json out/map.tmj

# 2D Tiled XML (.tmx): Unity with SuperTiled2Unity (copy .tmx + sheet PNG together)
node export/cli.js map.json export/kits/tiny-dungeon/kit.json out/map.tmx

# 3D glTF (.glb): three.js GLTFLoader, Godot, or Unity with glTFast
node export/cli.js map.json export/kits/kaykit-dungeon/kit.json out/map.glb
```

Kits in `export/kits/`: for 2D `tiny-dungeon`, `kenney-caves` and `tiny-town`; for 3D `kaykit-dungeon`, `kaykit-restaurant`, `kenney-space`, `kenney-town`, `kenney-nature` and `kenney-holiday`.

To bring your own art, write a `kit.json`:
- **2D tile kit (`"kind": "tiles"`)**: set `image`, `tile_size` (and optional `margin`, `spacing`), plus `floor` (`plain`, directional edge/corner shades like `n`, `nw`, `corner nw`), `rock` (`plain`, `n`..`corner nw`), optional `face` (`plain`, `e`, `w`, `ew` — pair with `wall 2 3`), `doors` (`north`/`south`/`east`/`west` with `single`, `first`, `middle`, `last`), and `things` (`start`, `item`, `fight`, `boss`, `exit`). Entries can be tile indices, `{ "tile": N, "turn": 90, "mirror": true, "weight": W }`, or weighted arrays.
- **3D piece kit (`"kind": "pieces"`)**: set `square` (meters per cell), `floor` (1x1 mesh centered at `0, 0, 0` with top at `y = 0`), `wall` (list of `{ "file": "...", "squares": N }` along `+x` with front at `z = 0` facing `+z`; must include a `squares: 1` entry), optional `corner_in` / `corner_out`, optional `door` (`squares`, optional `stretch: true`), and `things`. Pieces support `move: [x, y, z]`, `turn`, `tip`, `scale`, `weight`, and `leave_out`.
