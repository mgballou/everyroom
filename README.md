# Rattle rooms

A room builder for tile games, written in [Rattle](https://github.com/anthropics/rattle). It gives a valid room or says it found none. Whatever room it gives comes with a proof that the room is valid. "Rattle rooms" is a working name.

It has three public functions, and a proof of each one's promise:

| Function | Promise |
|---|---|
| `rooms::is_valid(&room)` | Says yes exactly when the room is valid |
| `rooms::reachable(&room)` | Lists the places one can walk to from the entrances of a valid room: all of them, no others, and each once |
| `builder::build(order)` | Gives a room or none. A room is valid, and has exactly the width, height, tile set and entrances that were ordered |

None of them ever panics, and each always ends.

## What a valid room is

[`rooms/specs/Meaning.antt`](rooms/specs/Meaning.antt) defines it, and is the file to read. [`builder/specs/Lib.antt`](builder/specs/Lib.antt) adds what "as ordered" means. A room is valid if:

- **It is well formed.** There are `width * height` cells, and each names a tile of the set.
- **It fits.** Each tile's right label equals the left label of the tile on its right, and its bottom label equals the top label of the tile below.
- **It is connected.** It has at least one entrance. Every entrance is on a tile one can stand on, and one can walk from every entrance to every other, in steps left, right, up or down.

An entrance is any tile where the player arrives or leaves: a door, a teleport pad, stairs or a ladder. One is enough. Floor that no entrance leads to is allowed, and `reachable` leaves it out. Nothing is asked of the labels on the room's outer border.

**Out of scope:** a pair of teleports that joins two halves of one room. Only walking counts, so such a room isn't valid here.

## What the promises leave out

- **How often the builder gives a room.** A builder that always says none would keep its promise. So `tools/measure.py` measures it, below.
- **The same order gives the same room.** That is tested, not proved. So is that different seeds give different rooms.
- **Reading and printing text.** The programs turn text into rooms and back. Their proofs cover only memory safety there.
- **Time and memory.** "Always ends" doesn't say how soon, and a program may still stop because it ran out of memory or stack.
- **Rattle itself.** The proof is as good as Rattle's proof checker and its reading of the source, which are new. See [its threat model](https://github.com/anthropics/rattle/blob/main/rattle/docs/THREAT_MODEL.md).

## Use it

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

## How the builder works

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

## Build it on a fresh Colab machine

Rattle needs x86-64 Linux with AVX2 and 16 GB of memory, so use a CPU machine with high RAM. The compiler comes from [rattleup](https://github.com/mikamika06/rattleup), which a stranger built, so run it only on a machine that you will throw away. Put no key, token, Drive mount or sign-in there.

1. Pack this folder, and upload it to `/content/rooms.tgz`:

   ```sh
   git archive --prefix=rooms-src/ -o rooms.tgz HEAD
   ```

2. Run this on the machine. The setup checks each download against a fixed SHA-256, and puts Rattle's source beside this folder.

   ```sh
   cd /content && tar -xzf rooms.tgz && cd rooms-src
   tools/setup_colab.sh
   bazel build //check_room //list_floor //build_room
   ```

   The setup and the first build take about three minutes. If the build exits with 0, the proofs passed. If it fails, ignore any program in `bazel-bin`, since it's from an earlier build.

3. Check the answers, measure the builder, and watch the planted bugs get refused:

   ```sh
   python3 tools/compare.py 20000
   python3 tools/measure.py
   python3 tools/plant_bugs.py
   python3 tools/draw.py examples/plain.order examples/plain.png
   ```

4. Delete the machine.

While you edit, `bazel run //rooms:rooms.dev` or `bazel run //builder:builder.dev` checks again in seconds and prints each goal that has no proof. It gives no verdict, so finish with `bazel build`.

The build takes the proofs of Rattle's own library as the release recorded them. To check those too, add `--define checked=off`, which takes 11 to 13 minutes on 8 cores.

## What is where

| Path | What it is |
|---|---|
| `rooms/` | `is_valid` and `reachable`, what a valid room is, and the proofs |
| `builder/` | `build`, and what it promises |
| `room_text/` | Reads and writes the text form |
| `check_room/`, `list_floor/`, `build_room/` | The command-line programs |
| `tools/` | The machine setup, the comparison with a slow check, the measurements, the drawing, and the planted bugs |
| `*/proofs/` | The proofs, which Rattle checks so that nobody has to |
| `rooms/specs/Search.antt` | What private functions promise each other; skip it |
