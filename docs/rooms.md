[← Everyroom](../README.md)

# Rooms

## What a valid room is

`everyroom room` fills one room with tiles that fit. [`rooms/specs/Meaning.antt`](../rooms/specs/Meaning.antt) states what a valid room is, and [`builder/specs/Lib.antt`](../builder/specs/Lib.antt) what "as ordered" means. A room is valid if:

- **It is well formed.** There are `width * height` cells, and each names a tile of the set.
- **It fits.** Each tile's right label equals the left label of the tile on its right, and its bottom label equals the top label of the tile below.
- **It is connected.** It has at least one entrance. Every entrance is on a tile one can stand on, and one can walk from every entrance to every other, in steps left, right, up or down.

An entrance is any tile where the player arrives or leaves: a door, a teleport pad, stairs or a ladder. One is enough. Floor that no entrance leads to is allowed, and `reachable` leaves it out. Nothing is asked of the labels on the room's outer border.

**Out of scope:** a pair of teleports that joins two halves of one room. Only walking counts, so such a room isn't valid here.

## Outside the proof

- **How often the builder gives a room.** `tools/measure.py` measures it, [below](#how-it-works-with-tiles).
- **The same order gives the same room.** That is unproved, and tested. So is that different seeds give different rooms.
- **Reading and printing text.** The programs turn text into rooms and back. Their proofs cover only memory safety there. The `everyroom` command is unproved: it passes on what they print, byte for byte.
- **Time and memory.** "Always ends" doesn't say how soon, and a program may still stop because it ran out of memory or stack.
- **Rattle itself:** its proof checker, and how it reads the source. See [its threat model](https://github.com/anthropics/rattle/blob/main/rattle/docs/THREAT_MODEL.md).

## Ask for a room

Write an order as text, like [`examples/plain.order`](../examples/plain.order):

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

```sh
everyroom room --order examples/plain.order --out my.room
everyroom check --room my.room
everyroom floor --room my.room
```

`everyroom room` gives a room in the same form, `everyroom check` prints `valid` or `not valid`, and `everyroom floor` prints the column and row of each place one can walk to. Each exits with 0 for a valid room, 1 for none or one that isn't valid, and 2 for text that it can't read. `--seed 7` replaces the order's seed, and `everyroom floor` takes `--out` too. The programs behind them are `build_room`, `check_room` and `list_floor`.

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

![12 rooms](../examples/plain.png)

Seeds 1 to 12 at 16 x 16. Walls are dark, floor is pale, entrances are orange, and sealed-off floor is blue. The tile set is a placeholder.
