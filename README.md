# Everyroom

[![proofs](https://github.com/mgballou/everyroom/actions/workflows/proofs.yml/badge.svg)](https://github.com/mgballou/everyroom/actions/workflows/proofs.yml)

Everyroom builds dungeon maps and rooms for 2D and 3D games, with a proof that every one it gives keeps its promises.

An agent that needs a level writes a short order and gets a map from here. A proved checker reads every map before it comes out. What lies outside the proof is [listed too](#for-agents).

Each promise is [a plain sentence](#what-it-promises) that you can read and judge. [Rattle](https://github.com/anthropics/rattle), the proof language it is written in, checks the proofs each time the code is built.

**Get it:** [download the programs](#get-it) for x86-64 Linux, or [build it yourself](#build-it-yourself) and check the proofs.

**Why prove it?** A builder that makes a new level from each seed goes wrong only now and then, so tests can miss it. A room that nobody can reach turns up on some seed after the game ships, and the player can't finish the level. Tests cover the seeds that were run. A proof covers every seed.

![12 maps](examples/layouts/maps.png)

Seeds 1 to 4 of three orders: a mine that one walks through from south to north, a dungeon with two loops, and separate rooms. S is the start, E the exit, B the boss, F the big fight and I an item. Brown is a door, and a dotted line joins two doors that lead to each other.

![Mine 4 in 3D, opened in Godot](out/exports/pictures/mine-4-godot.png)

Mine 4, the map at the top right above, as a 3D scene in Godot. The art is KayKit's Dungeon Remastered. The same map also comes [in 2D](#take-a-map-into-a-game-tool), and there is [a film of a walk through it](out/exports/video/mine-4-walk.mp4). Turning a map into a scene is tested, not proved.

# Get it

You need x86-64 Linux with AVX2, and [Node](https://nodejs.org) to turn a map into a 2D or 3D file.

```sh
git clone --depth 1 https://github.com/mgballou/everyroom.git && cd everyroom
curl -fsSLO https://github.com/mgballou/everyroom/releases/latest/download/everyroom-linux-x86_64.tar.gz
curl -fsSLO https://github.com/mgballou/everyroom/releases/latest/download/SHA256SUMS
sha256sum --ignore-missing -c SHA256SUMS
tar -xzf everyroom-linux-x86_64.tar.gz
```

Then ask for a map, and turn it into a 3D scene and a 2D Tiled map:

```sh
everyroom-linux-x86_64/build_layout < examples/layouts/dungeon.order > map.json
node export/cli.js map.json export/kits/kaykit-dungeon/kit.json out/map.glb
node export/cli.js map.json export/kits/tiny-dungeon/kit.json out/map.tmj
```

Change the order to change the map: [each line](#ask-for-a-map) says one thing. Further down, the commands start with `bazel-bin/build_layout/`, where a build of your own puts the program. With the download, write `everyroom-linux-x86_64/` there. A program that you download by itself needs `chmod +x` first.

# The builders

There are three builders:

- **The tiled map builder** takes an order and a tile set, and gives a map with a tile on each square. Every tile fits the tiles beside it, and one can stand on a tile exactly where the map has floor.
- **The map builder** takes an order, and gives a map of rooms joined by hallways or doors.
- **The room builder** takes a tile set, and fills one room with tiles that fit.

Each one gives what was ordered or says that it found none. The tiled map builder is the other two joined: it asks the map builder for the map, and the room builder's solver for the tiles.

Rattle's [README](https://github.com/anthropics/rattle#security-considerations) has its security notes.

## What it promises

Each promise is one plain sentence. A promise that anyone can read is the point: you don't need to know Rattle to see what is claimed. Rattle's README lists contracts that people can read among its [open questions](https://github.com/anthropics/rattle#open-questions).

**Tiled maps**

- **The builder** gives a tiled map or none. A tiled map is as ordered, which is [spelled out below](#what-a-tiled-map-as-ordered-is), and its tiles are those of the set that was ordered. (`tiled_builder::build`)
- **The checker** says yes only when the tiled map is as ordered. (`tiled::is_tiled`)

**Maps**

- **The builder** gives a map or none. A map is as ordered, which is [spelled out below](#what-a-map-as-ordered-is). (`layout_builder::build`)
- **The checker** says yes only when the map is as ordered. (`layouts::is_as_ordered`)

**Rooms**

- **The builder** gives a room or none. A room is [valid](#what-a-valid-room-is), and has exactly the width, height, tile set and entrances that were ordered. (`builder::build`)
- **The checker** says yes exactly when the room is valid. (`rooms::is_valid`)
- **The list of places** holds all that one can walk to from the entrances of a valid room, no others, and each once. (`rooms::reachable`)

None of them ever panics, and each always ends.

The same promises in AnTT, the language of Rattle's contracts: [tiled maps](tiled/specs/Meaning.antt), [maps](layouts/specs/Meaning.antt), [rooms](rooms/specs/Meaning.antt), and [what the room builder adds](builder/specs/Lib.antt). The sections below spell out each promise, and what nothing proves.

## The idea: prove the checker, not the search

Each builder has two parts. A search does the clever work, and nothing proves that what it finds is right. A checker is proved, and the builder starts over until the checker says yes. So a bug in the search can lose a map or a room, but it can't let a wrong one out. Rattle still proves that the search never panics and always ends.

The proofs only need to say what a right answer is and how to check one. They say nothing about how the search finds it, and that keeps the project small. Other Rattle users can use the same idea for anything that is hard to make and easy to check.

## Bugs that the build refused

To test the proofs, `tools/plant_bugs.py` plants one bug at a time and builds again. Here are three. The error text is what the build printed. Since then, each of these functions has moved down by one line.

**A hallway may be one step too long.** The map checker lost one `=`, and the search changed to match:

```diff
-    if here >= longest || at.x == usize::MAX || at.y == usize::MAX {
+    if here > longest || at.x == usize::MAX || at.y == usize::MAX {
```

```
error: `is_led` has goals that its tactic doesn't prove --> layouts/src/lib.rt:692:1
```

**Walls at corners go unchecked.** The wall check steps from one floor square toward another, and should stop only when it gets there. Now it also stops, and says yes, whenever the two are in different columns and different rows, as at a corner. The search no longer keeps walls thick:

```diff
-    if at.x == to.x && at.y == to.y {
+    if (at.x == to.x) == (at.y == to.y) {
```

```
error: `has_way_toward` has goals that its tactic doesn't prove --> layouts/src/lib.rt:1033:1
```

**The room builder skips the checker.** This breaks the idea above:

```diff
-                if rooms::is_valid(&room) {
+                if true {
```

```
error: `build` has goals that its tactic doesn't prove --> builder/src/lib.rt:53:1
open goal: returns-then, line 73
```

Built without proofs, the same code went wrong each time: a hallway longer than ordered, a wall thinner than ordered, and a room with no entrance.

The build names the function whose proof no longer goes through. It doesn't say what the bug is. And a bug that no promise covers gets through: the build passed a room builder that ignored the seed, since nothing promises that two seeds give two rooms.

# For agents

Instead of asking a coding agent to write a level generator blind, have it write a short text order and run Everyroom. You decide what "right" means in the order; the proved checker settles whether the map keeps its promises.

**The exact trust boundary:**

- `build_layout`, `build_tiled`, and `build_room` ask a proved checker (`layouts::is_as_ordered`, `tiled::is_tiled`, `rooms::is_valid`) before printing an answer. Reading the text order and printing JSON or room text are **unproved** (proofs cover memory safety there).
- To get a 2D Tiled map (`.tmj`/`.tmx`) or 3D glTF scene (`.glb`) with an art kit, run `build_layout` and pass the JSON to `export/cli.js`:

  ```sh
  build_layout < examples/layouts/dungeon.order > map.json
  node export/cli.js map.json export/kits/tiny-dungeon/kit.json out/map.tmj
  node export/cli.js map.json export/kits/kaykit-dungeon/kit.json out/map.glb
  ```

- **`export/` is unproved JavaScript** (tested, not proved). It reads `floor`, `rooms`, and `doors` from the JSON and picks kit tiles or 3D pieces in JavaScript; it ignores `build_tiled`'s `tiles` field.
- Use `build_tiled` when you bring your own edge-labeled 2D tile set (such as [`examples/tiles/sides.tiles`](examples/tiles/sides.tiles)) and want the tile choice on every square proved to fit its neighbors and match `floor`.

Read [`skills/everyroom/SKILL.md`](skills/everyroom/SKILL.md), which teaches an agent how to order, check, and export maps.

# The tiled map builder

## What a tiled map as ordered is

[`tiled/specs/Meaning.antt`](tiled/specs/Meaning.antt) defines it, and is the file to read. These hold for every tiled map that the builder gives:

1. **The map keeps all of its promises.** It is a map as ordered, as the next part says.
2. **Each square of the map has one tile.** The tiles are as wide and as high as the map, and each names a tile of the set that was ordered.
3. **Each tile fits the tiles beside it.** Its right label equals the left label of the tile on its right, and its bottom label the top label of the tile below. It is the rule for rooms.
4. **One can stand on a square's tile exactly where the map has floor.** So each square of a room, hallway or door has a tile that one can walk on, and every other square has one that one can't.
5. **One can walk on the tiles from each tile that one can stand on to each other one.** One steps left, right, up or down onto a tile that one can stand on, or goes in at a door and out at the door that it leads to. So one can walk on the tiles from the start to every room, and back.

Nothing is asked of the labels on the map's outer edge, as for a room. Which tile goes on a wall square is up to the tile set: the proof only says that it is one that one can't stand on, and that it fits.

The checker asks the map checker about the map. It asks the room checker about the tiles, as if the whole map were one room: whether each cell names a tile, and whether the tiles fit. Then it compares each square's tile with the map's floor. The room checker's own test of a room, that one can walk between its entrances, is left out, since rooms joined by doors are not joined on foot. Promise 5 is proved from 1 and 4 instead: each way on the map is a way on the tiles.

## What nothing proves about tiled maps

- **How often it gives a tiled map.** A builder that always says none would keep its promise. `tools/measure_tiled.py` measures it, below.
- **Which wall tile goes where.** Any tile that one can't stand on and that fits will do.
- **Reading the order and printing the JSON.** As for maps. `tools/measure_tiled.py` checks what was printed, and that the map's fields are those that `build_layout` prints for the same order, byte for byte.
- **What nothing proves about maps and rooms,** below, holds here too.

## Ask for a tiled map

Write an order for a map, and add the tile set with the same `tile` lines as for a room. One more line may say how often to start over with the tiles:

| Line | What it says | Without it |
|---|---|---|
| `tile 0 1 0 1 wall 6` | A tile: the labels of its top, right, bottom and left edges, `floor` or `wall`, and its weight | no tiles |
| `tile_retries 20` | How often to start over with the tiles at most. The map is built once | 20 |

Two tile sets are in [`examples/tiles/`](examples/tiles/). `sides.tiles` has 32 tiles: each says whether it is floor, and which of the four squares beside it are floor, so that a wall tile knows where to show a face. `plain.tiles` is the room builder's placeholder set.

```
cat examples/layouts/dungeon.order examples/tiles/sides.tiles | bazel-bin/build_tiled/build_tiled > my.json
```

It exits with 0 for a tiled map, 1 for none, and 2 for an order that it can't read. Beside the map, it says how many tries at the map and at the tiles were lost.

## What it prints

The JSON of `build_layout` for the same order, with the same fields in the same order, and two more:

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

Here are 1,000 seeds of each example order with each tile set, and at most 20 retries for the tiles. A time is for a whole run of `build_tiled`, map included:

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

`is_tiled` turned none away: every failed try got stuck. All the tiled maps of one order and set were different, and all passed a slow check in Python that shares no code with the builder. The tile set matters most. `sides` never got stuck, since each of its tiles says which of its neighbors are floor. `plain`, the room builder's set, has no solid wall tile: each of its wall tiles carries a wall line across two edges. It often got stuck on `dungeon`, and nearly always on `separate`. We haven't measured why: about 70% of the squares of each order are wall, so that alone doesn't explain it.

# The map builder

## What a map as ordered is

[`layouts/specs/Meaning.antt`](layouts/specs/Meaning.antt) defines it, and is the file to read. These hold for every map that the builder gives:

1. **One can get to every room.** There is a way from each floor square to each other one, so from the start to every room and back. One walks left, right, up or down, or goes through a door and comes out of the door that it leads to. That door leads back. Rooms are joined only as ordered: by hallways, by doors, or not at all.
2. **No two rooms overlap.** They don't touch either: there is a wall between them.
3. **The map is within the size limit.** It is no wider, no higher, and no larger than ordered.
4. **The rooms are those ordered.** There are as many as ordered, with one start, and one exit or one boss. The start and the end are two rooms, unless there is only one.
5. **The start is farthest back.** On a map with an exit, no room lies farther from the exit's side than the start does. Another room may lie just as far back.
6. **The list of floor is right.** It says yes for the squares of rooms, hallways and doors, and for no others.
7. **No hallway is longer than ordered.** From any square of a hallway, one can walk into either of its two rooms in at most `longest_hallway` steps, without leaving the hallway on the way. The last step is the one into the room.
8. **A hallway touches only the two rooms it joins.** It reaches both. No square of it is in a room, or beside a square of any other room. Two hallways never touch each other either.

9. **No wall is thinner than ordered.** With `wall 2 3`, take any two floor squares that are at most 2 columns and at most 3 rows apart. One can walk from one to the other with no detour: in as many steps as there are columns and rows between them.

Where doors join the rooms there are no hallways, so 7 and 8 say nothing there, and `longest_hallway` changes nothing. `wall` then counts within each room and its own doors, such as between two doors in the same side. The squares between two rooms mean nothing.

**Why does 9 make walls thick?** If wall lies between two floor squares of one row, the way round it is a detour. So they are more than 2 columns apart, with at least 2 squares of wall between them. In a column, it's at least 3. Where two floor areas come close at a corner, 2 columns or 3 rows of wall between them are enough. The corner of one room is no thin wall, since one can walk round the inside of it with no detour.

`wall 2 3` leaves room to draw a wall with bricks on the square above each floor edge, and rock behind that. No wall square then has floor or bricks on two opposite sides, or on one side and at a far corner. The slow check tests that on every map with such an order; the proof is about 9.

**How long is a hallway?** Count the squares that one walks from one room to the other, bends included. A straight hallway across a gap of 7 squares has length 7, whether it is 1 or 3 wide. One that also shifts 5 squares to the side has length 12. The steps in 7 come to the same number, since the square that is farthest from one room lies beside the other. That last part is tested on every map, not proved.

## What nothing proves about maps

- **The rest of the order:** how the rooms are shared out between the main path and its sides, the sizes of rooms, the gaps, the width of hallways, the number of loops, the cut corners, which side the doors are on, and which rooms have the big fight and the items. `tools/measure_layouts.py` tests all of these but the gaps and the share of cut corners.
- **That a door is in its own room's wall.** One can get everywhere all the same. The same tool tests it.
- **The one-square wall around the map's outer edge,** and that doors leading out of the map sit on that outer edge. `tools/measure_layouts.py` tests both on every map.
- **How often it gives a map.** A builder that always says none would keep its promise. The same tool measures it.
- **Reading the order and printing the map.** Proofs cover only memory safety there. The same tool checks what was printed against the order's text.
- **That the same order gives the same map, and time and memory.** As for rooms, below.

## Ask for a map

Write an order, like [`examples/layouts/dungeon.order`](examples/layouts/dungeon.order). Leave out what you don't mind. If a line comes twice, the later one counts.

| Line | What it says | Without it |
|---|---|---|
| `path 5` | Rooms on the main path, from the start to the end, with both of those | 5 |
| `sides 3` | Rooms off the main path. They get the items | 3 |
| `room_width 6 11` | The least and the most that a room is wide, in squares of floor | 6 11 |
| `room_height 5 8` | The same for its height | 5 8 |
| `hallway 2` | How wide hallways and doors are | 2 |
| `gap 3 7` | The least and the most squares between a room and the one before it | 3 7 |
| `longest_hallway 12` | The most squares that one walks along a hallway from room to room, bends included | 12, or twice the longest `gap` if that is more |
| `wall 2 3` | The thinnest wall allowed between two floor squares: 2 squares across, and 3 down | 0 0, so any wall will do |
| `loops 2` | How many links to add to those that join all rooms | 0 |
| `corners 60` | How many rooms of 100 have corners cut out | 0 |
| `heading north` | Where the main path goes: `north`, `east`, `south` or `west` | east |
| `join doors` | `hallways` for one connected map, `doors` for separate rooms, `single` for one room | hallways |
| `ending boss` | `exit` or `boss` | exit |
| `most_size 100 80` | The most that the map may be wide and high | 1024 1024 |
| `most_product 10240 15 14` | `(width + 15) * (height + 14)` is at most 10,240. Without the last two numbers, it limits width times height | 1048576 |
| `seed 1` | Another seed gives another map | 1 |
| `retries 200` | How often to start over at most | 200 |
| `# ...` | A comment | |

A short `longest_hallway` or a thick `wall` leaves fewer places for loops, so the builder starts over more often, or finds no map.

A map with loops may have a way to the end that is shorter than its main path. For a single room, write `path 1`, `sides 0` and `join single`. The builder gives none for more than 256 rooms, or a map of more than 1,048,576 squares.

```
bazel-bin/build_layout/build_layout < examples/layouts/dungeon.order > my.json
```

It exits with 0 for a map, 1 for none and 2 for an order that it can't read. Beside the map, it says how many tries got stuck.

## What it prints

JSON, or `null` for none. Squares count from 0 at the top left. A rectangle has `x`, `y`, `width` and `height`.

| Field | What it holds |
|---|---|
| `seed`, `join`, `heading` | As ordered |
| `width`, `height` | The size of the map, with one square of wall around it |
| `start`, `end` | The `id` of the first room, and of the room with the exit or the boss |
| `floor` | A text for each row: `.` where one can stand, `#` elsewhere. Doors are floor |
| `rooms` | Each room's `id`, rectangle, `jobs`, and `cuts`: the rectangles cut out of its corners. A job is `start`, `exit`, `boss`, `fight` or `item` |
| `hallways` | The rooms that each one goes `from` and `to`, and its `parts`: one to three rectangles |
| `doors` | Each door's `id`, `room`, `side` of the room, rectangle, and `leads_to`: the `id` of the door where one comes out. It is `null` for the ways into and out of the map |

With `join doors`, the rooms still share one grid, so that one can draw them. Their places on it mean nothing else.

## How it works

1. Put down the main path, each room a short way from the last. Then hang the side rooms on it.
2. On a map with an exit, take the room that is farthest back as the start. If that makes the main path longer or shorter than ordered, start over.
3. Add the loops, with hallways or doors that touch no other room. Wherever a hallway would be too long, try another place.
4. Give out the jobs. The big fight goes to the largest room between the start and the end.
5. Ask `is_as_ordered`. If it says no, or a step got stuck, start over. At first, steps 1 to 3 pay no heed to thin walls. After the first no, they leave walls as thick as ordered. So `wall` changes only the maps that would break it.

Step 5 is why the promises hold, so steps 1 to 4 need no proof that their rooms fit. `is_as_ordered` doesn't search for ways either. A plain search numbers each square by its distance from one square, and the proved code checks that each square has a neighbor with a lower number. Follow the numbers down and you always get there. It checks the length of each hallway in the same way, with numbers that count the steps to each of its rooms. For walls, it looks at each two floor squares that are close, and checks that some step from the one leads nearer to the other.

Here are 1,000 seeds of each example:

| Order | Gave a map | On the first try | Most retries | Mean time | Slowest |
|---|---|---|---|---|---|
| `mine-north` | 100% | 51.3% | 9 | 1.6 ms | 2.6 ms |
| `mine-east` | 100% | 46.9% | 10 | 1.6 ms | 3.3 ms |
| `dungeon` | 100% | 20.9% | 25 | 2.0 ms | 3.5 ms |
| `separate` | 100% | 43.1% | 13 | 1.3 ms | 2.8 ms |

Most failed tries got stuck. `is_as_ordered` turned away 169, 153, 398 and 0, each for a wall that was too thin. All the maps of one order were different, and all passed a slow check in Python that shares no code with the builder. Harder orders fail more often: 60 rooms on the path and 100 off it, joined by doors, gave none in 201 tries. With the size held to 45 x 40 squares, `dungeon` gave none for 146 of 200 seeds, and `mine-east` for 1. The dungeon with four loops and not two gave none for any of 100 seeds, since hallways of 12 leave too few places for them. With `longest_hallway 100` and no `wall`, 31 of 100 gave one.

# Take a map into a game tool

![Mine 4 in 2D and in 3D](examples/exports/mine-4-both.png)

Everyroom can turn a map's JSON into a file that game tools open: a **Tiled map** for 2D, or a **glTF file** (`.glb`) for 3D. Both pictures come from the same JSON.

[![Walk through Mine 4 at eye level, with the 2D map beside it](out/exports/video/mine-4-walk-still.jpg)](out/exports/video/mine-4-walk.mp4)

A 17-second walk from the start of Mine 4 to its exit ([MP4](out/exports/video/mine-4-walk.mp4)), at eye level in 3D with a moving marker on the 2D map beside it.

The code is in `export/`.

**The exporters are unproved.** The proofs are about the map, not about these files. Tests compare the floor and walls of each file with the JSON, on 12 maps.

The art is only a kit file away. Here is another map with a space station's walls; it needed no new code:

![Dungeon 1 as a space station](examples/exports/dungeon-1-space.png)

## Export a map

You need [Node](https://nodejs.org), and nothing else. We used version 24. Run this in the top folder, where `my.json` is:

```
node export/cli.js my.json export/kits/tiny-dungeon/kit.json out/my.tmj
node export/cli.js my.json export/kits/kaykit-dungeon/kit.json out/my.glb
```

The end of the last name picks the format:

| Ending | What it is | Who reads it |
|---|---|---|
| `.tmj` | A Tiled map as JSON | Godot with YATI, and other tools that read Tiled's JSON |
| `.tmx` | The same map as XML | Unity with SuperTiled2Unity |
| `.glb` | A 3D scene with its art inside | three.js, Godot, Unity and most 3D tools |

`export/test/maps/` has 12 maps to try this on. A Tiled map needs its sheet of tiles beside it, so the command copies that too. If a kit has no tile for some square, the command puts in a near one and says what is missing.

A web page can do the same with `export/src/index.js`, which needs no other package:

```js
import { exportMap, zip } from "./src/index.js";
const read = async (path) => new Uint8Array(await (await fetch(`kits/tiny-dungeon/${path}`)).arrayBuffer());
const { files } = await exportMap({ map, kit, read, format: "tmj", name: "my" });
const download = files.length > 1 ? zip(files) : files[0].bytes;
```

## What is in the file

**A Tiled map** has these layers, from the bottom up:

| Layer | What it holds |
|---|---|
| `floor` | A tile on each square where one can stand, doors too |
| `walls` | A tile on each solid square. Each of these tiles has a collision box, and the property `solid` |
| `doorways`, `things` | Pictures on top: arches, a chest, a sword |
| `rooms` | A rectangle for each room, with its number and `jobs` |
| `jobs` | A point for each `start`, `exit`, `boss`, `fight` and `item` |
| `doors` | A rectangle for each door, with its `room`, its `side`, and either `leads_to` (the number of another door) or `leads_outside` |

With a kit that shows bricks above the floor, the Tiled map has one more row at the top, or the topmost wall would have no edge. The map's property `rows_above` says so: add it to each `y` from the JSON.

**A `.glb`** has one node, `map`, with `floor`, `walls`, `corners`, `doorways`, `rooms`, `jobs` and `doors` in it. The names say what is what: `room_7`, `start_in_room_7`, `door_3_leads_to_5`, `door_0_leads_outside`. One unit is one meter, up is y, and north is toward -z. The map's top left corner is at 0, 0, 0. Each piece is stored once, however often it stands on the map.

The JSON says only which room has the chest or the fight, so the exporter picks the spot: the floor square nearest to the middle of the room. It also works out where walls and corners go.

## Open it

| Tool | 3D | 2D |
|---|---|---|
| **three.js** | `GLTFLoader` | - |
| **Godot** 4.8 | Drag the `.glb` into the project | Add the [YATI](https://github.com/Kiamo2/YATI) importer, then drag in the `.tmj` and its sheet |
| **Unity** 6.3 | Add the package `com.unity.cloud.gltfast`, then drag in the `.glb` | Add [SuperTiled2Unity](https://github.com/Seanba/SuperTiled2Unity), then drag in the `.tmx` and its sheet |

- **three.js:** `const { scene } = await new GLTFLoader().loadAsync("my.glb")`. Each node's `userData` has its details from the JSON. If you use shadows, let the floor receive them but not cast them, or a thin floor may darken itself.
- **Godot, 2D:** copy YATI's `addons/YATI` folder into your project, and turn it on under Project > Project Settings > Plugins. For sharp pixels, set the default texture filter to Nearest there. YATI 2.2.7 puts walls' collision boxes on the wrong tiles if the sheet has gaps between its tiles, so use a sheet without gaps. Walls collide, and rooms and doors are `Area2D` nodes that one can walk into.
- **Godot, 3D:** each node's details are in its metadata, under `extras`. Walls have no collision until you add it.
- **Unity, 3D:** in Window > Package Manager, choose "Install package by name". Unity flips x, so with squares of 2 m, square (x, y) is at `-(x + 0.5) * 2, 0, (y + 0.5) * 2`. The names come through, except that the top node takes the file's name. The other details don't. Walls have no collider until you add one.
- **Unity, 2D:** copy SuperTiled2Unity's package folder, `com.seanba.super-tiled2unity`, into your project's `Packages` folder. Walls collide, and rooms and doors are triggers.

**What we have opened.** In each tool, a script read back which squares are floor and which are solid, and every square matched the JSON. [`export/check/`](export/check/README.md) has the scripts.

- **Godot 4.8:** all nine kits, as they are today. The six 3D kits on one map each, and the KayKit dungeon kit on two more. The three 2D kits on four maps, through YATI 2.2.7.
- **Unity 6000.3.26f1:** three maps in 3D with the KayKit dungeon and Kenney space kits, through glTFast 6.7.1. That was before the 3D kits had furniture, and we have not opened one there since. Three maps in 2D with Tiny Dungeon and the caves kit, through SuperTiled2Unity 2.4.0.
- **three.js r187:** twelve maps, and then one map in each of the six 3D kits as they are today.
- **The Tiled app:** nobody has opened a map in it.

## Bring your own art

A **kit file** says which picture or 3D piece is what. To use your own, write one; the code stays as it is. Sizes, weights and turns have the same form in both kinds:

- **A list** means "pick one of these at random". `"weight": 3` makes one come three times as often as a weight of 1.
- **`"turn": 90`** turns it clockwise, seen from above.

Each kit also gives its `name`, `by`, `license` and `source`. The first three go into the exported file.

### A kit of tiles

```json
{
  "kind": "tiles", "name": "My tiles", "by": "Me", "license": "CC0", "source": "my site",
  "image": "my-tiles.png", "tile_size": 16,
  "floor": { "plain": [{ "tile": 0, "weight": 9 }, 1] },
  "rock": { "plain": 2, "n": 3, "e": { "tile": 3, "turn": 90 }, "ne": 4, "corner ne": 5 },
  "face": { "plain": 6 },
  "doors": { "north": { "single": 7, "first": 8, "middle": 9, "last": 10 } },
  "things": { "item": 11 }
}
```

Tiles count from 0, left to right and then down. If your sheet has gaps, add `"margin"` (around the sheet) and `"spacing"` (between tiles), in pixels.

| Part | What it is |
|---|---|
| `floor` | `plain` is enough. `n`, `w`, `nw`, `corner nw` and so on are floor with a wall on those sides, for shade along the walls |
| `rock` | The solid squares. `plain` has rock all around. `n`, `es` and so on have floor on those sides, in the order n, e, s, w. `corner ne` has floor only at that corner |
| `face` | Bricks on the wall just above the floor, as if one saw it from the front. Leave it out for a flat look. `e`, `w` and `ew` are for its ends |
| `doors` | For each side of a room: `single` for a door 1 square wide, and `first`, `middle` and `last` for wider ones. `single` alone will do for both |
| `things` | What stands at each job |

A tile can be `"mirror": true` too. No tile can be both wall and something to walk on, since the tile itself tells the engine what is solid.

### A kit of 3D pieces

```json
{
  "kind": "pieces", "name": "My pieces", "by": "Me", "license": "CC0", "source": "my site",
  "square": 2,
  "floor": { "file": "floor.glb", "turn": "any" },
  "wall": [{ "file": "wall-long.glb", "squares": 2 }, { "file": "wall.glb" }],
  "corner_in": { "file": "post.glb" }, "corner_out": { "file": "post.glb" },
  "door": { "file": "arch.glb", "squares": 2, "stretch": true },
  "things": { "item": { "file": "chest.glb", "scale": 0.8 } }
}
```

`square` is the size of one square, in meters. Pieces are `.glb` or `.gltf` files, beside the kit file.

| Part | How it should stand in its own file |
|---|---|
| `floor` | One square, with its middle at 0, 0, 0 and its top at height 0 |
| `wall` | Along x, with its middle at 0, its front on the line z = 0 facing +z, and its body behind that. `squares` says how many it covers. One of 1 square is a must |
| `corner_in` | Fills the gap behind the corner of a room, where x and z are below 0 |
| `corner_out` | Covers the corner of rock that juts out into the floor, also where x and z are below 0 |
| `door` | Like a wall, but one can walk through it. `squares` says how wide it is, and `stretch` makes it fit other widths. For a gate with thick posts, give the width of its opening, such as 1.2 |
| `things` | On the floor, with its middle at 0, 0, 0 |

If a piece stands otherwise, `"move": [x, y, z]`, `"turn"`, `"tip"` (forward or back, in degrees) and `"scale"` put it right. `"leave_out": ["name"]` drops a part of it, such as a door leaf. Corners and doors may be left out.

## Kits and packages

| Kit | By | License | From |
|---|---|---|---|
| [Tiny Dungeon](export/kits/tiny-dungeon/SOURCE.md) | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/tiny-dungeon) |
| [Roguelike Caves & Dungeons](export/kits/kenney-caves/SOURCE.md) | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/roguelike-caves-dungeons-pack) |
| [Modular Space Kit](export/kits/kenney-space/SOURCE.md) | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/modular-space-kit) |
| [Tiny Town](export/kits/tiny-town/SOURCE.md) | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/tiny-town) |
| [Fantasy Town Kit](export/kits/kenney-town/SOURCE.md) | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/fantasy-town-kit) |
| [Nature Kit](export/kits/kenney-nature/SOURCE.md) | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/nature-kit) |
| [Holiday Kit](export/kits/kenney-holiday/SOURCE.md) | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/holiday-kit) |
| [Space Station Kit](export/kits/kenney-space/SOURCE.md), for the props | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/space-station-kit) |
| [Dungeon Remastered](export/kits/kaykit-dungeon/SOURCE.md) | Kay Lousberg (KayKit) | CC0 | [GitHub](https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0) |
| [Restaurant Bits](export/kits/kaykit-restaurant/SOURCE.md) | Kay Lousberg (KayKit) | CC0 | [GitHub](https://github.com/KayKit-Game-Assets/KayKit-Restaurant-Bits-1.0) |

The exporters use no package. The checks use [three.js](https://github.com/mrdoob/three.js) (MIT), [playwright-core](https://github.com/microsoft/playwright) (Apache 2.0) and [gltf-validator](https://github.com/KhronosGroup/glTF-Validator) (Apache 2.0). The importers belong in your project, not here: YATI (MIT), SuperTiled2Unity (MIT) and glTFast (Apache 2.0).

# The room builder

## What a valid room is

[`rooms/specs/Meaning.antt`](rooms/specs/Meaning.antt) defines it, and is the file to read. [`builder/specs/Lib.antt`](builder/specs/Lib.antt) adds what "as ordered" means. A room is valid if:

- **It is well formed.** There are `width * height` cells, and each names a tile of the set.
- **It fits.** Each tile's right label equals the left label of the tile on its right, and its bottom label equals the top label of the tile below.
- **It is connected.** It has at least one entrance. Every entrance is on a tile one can stand on, and one can walk from every entrance to every other, in steps left, right, up or down.

An entrance is any tile where the player arrives or leaves: a door, a teleport pad, stairs or a ladder. One is enough. Floor that no entrance leads to is allowed, and `reachable` leaves it out. Nothing is asked of the labels on the room's outer border.

**Out of scope:** a pair of teleports that joins two halves of one room. Only walking counts, so such a room isn't valid here.

## What nothing proves about rooms

- **How often the builder gives a room.** A builder that always says none would keep its promise. So `tools/measure.py` measures it, below.
- **The same order gives the same room.** That is tested, not proved. So is that different seeds give different rooms.
- **Reading and printing text.** The programs turn text into rooms and back. Their proofs cover only memory safety there.
- **Time and memory.** "Always ends" doesn't say how soon, and a program may still stop because it ran out of memory or stack.
- **Rattle itself.** The proof is as good as Rattle's proof checker and its reading of the source, which are new. See [its threat model](https://github.com/anthropics/rattle/blob/main/rattle/docs/THREAT_MODEL.md).

## Ask for a room

Write an order as text, like [`examples/plain.order`](examples/plain.order):

```
size 16 16
tile 0 0 0 0 floor 16
tile 0 1 0 1 wall 6
...
entrance 0 8
seed 1
```

| Line | What it says |
|---|---|
| `size` | Width and height |
| `tile` | The labels of the top, right, bottom and left edges, then `floor` or `wall`, then the weight. A tile of weight 6 is chosen three times as often as one of weight 2, where both fit. With no number, the weight is 1 |
| `entrance` | A column and a row, from 0 at the top left |
| `seed` | Another seed gives another room |
| `retries` | How often to start over at most. The default is 20 |
| `pins` | `paths`, `entrances` or `nothing`; see below. The default is `paths` |
| `row` | The tiles of one row of a room. Tiles count from 0 in the order listed |
| `#` | A comment, if a space follows |

```
bazel-bin/build_room/build_room < examples/plain.order > my.room
bazel-bin/check_room/check_room < my.room
bazel-bin/list_floor/list_floor < my.room
```

`build_room` prints a room in the same form, `check_room` prints `valid` or `not valid`, and `list_floor` prints the column and row of each place one can walk to. Each exits with 0 for a valid room, 1 for none or one that isn't valid, and 2 for text that it can't read.

## How it works with tiles

It uses wave function collapse, [Maxim Gumin's idea](https://github.com/mxgmn/WaveFunctionCollapse) (MIT). The code here is our own.

1. Every place may hold every tile.
2. Take a place with the fewest tiles left, and choose one of them by weight.
3. Take away the tiles that no longer fit the neighbors, then their neighbors, and so on.
4. If some place has none left, start over. Otherwise go to 2 until each place has one tile.
5. Ask `is_valid`. If it says no, start over.

Step 5 is why the promise holds, and steps 1 to 4 need no proof that their tiles fit.

Wave function collapse only looks at neighbors, so nothing in it connects the entrances. **The fix is to lay paths first:** from each entrance to the next, the builder walks a winding line, and lets only floor tiles stand there. Then it fills in the rest. `pins nothing` turns this off.

It gives none for a room of more than 65,536 places, or more than 4,194,304 places times tiles.

Here are 1,000 seeds at each size, with the placeholder tiles, three entrances and at most 20 retries:

| Size | Pins | Gave a room | On the first try | Mean time |
|---|---|---|---|---|
| 8 x 8 | nothing | 55.3% | 3.2% | 2.9 ms |
| 8 x 8 | entrances | 99.6% | 21.4% | 1.4 ms |
| 8 x 8 | **paths** | **100%** | 99.6% | 0.8 ms |
| 16 x 16 | nothing | 26.7% | 1.4% | 16.3 ms |
| 16 x 16 | entrances | 86.1% | 8.3% | 9.7 ms |
| 16 x 16 | **paths** | **100%** | 96.8% | 1.5 ms |
| 32 x 32 | nothing | 8.6% | 0.6% | 82.6 ms |
| 32 x 32 | entrances | 37.2% | 2.6% | 70.0 ms |
| 32 x 32 | **paths** | **100%** | 91.2% | 5.2 ms |

Without pinned paths, every failed try gave a room that isn't valid. With them, every failed try got stuck, and no room took more than two retries. All the rooms at one size were different.

![12 rooms](examples/plain.png)

Seeds 1 to 12 at 16 x 16. Walls are dark, floor is pale, entrances are orange, and sealed-off floor is blue. The tile set is a placeholder.

# Build it yourself

If you just want maps, [download the programs](#get-it). Build them to check the proofs, or to change the code.

To build from source, use a fresh Colab High-RAM CPU machine or any throwaway x86-64 Linux machine with AVX2 and 16 GB of memory. Put no key, token, Drive mount or sign-in there.

You need a Rattle compiler, and there are two:

- **The official one, the default.** We built it with Rattle's own `bootstrap.sh`, from Anthropic's source at commit `3237c149`, and its last two self-builds matched byte for byte. We split that run over two machines, and changed one line of the script that gathers the license texts; the release says how. Download `rattle`, `checked.tar.gz` and `notices.tar.gz` from the `compiler-3237c149` release, and `tools/setup_official.sh` checks each file against a fixed SHA-256.
- **[rattleup](https://github.com/mikamika06/rattleup), the quick one.** A stranger built it, and `tools/setup_colab.sh` downloads it in seconds. Use it if you don't want to download or keep the official compiler artifacts, but run it only on a machine that you will throw away.

Both give the same maps: Mine 4 and Dungeon 1 match byte for byte.

These steps are for Colab. On a Linux machine of your own, skip the packing and use any folder in place of `/content`. Rattle's source goes beside this folder. Bazel goes into `/usr/local/bin`, which needs root. To put it elsewhere, set `BIN` to a folder on your `PATH`, as in `BIN=~/.local/bin tools/setup_official.sh ...`.

1. Pack this folder, and upload it to `/content/rooms.tgz`:

   ```sh
   git archive --prefix=rooms-src/ -o rooms.tgz HEAD
   ```

2. Put `rattle`, `checked.tar.gz` and `notices.tar.gz` from the `compiler-3237c149` release into `/content/kept/`.

3. Run this on the machine. The setup checks each file against a fixed SHA-256, and puts Rattle's source beside this folder.

   ```sh
   cd /content && tar -xzf rooms.tgz && cd rooms-src
   tools/setup_official.sh /content/kept
   bazel build //check_room //list_floor //build_room //build_layout //build_tiled
   ```

   For rattleup, skip step 2 and run `tools/setup_colab.sh` in place of `tools/setup_official.sh`.

   The setup and the first build take about three minutes. If the build exits with 0, the proofs passed. If it fails, ignore any program in `bazel-bin`, since it's from an earlier build.

4. Check the answers, measure the builders, and watch the planted bugs get refused, which takes about 70 minutes on 8 threads:

   ```sh
   python3 tools/compare.py 20000
   python3 tools/measure.py
   python3 tools/plant_bugs.py
   python3 tools/draw.py examples/plain.order examples/plain.png
   python3 tools/measure_layouts.py
   python3 tools/measure_tiled.py
   python3 tools/draw_layouts.py out/layouts examples/layouts/maps.png examples/layouts/{mine-north,dungeon,separate}.order
   ```

5. Delete the machine.

## Quick edit loop

While you edit, `bazel run //layouts:layouts.dev` (or `rooms`, `builder`, `layout_builder`, `tiled`, `tiled_builder`) checks again in seconds and prints each goal that has no proof. It gives no verdict, so finish with `bazel build`.

The build takes the proofs of Rattle's own library as the compiler's maker recorded them: `checked.tar.gz` for the official one. To check those too, add `--define checked=off`, which takes 7 to 13 minutes on 8 cores.

# What is where

| Path | What it is |
|---|---|
| `layouts/` | `is_as_ordered`, what a map as ordered is, and the proofs |
| `layout_builder/` | `build` for maps, and what it promises |
| `layout_text/` | Reads an order for a map, and writes the map as JSON |
| `build_layout/` | The command-line program for maps |
| `tiled/` | `is_tiled`, what a tiled map as ordered is, and the proofs |
| `tiled_builder/` | `build` for tiled maps, and what it promises |
| `tiled_text/` | Reads an order for a tiled map, and writes it as JSON |
| `build_tiled/` | The command-line program for tiled maps |
| `examples/tiles/` | Two tile sets |
| `rooms/` | `is_valid` and `reachable`, what a valid room is, and the proofs |
| `builder/` | `build` for rooms, and what it promises. Its solver also tiles whole maps |
| `room_text/` | Reads and writes rooms and their orders |
| `check_room/`, `list_floor/`, `build_room/` | The command-line programs for rooms |
| `export/` | The exporters, the kits, and their tests and checks: JavaScript, unproved |
| `site-hero/` | The website, and [how to build it](site-hero/README.md): JavaScript, unproved |
| `out/` | Pictures, films, maps and mockups that this README and [the review notes](examples/layouts/marks.md) show |
| `skills/everyroom/` | Agent skill for ordering, checking, and exporting maps |
| `tools/` | The machine setup, the slow checks, the measurements, the drawing, and the planted bugs |
| `*/proofs/` | The proofs, which Rattle checks so that nobody has to |
| `rooms/specs/Search.antt`, `layouts/specs/Checks.antt` | What private functions promise each other; skip them |

# License

Apache License 2.0. See [LICENSE](LICENSE).
