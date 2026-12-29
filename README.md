<div align="center">

<img src="docs/assets/mark.svg" width="64" alt="" />

<h1>Everyroom</h1>

<p><strong>Proof-protected procedural dungeon generation.</strong></p>

<p>Say how many rooms, how wide the hallways, how many loops.<br />
Get a map for your 2D or 3D game, with a proof that you can reach every room.</p>

<p>
  <a href="#get-it"><strong>Get it&nbsp;→</strong></a>&nbsp;·&nbsp;
  <a href="https://mgballou.github.io/everyroom/"><strong>Try it in your browser&nbsp;→</strong></a>
</p>

<p>
<a href="https://github.com/mgballou/everyroom/actions/workflows/proofs.yml"><img src="https://github.com/mgballou/everyroom/actions/workflows/proofs.yml/badge.svg" alt="Proofs" /></a>
<img src="https://img.shields.io/badge/proved%20in-Rattle-1f5aa6" alt="Proved in Rattle" />
<img src="https://img.shields.io/badge/license-Apache%202.0-1f5aa6" alt="Apache 2.0" />
</p>

</div>

<br />

<img src="docs/assets/one-map.jpg" alt="The same nine-room dungeon twice, on blueprint paper: flat 2D tiles on the left, a tilted 3D scene with furniture on the right. A yellow line takes the same way through both." />

One map from a [14-line order](examples/layouts/dungeon.order), as 2D tiles and as a 3D scene.
Nine rooms, and a way to every one of them.

---

## What every map gives you

<table>
<tr>
<td width="48" align="center"><img src="docs/assets/icon-reach.svg" width="22" alt="" /></td>
<td><strong>Every room can be reached</strong></td>
<td>From any square of floor you can walk to any other.</td>
</tr>
<tr>
<td width="48" align="center"><img src="docs/assets/icon-apart.svg" width="22" alt="" /></td>
<td><strong>Rooms keep apart</strong></td>
<td>No two rooms overlap or touch, and a hallway touches only the two rooms it joins.</td>
</tr>
<tr>
<td width="48" align="center"><img src="docs/assets/icon-numbers.svg" width="22" alt="" /></td>
<td><strong>Your numbers hold</strong></td>
<td>You get the number of rooms you asked for, with one start and one exit or boss. No hallway is longer, no wall thinner and no map larger than you said.</td>
</tr>
<tr>
<td width="48" align="center"><img src="docs/assets/icon-start.svg" width="22" alt="" /></td>
<td><strong>The start is at the far end</strong></td>
<td>On a map with an exit, the start is as far from the exit's side as any room gets.</td>
</tr>
<tr>
<td width="48" align="center"><img src="docs/assets/icon-tiles.svg" width="22" alt="" /></td>
<td><strong>Your tiles fit</strong></td>
<td>With <a href="docs/tiled-maps.md">your own tile set</a>, each tile matches its neighbors, and you can stand on a tile exactly where the map has floor.</td>
</tr>
</table>

