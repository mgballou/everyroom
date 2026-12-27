[← Everyroom](../README.md)

# Export to game tools

Everyroom turns a map's JSON into a file that game tools open: a **Tiled map** for 2D, or a **glTF scene** (`.glb`) for 3D. The code is in `export/`.

![Mine 4 as a 3D scene in Godot](../out/exports/pictures/mine-4-godot.png)

Mine 4 in Godot, with KayKit's Dungeon Remastered. There is also a [17-second walk](../out/exports/video/mine-4-walk.mp4) through it, from the start to the exit, with a marker on the 2D map beside it.

## Export a map

With a [map](maps.md) in `my.json`:

```sh
everyroom export --map my.json --kit tiny-dungeon --out my.tmj
everyroom export --map my.json --kit kaykit-dungeon --out my.glb
```

`--kit` takes the name of a kit that comes with Everyroom, or the path to [your own](#bring-your-own-art) `kit.json`. `everyroom export --help` lists the names. The end of `--out` picks the format:

| Ending | What it is | Who reads it |
|---|---|---|
| `.tmj` | A Tiled map as JSON | Godot with YATI, and other tools that read Tiled's JSON |
| `.tmx` | The same map as XML | Unity with SuperTiled2Unity |
| `.glb` | A 3D scene with its art inside | three.js, Godot, Unity and most 3D tools |

In a checkout, `./everyroom export` needs only [Node](https://nodejs.org) 20 or newer, and `export/test/maps/` has 12 maps to try it on. A Tiled map needs its sheet of tiles beside it, so the command copies that too. If a kit has no tile for some square, the command puts in a near one and says what is missing.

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

- **three.js:** `const { scene } = await new GLTFLoader().loadAsync("my.glb")`. Each node's `userData` has its details from the JSON. If you use shadows, let the floor receive them and turn off the ones it casts, or a thin floor may darken itself.
- **Godot, 2D:** copy YATI's `addons/YATI` folder into your project, and turn it on under Project > Project Settings > Plugins. For sharp pixels, set the default texture filter to Nearest there. YATI 2.2.7 puts walls' collision boxes on the wrong tiles if the sheet has gaps between its tiles, so use a sheet without gaps. Walls collide, and rooms and doors are `Area2D` nodes that one can walk into.
- **Godot, 3D:** each node's details are in its metadata, under `extras`. Walls have no collision until you add it.
- **Unity, 3D:** in Window > Package Manager, choose "Install package by name". Unity flips x, so with squares of 2 m, square (x, y) is at `-(x + 0.5) * 2, 0, (y + 0.5) * 2`. The names come through, except that the top node takes the file's name. The other details don't. Walls have no collider until you add one.
- **Unity, 2D:** copy SuperTiled2Unity's package folder, `com.seanba.super-tiled2unity`, into your project's `Packages` folder. Walls collide, and rooms and doors are triggers.

### Tested with

`npm test` in `export/` compares the floor and walls of each file with the JSON, on 12 maps. The exporters are unproved: the proofs are about the map. In each tool below, a script read back which squares are floor and which are solid, and every square matched the JSON. [`export/check/`](../export/check/README.md) has the scripts.

| Tool | 3D | 2D |
|---|---|---|
| **Godot 4.8** | All six kits | All three kits, through YATI 2.2.7 |
| **Unity 6000.3.26f1** | KayKit dungeon and Kenney space, before the 3D kits had furniture, through glTFast 6.7.1 | Tiny Dungeon and the caves kit, through SuperTiled2Unity 2.4.0 |
| **three.js r187** | All six kits | - |

The Tiled app itself is still to be tried.

## Bring your own art

A **kit file** says which picture or 3D piece is what. To use your own, write one, and type `--kit path/to/kit.json`; the code stays as it is. Sizes, weights and turns have the same form in both kinds:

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

If a piece stands otherwise, `"move": [x, y, z]`, `"turn"`, `"tip"` (forward or back, in degrees) and `"scale"` put it right. `"leave_out": ["name"]` drops a part of it, such as a door leaf. Corners and doors may be left out. If the tops of two walls that cross flicker, `"step": 0.006` lifts the walls on the east and west by 6 mm.

## Kits and packages

| Kit | `--kit` | By | License | From |
|---|---|---|---|---|
| [Tiny Dungeon](../export/kits/tiny-dungeon/SOURCE.md) | `tiny-dungeon` | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/tiny-dungeon) |
| [Roguelike Caves & Dungeons](../export/kits/kenney-caves/SOURCE.md) | `kenney-caves` | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/roguelike-caves-dungeons-pack) |
| [Modular Space Kit](../export/kits/kenney-space/SOURCE.md) | `kenney-space` | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/modular-space-kit) |
| [Tiny Town](../export/kits/tiny-town/SOURCE.md) | `tiny-town` | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/tiny-town) |
| [Fantasy Town Kit](../export/kits/kenney-town/SOURCE.md) | `kenney-town` | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/fantasy-town-kit) |
| [Nature Kit](../export/kits/kenney-nature/SOURCE.md) | `kenney-nature` | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/nature-kit) |
| [Holiday Kit](../export/kits/kenney-holiday/SOURCE.md) | `kenney-holiday` | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/holiday-kit) |
| [Space Station Kit](../export/kits/kenney-space/SOURCE.md), for the props | `kenney-space` | Kenney | CC0 | [OpenGameArt](https://opengameart.org/content/space-station-kit) |
| [Dungeon Remastered](../export/kits/kaykit-dungeon/SOURCE.md) | `kaykit-dungeon` | Kay Lousberg (KayKit) | CC0 | [GitHub](https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0) |
| [Restaurant Bits](../export/kits/kaykit-restaurant/SOURCE.md) | `kaykit-restaurant` | Kay Lousberg (KayKit) | CC0 | [GitHub](https://github.com/KayKit-Game-Assets/KayKit-Restaurant-Bits-1.0) |

The exporters use no package. The checks use [three.js](https://github.com/mrdoob/three.js) (MIT), [playwright-core](https://github.com/microsoft/playwright) (Apache 2.0) and [gltf-validator](https://github.com/KhronosGroup/glTF-Validator) (Apache 2.0). Add the importers to your own project: YATI (MIT), SuperTiled2Unity (MIT) and glTFast (Apache 2.0).
