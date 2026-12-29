---
name: everyroom
description: Make dungeon maps, rooms and tiled maps with Everyroom, whose checkers are proved, and export them to Tiled (.tmj, .tmx) or 3D glTF (.glb). Use when someone asks for a dungeon, a level layout or a tile map for a game, or asks to set up Everyroom.
---

# Everyroom

Write a short text order, run `everyroom`, and export the map for the person's game. The map comes from a proved builder, so use its output as it is: an edit by hand is outside the proof.

## 1. Set it up

1. Check the machine. It needs x86-64 Linux (WSL2 on Windows) with AVX2, and Node 20 or newer:

   ```sh
   uname -sm; grep -c avx2 /proc/cpuinfo; node --version
   ```

   Go on when this prints `Linux x86_64`, a number above 0, and `v20` or higher. Otherwise tell the person which one is missing.

2. Download it into a folder that will stay. It holds the command, the programs, nine art kits and example orders:

   ```sh
   curl -fsSLO https://github.com/mgballou/everyroom/releases/latest/download/everyroom-linux-x86_64.tar.gz
   curl -fsSLO https://github.com/mgballou/everyroom/releases/latest/download/SHA256SUMS
   sha256sum --ignore-missing -c SHA256SUMS
   tar -xzf everyroom-linux-x86_64.tar.gz
   export PATH="$PWD/everyroom-linux-x86_64:$PATH"
   ```

   `sha256sum` must print `everyroom-linux-x86_64.tar.gz: OK`. The `PATH` line lasts for one shell, so give the person the line for their own shell's settings.

3. Run `everyroom --help`. Setup is done when it lists the actions.

To build it from source instead, follow [docs/build.md](https://github.com/mgballou/everyroom/blob/main/docs/build.md). Run the Rattle compiler only on a throwaway machine, as that page says.

## 2. Pick an action

| Command | Flags | Gives | When to use it |
|---|---|---|---|
| `everyroom map` | `--order FILE`, `[--seed N]`, `[--out FILE]` | Map JSON | Maps to export, or for a game's own loader |
| `everyroom export` | `--map FILE`, `--kit NAME-OR-PATH`, `--out FILE` | `.glb`, `.tmj` or `.tmx` | Turn map JSON into a 3D scene or a Tiled map |
| `everyroom tiled` | `--order FILE`, `[--tiles FILE]`, `[--seed N]`, `[--out FILE]` | Map JSON with `tile_set` and `tiles` | Maps with the person's own edge-labeled tile set, where every tile is proved to fit its neighbors and match `floor` |
| `everyroom room` | `--order FILE`, `[--seed N]`, `[--out FILE]` | Room text | One room from an edge-labeled tile set |
| `everyroom check` | `--room FILE` | `valid` or `not valid` | Check a room's text |
| `everyroom floor` | `--room FILE`, `[--out FILE]` | `x y` on each line | List every square one can walk to from the room's entrances |

`-` in place of an order, room or map reads standard input. Without `--out`, the result goes to standard output. `everyroom ACTION --help` has an example of each.

## 3. Write an order

`examples/layouts/dungeon.order`, nine rooms with two loops and a boss:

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

A line left out takes its default:

- `path 5`, `sides 3`: rooms on the main path, start and end included, and rooms off it. For one room, write `path 1`, `sides 0` and `join single`.
- `room_width 6 11`, `room_height 5 8`, `hallway 2`, `gap 3 7`: in squares.
- `longest_hallway 12`: the longest walk along a hallway, bends included. The default is twice the longest `gap` if that is more than 12.
- `wall 0 0`: the thinnest wall, across and down. **Write `wall 2 3` for a 2D kit that shows bricks above the floor**, such as `tiny-dungeon` or `kenney-caves`.
- `loops 0`, `corners 0`: extra links, and how many rooms of 100 have corners cut out.
- `join hallways` (or `doors`, `single`), `heading east` (or `north`, `south`, `west`), `ending exit` (or `boss`).
- `most_size 1024 1024`, `most_product 1048576`: limits on the map's size.
- `seed 1`, `retries 200`. `everyroom tiled` also takes `tile_retries 20`.
- For `everyroom tiled`, `tile TOP RIGHT BOTTOM LEFT floor|wall WEIGHT` lines go in a file for `--tiles`, or in the order itself. See `examples/tiles/sides.tiles`.

[docs/maps.md](https://github.com/mgballou/everyroom/blob/main/docs/maps.md) explains each line and each field of the JSON.

## 4. Run it

```sh
everyroom map --order my.order --out map.json
everyroom tiled --order my.order --tiles my.tiles --out tiled.json
```

| Exit code | What it means | What to do |
|---|---|---|
| `0` | A map, room or file came out, or the room is `valid` | Go on |
| `1` | None found, so no file was written, or the room is `not valid` | Try another `--seed`, raise `retries`, or loosen `loops`, `wall`, `longest_hallway` or the size limits |
| `2` | A line that it can't read, or a mistake in the command | The message names the line or says what to type |

## 5. Export it

Export a map from `everyroom map`:

```sh
everyroom export --map map.json --kit kaykit-dungeon --out map.glb   # three.js, Godot, or Unity with glTFast
everyroom export --map map.json --kit tiny-dungeon --out map.tmj     # Godot with YATI
everyroom export --map map.json --kit tiny-dungeon --out map.tmx     # Unity with SuperTiled2Unity
```

- **2D kits**, for `.tmj` and `.tmx`: `tiny-dungeon`, `kenney-caves`, `tiny-town`. The command writes the kit's sheet of tiles beside the map, so move the two together.
- **3D kits**, for `.glb`: `kaykit-dungeon`, `kaykit-restaurant`, `kenney-space`, `kenney-town`, `kenney-nature`, `kenney-holiday`.
- `everyroom export` picks its own art for each square, so it ignores the `tiles` field of `everyroom tiled`.

[docs/export.md](https://github.com/mgballou/everyroom/blob/main/docs/export.md) says how to open the file in each engine, and how to write a `kit.json` for the person's own art. Pass its path to `--kit`.

## 6. What to say about the proof

Tell the person exactly this much:

- **Proved, for each map:** every room can be reached. Rooms and hallways keep apart. The number of rooms, the start, the exit or boss, the longest hallway, the thinnest wall and the size limit are as ordered. On a map with an exit, no room is farther back than the start. For `everyroom tiled`, the tiles also fit each other and match the floor.
- **Proved, for each room:** the tiles fit, and one can walk between all its entrances.
- **Unproved, and tested:** how rooms are shared between `path` and `sides`, room sizes, hallway widths, loops, and which rooms get the fight and the items. So are reading the order, printing the result, the `everyroom` command and everything it exports.
- **Unproved, and with no test:** the gaps between rooms, and how many rooms have cut corners.

[docs/proofs.md](https://github.com/mgballou/everyroom/blob/main/docs/proofs.md) has each promise beside the file that states it.