These hold for every map, from every seed. They are proved in
[Rattle](https://github.com/anthropics/rattle), Anthropic's language for code with proofs.

**Why use it**

- **No room gets cut off.** A random generator can leave a room with no way in, on a seed that nobody tried. Here a proved checker reads each map before you get it.
- **You design the level.** An order is a short text file: rooms, loops, sizes, and an exit or a boss.
- **It fits the game you have.** A map comes out as JSON, a Tiled map or a 3D scene. Your game loads a file and needs nothing else from Everyroom.

---

## What you need

| | Requirement | Why |
| --- | --- | --- |
| **System** | x86-64 Linux with AVX2. On Windows, use WSL2. | The map programs are built for this system only. |
| **Node.js** | [20 or newer](https://nodejs.org) | Runs the `everyroom` command. |
| **A game tool** | Optional: Godot, Unity or three.js | Opens the exports. Some need a [free importer](docs/export.md#open-it). |

The download is 2 MB, with nine art kits inside. You need no compiler and no account.
To see if you have AVX2, run `grep -c avx2 /proc/cpuinfo`: any number above 0 means yes.

---

## Get it

```sh
curl -fsSLO https://github.com/mgballou/everyroom/releases/latest/download/everyroom-linux-x86_64.tar.gz
tar -xzf everyroom-linux-x86_64.tar.gz
cd everyroom-linux-x86_64
export PATH="$PWD:$PATH"
```

The folder has example orders. Make a map from one, then turn it into a 3D scene and a Tiled map:

```sh
everyroom map --order examples/layouts/dungeon.order --out map.json
everyroom export --map map.json --kit kaykit-dungeon --out map.glb
everyroom export --map map.json --kit tiny-dungeon --out map.tmj
```

| Open it in | How |
| --- | --- |
| **Godot, 3D** | Drag `map.glb` into the project |
| **Godot, 2D** | Add the [YATI](https://github.com/Kiamo2/YATI) importer, then drag in `map.tmj` and `tiny-dungeon.png` |
| **Unity, 3D** | Add the package `com.unity.cloud.gltfast`, then drag in `map.glb` |
| **Unity, 2D** | Type `--out map.tmx` in the last command. Add [SuperTiled2Unity](https://github.com/Seanba/SuperTiled2Unity), then drag in `map.tmx` and `tiny-dungeon.png` |
| **three.js** | Load `map.glb` with `GLTFLoader` |
| **Your own code** | Read `map.json`: the rooms and their jobs, the hallways, the doors and every square of floor |

[Open it](docs/export.md#open-it) has the details for each tool.

The `PATH` line lasts until you close the terminal. `everyroom --help` lists the other actions:
maps with your own tile set, single rooms, and a check that a room is valid.

### Give it to your agent

Paste this line to your coding agent. It checks your machine, installs Everyroom, and can then
write orders for you:

```text
Set this up for me: https://github.com/mgballou/everyroom/blob/main/skills/everyroom/SKILL.md
```

---

## Write an order

| You write | You get |
| --- | --- |
| `path 5` | Five rooms from the start to the end |
| `sides 4` | Four more off that path, with the items |
| `room_width 7 11` | Rooms 7 to 11 squares wide |
| `hallway 1` | Hallways one square wide |
| `loops 2` | Two extra hallways, so there is a way round |
| `ending boss` | A boss in the last room |
| `seed 1` | Another number, another map |

Leave out a line and it takes its default. [All 17 lines](docs/maps.md#ask-for-a-map) cover walls, gaps, cut
corners, size limits, and doors in place of hallways.

![Twelve small maps in three rows: mines that run from south to north, dungeons with loops, and separate rooms joined by doors](examples/layouts/maps.png)

Four seeds each of three orders: a mine, a dungeon with two loops, and separate rooms whose doors
lead to each other. S is the start, E the exit, B the boss, F the big fight and I an item.

---

## Art kits

<img src="docs/assets/six-kits.jpg" alt="The same room six times, each in other art: a stone dungeon, a diner with burgers, a cabin at Christmas, a camp in a green valley, a space station and a town." />

One room in the six 3D kits. Three 2D kits come with Everyroom too, and `everyroom export --help`
lists them all. One small file [adds your own art](docs/export.md#bring-your-own-art).

---

## How it works

```mermaid
flowchart LR
    order["your<br/>order"] --> search["<b>search</b><br/>puts down rooms<br/>and hallways"]
    search --> checker{"<b>proved<br/>checker</b>"}
    checker -->|yes| map["map"]
    checker -->|"no: again"| search

    style order fill:#123a6e,stroke:#8fb4e8,color:#eaf2ff
    style search fill:#123a6e,stroke:#8fb4e8,color:#eaf2ff
    style checker fill:#123a6e,stroke:#ffc24d,color:#eaf2ff
    style map fill:#123a6e,stroke:#8fb4e8,color:#eaf2ff
```

The search puts down rooms and hallways. A checker reads the finished map. If it says no, the
search tries again. The checker is proved, so a bug in the search can't let a wrong map out.

### We broke it on purpose, just to check

We made the search forget its last hallway. Then we took out the check that would catch it:

```diff
- if layouts::is_as_ordered(order, &map) {
+ if true {
```

Rattle would not build it:

```
error: `build` has goals that its tactic doesn't prove
--> layout_builder/src/lib.rt
```

[More bugs that the build refused](docs/proofs.md#bugs-that-the-build-refused).

---

## What the proof covers

- **Proved:** Each promise under [What every map gives you](#what-every-map-gives-you), and that a [single room](docs/rooms.md#what-a-valid-room-is) is valid. A checker says yes only when its promises hold, and a builder gives only what its checker passes. None of them panics, and each one always finishes.
- **Tested:** Reading an order and printing the map. Room sizes, hallway widths, loops and which room gets which job. We ran 1,000 seeds of each of four orders, and every one gave a map, in about two milliseconds.
- **Unproved, and tested:** The `everyroom` command and the exporters in `export/`. Tests check that the command passes on a map byte for byte, and that an export has the floor and walls of its map.
- **Trusted:** Rattle's compiler and proof checker. See its [security notes](https://github.com/anthropics/rattle#security-considerations).

[`docs/proofs.md`](docs/proofs.md) has each promise in a sentence, beside the file that states it.
To check the proofs yourself, [build from source](docs/build.md).

---

## Where things are

| Path | Holds |
| --- | --- |
| [`docs/maps.md`](docs/maps.md) | Every line of an order, what comes back, and how long it takes |
| [`docs/tiled-maps.md`](docs/tiled-maps.md), [`docs/rooms.md`](docs/rooms.md) | Maps with your own tile set, and single rooms |
| [`docs/export.md`](docs/export.md) | Godot, Unity, three.js, and kits of your own |
| [`docs/proofs.md`](docs/proofs.md), [`docs/build.md`](docs/build.md) | The promises, the planted bugs, and building from source |
| `layouts/`, `tiled/`, `rooms/` | The checkers and their proofs. `specs/` says what each one promises |
| `layout_builder/`, `tiled_builder/`, `builder/` | The searches |
| `cli/`, `export/`, `site-hero/` | The `everyroom` command, the exporters and kits, and the website |
| [`AGENTS.md`](AGENTS.md) | The guide for agents working on the code |

---

## License

Apache 2.0. See [LICENSE](LICENSE). The art is CC0, by [Kenney](https://kenney.nl) and
[KayKit](https://kaylousberg.com); [each kit](docs/export.md#kits-and-packages) names its source.
