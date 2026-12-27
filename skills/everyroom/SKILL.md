---
name: everyroom
description: Build proved room layouts and tiled maps with Everyroom, and export them to Tiled (.tmj/.tmx) or 3D glTF (.glb).
---

# Everyroom

Build tile-game maps and rooms by writing a short text order and running `everyroom`, which calls the proved programs, then export the map to 2D Tiled or 3D glTF.

## 1. Which action to run

| Command | Flags | Gives | When to use it |
|---|---|---|---|
| `everyroom map` | `--order FILE`, `[--seed N]`, `[--out FILE]` | Map JSON | Multi-room maps to export, or for a game's own loader |
| `everyroom export` | `--map FILE`, `--kit NAME-OR-PATH`, `--out FILE` | `.glb`, `.tmj` or `.tmx` | Turn map JSON into a 3D scene or a Tiled map |
| `everyroom tiled` | `--order FILE`, `[--tiles FILE]`, `[--seed N]`, `[--out FILE]` | Map JSON + `tile_set` + `tiles` | Multi-room maps with your own edge-labeled 2D tile set where every square's tile is proved to fit its neighbors and match `floor` |
| `everyroom room` | `--order FILE`, `[--seed N]`, `[--out FILE]` | Room text | One WFC room from an edge-labeled tile set |
| `everyroom check` | `--room FILE` | `valid` or `not valid` | Check a room's text against `rooms::is_valid` |
| `everyroom floor` | `--room FILE`, `[--out FILE]` | Reachable `x y` coordinates | List every square walkable from the room's entrances (`rooms::reachable`) |

`-` in place of an order, room or map reads standard input. Without `--out`, the result goes to standard output. `everyroom ACTION --help` has an example of each.

## 2. What the proof covers

**Proved** (checked by Rattle before any binary builds):
- `layouts::is_as_ordered` (called by `everyroom map`, through `build_layout`): reachability across all floor and paired doors, non-overlapping rooms, size limits, room counts and jobs (`start`, `exit` or `boss`), start farthest back on `exit` maps, `floor` matching rooms/hallways/doors, `longest_hallway` step bound, hallway isolation, and `wall` thickness.
- `tiled::is_tiled` (called by `everyroom tiled`, through `build_tiled`): `layouts::is_as_ordered`, tile grid dimensions and valid tile indices, edge-label matching between neighbors, `walkable` tiles matching `floor`, and reachability over walkable tiles.
- `rooms::is_valid` and `rooms::reachable` (called by `everyroom room`, `check` and `floor`, through `build_room`, `check_room` and `list_floor`): valid tile grid, edge-label matching, and entrance-to-entrance walkability.
- Termination and no panics across the builders and checkers.

**Outside the proof:**
- Parsing order text and printing JSON or room text (proofs cover memory safety only).
- Seed variety, success rate, room/cut/loop distribution, and outer-border wall placement (tested by `tools/measure*.py`, not proved).
- **The `everyroom` command and all of `export/` are unproved** (tested, not proved). The command passes on what the proved programs print, byte for byte. `everyroom export` reads `floor`, `rooms`, and `doors` from the map's JSON and picks kit tiles or 3D pieces; it ignores the `tiles` field of `everyroom tiled`.

## 3. Getting it

On x86-64 Linux with AVX2 and Node 20 or newer, download it. The folder holds the command, the programs, the art kits and example orders:

```sh
curl -fsSLO https://github.com/mgballou/everyroom/releases/latest/download/everyroom-linux-x86_64.tar.gz
curl -fsSLO https://github.com/mgballou/everyroom/releases/latest/download/SHA256SUMS
sha256sum --ignore-missing -c SHA256SUMS
tar -xzf everyroom-linux-x86_64.tar.gz
export PATH="$PWD/everyroom-linux-x86_64:$PATH"
```

Or build from source on a throwaway x86-64 Linux (AVX2, 16 GB RAM) or Colab High-RAM CPU machine using the official compiler artifacts (`rattle`, `checked.tar.gz`, `notices.tar.gz` from the `compiler-3237c149` release):

```sh
tools/setup_official.sh /content/kept
bazel build //check_room //list_floor //build_room //build_layout //build_tiled
```

Then `./everyroom` in the top folder runs the programs that you built. Run the Rattle compiler only on that throwaway machine. `docs/build.md` has every step.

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
- `seed N` (default `1`), `retries N` (default `200`; `everyroom tiled` also accepts `tile_retries N`, default `20`).
- For `everyroom tiled`, put `tile TOP RIGHT BOTTOM LEFT floor|wall WEIGHT` lines in a file for `--tiles`, or in the order itself (see `examples/tiles/sides.tiles`).

Run:

```sh
everyroom map --order my.order --out map.json
everyroom tiled --order my.order --tiles my.tiles --out tiled.json
```

Exit codes:
- `0`: a map, room or file came out (or `valid`).
- `1`: none found (or `not valid`), and no file was written — try another `--seed`, raise `retries`, or loosen `loops`, `wall`, `longest_hallway`, or `most_size`/`most_product`.
- `2`: a line that it can't read, or a mistake in the command — the message names the line or says what to type.

## 5. Exporting to engines and custom art kits

Run it on a map from `everyroom map`:

```sh
# 2D Tiled JSON (.tmj): Godot with YATI (copy .tmj + sheet PNG together)
everyroom export --map map.json --kit tiny-dungeon --out out/map.tmj

# 2D Tiled XML (.tmx): Unity with SuperTiled2Unity (copy .tmx + sheet PNG together)
everyroom export --map map.json --kit tiny-dungeon --out out/map.tmx

# 3D glTF (.glb): three.js GLTFLoader, Godot, or Unity with glTFast
everyroom export --map map.json --kit kaykit-dungeon --out out/map.glb
```

Kits that come with it: for 2D `tiny-dungeon`, `kenney-caves` and `tiny-town`; for 3D `kaykit-dungeon`, `kaykit-restaurant`, `kenney-space`, `kenney-town`, `kenney-nature` and `kenney-holiday`.

To bring your own art, write a `kit.json` and pass its path to `--kit`:
- **2D tile kit (`"kind": "tiles"`)**: set `image`, `tile_size` (and optional `margin`, `spacing`), plus `floor` (`plain`, directional edge/corner shades like `n`, `nw`, `corner nw`), `rock` (`plain`, `n`..`corner nw`), optional `face` (`plain`, `e`, `w`, `ew` — pair with `wall 2 3`), `doors` (`north`/`south`/`east`/`west` with `single`, `first`, `middle`, `last`), and `things` (`start`, `item`, `fight`, `boss`, `exit`). Entries can be tile indices, `{ "tile": N, "turn": 90, "mirror": true, "weight": W }`, or weighted arrays.
- **3D piece kit (`"kind": "pieces"`)**: set `square` (meters per cell), `floor` (1x1 mesh centered at `0, 0, 0` with top at `y = 0`), `wall` (list of `{ "file": "...", "squares": N }` along `+x` with front at `z = 0` facing `+z`; must include a `squares: 1` entry), optional `corner_in` / `corner_out`, optional `door` (`squares`, optional `stretch: true`), and `things`. Pieces support `move: [x, y, z]`, `turn`, `tip`, `scale`, `weight`, and `leave_out`.
