<div align="center">

<img src="docs/assets/mark.svg" width="64" alt="" />

<h1>Everyroom</h1>

<p><strong>A dungeon generator that can't hand you a broken map.</strong></p>

<p>Say how many rooms, how wide the hallways, how many loops.<br />
Get a map for your 2D or 3D game, with a proof that you can reach every room.</p>

<p>
  <a href="#get-it"><strong>Get it&nbsp;→</strong></a>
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

## One map, any art

<img src="docs/assets/six-kits.jpg" alt="The same room six times, each in other art: a stone dungeon, a diner with burgers, a cabin at Christmas, a camp in a green valley, a space station and a town." />

The same room in six kits. Nine come with Everyroom, for 2D and 3D, and one small file
[adds your own art](docs/export.md#bring-your-own-art). A map leaves as a `.glb` for Godot, Unity
and three.js, or as a Tiled map for Godot and Unity.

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
<td>You get the rooms you asked for, with one start and one exit or boss. No hallway is longer, no wall thinner and no map larger than you said.</td>
</tr>
<tr>
<td width="48" align="center"><img src="docs/assets/icon-start.svg" width="22" alt="" /></td>
<td><strong>The start is at the far end</strong></td>
<td>On a map with an exit, no room lies farther from the exit's side than the start.</td>
</tr>
<tr>
<td width="48" align="center"><img src="docs/assets/icon-tiles.svg" width="22" alt="" /></td>
<td><strong>Your tiles fit</strong></td>
<td>Bring your own tile set, and each tile matches its neighbors. You can stand on a tile exactly where the map has floor.</td>
</tr>
</table>

These hold for every map, from every seed. They are proved in
[Rattle](https://github.com/anthropics/rattle), Anthropic's language for code with proofs, and
checked each time the code is built. A change that breaks one doesn't compile.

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

Leave out what you don't mind. [All 17 lines](docs/maps.md#ask-for-a-map) cover walls, gaps, cut
corners, size limits, and doors in place of hallways.

![Twelve small maps in three rows: mines that run from south to north, dungeons with loops, and separate rooms joined by doors](examples/layouts/maps.png)

Four seeds each of three orders: a mine to walk through, a dungeon with two loops, and separate
rooms whose doors lead to each other. S is the start, E the exit, B the boss, F the big fight
and I an item. We ran 1,000 seeds of each of four orders. Every one gave a map,
in about two milliseconds.

---

## Prove the checker, not the search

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

The search is free to be clever, since it never has the last word. A checker reads each
finished map, and the checker is what the proof is about. It works for anything that is hard to
make and easy to check, and [`docs/proofs.md`](docs/proofs.md) shows how it is done here.

## Try to break it

Make the search forget its last hallway. Then take out the check that would catch it:

```diff
- if layouts::is_as_ordered(order, &map) {
+ if true {
```

Rattle won't build it:

```
error: `build` has goals that its tactic doesn't prove
--> layout_builder/src/lib.rt
```

So there is no program, and no map with a room that nobody can reach.
[More bugs that the build refused](docs/proofs.md#bugs-that-the-build-refused).

---

## Get it

You need x86-64 Linux with AVX2, and [Node](https://nodejs.org) 20 or newer.

```sh
curl -fsSLO https://github.com/mgballou/everyroom/releases/latest/download/everyroom-linux-x86_64.tar.gz
tar -xzf everyroom-linux-x86_64.tar.gz
cd everyroom-linux-x86_64
export PATH="$PWD:$PATH"
```

Ask for a map, then turn it into a 3D scene and a Tiled map:

```sh
everyroom map --order examples/layouts/dungeon.order --out map.json
everyroom export --map map.json --kit kaykit-dungeon --out map.glb
everyroom export --map map.json --kit tiny-dungeon --out map.tmj
```

The `PATH` line lasts until you close the terminal. Add the folder to your shell's own `PATH` to
type `everyroom` anywhere. `everyroom --help` lists the rest: your own tile set, single rooms,
and a check for them.

`map.json` has the rooms and their jobs, the hallways, the doors and every square of floor, so
your own code can read it too. To check the proofs yourself, [build from source](docs/build.md).

## Give it to your agent

Ask a coding agent for a level and it starts writing a generator. With
[the Everyroom skill](skills/everyroom/SKILL.md) it writes a short order that you can read, and
the map that comes back has every room in reach.

---

## What the proof covers

- **Proved:** The checkers of maps, tiled maps and rooms, and that each builder gives only what its checker passes. None of them panics, and each one always ends.
- **Tested:** Reading an order and printing the map. Room sizes, hallway widths, loops and which room gets which job. The `everyroom` command and the exporters in `export/`, which are unproved: tests check that the command passes on a map byte for byte, and that an export has the floor and walls of its map.
- **Trusted:** Rattle's compiler and proof checker. See its [security notes](https://github.com/anthropics/rattle#security-considerations).

[`docs/proofs.md`](docs/proofs.md) has each promise in a sentence, beside the file that states it.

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

## License

Apache 2.0. See [LICENSE](LICENSE). The art is CC0, by [Kenney](https://kenney.nl) and
[KayKit](https://kaylousberg.com); [each kit](docs/export.md#kits-and-packages) names its source.
