# Rattle rooms

The first piece of a room builder for tile games, written in [Rattle](https://github.com/anthropics/rattle): a checker that says whether a room is valid. It has a proof that it answers yes **exactly when** the room is valid. The builder itself doesn't exist yet, and "Rattle rooms" is a working name.

## The promise

```rust
pub fn is_valid(room: &Room) -> bool
    ensures { result ≡ true ↔ specs.Valid room.now }
```

In English: for every room, `is_valid` returns true if the room is valid, and false if it isn't. The crate is marked `#![total]`, so it also never panics and always finishes.

[`rooms/specs/Meaning.antt`](rooms/specs/Meaning.antt) defines `Valid`, and is the file to read. It says that a room is valid if:

- **It is well formed.** There are `width * height` cells, and each names a tile of the set.
- **It fits.** Each tile's right label equals the left label of the tile on its right, and its bottom label equals the top label of the tile below.
- **It is connected.** It has at least one entrance. Every entrance is on a walkable tile, and one can walk from every entrance to every other in steps left, right, up or down over walkable tiles.

An entrance is any tile where the player arrives or leaves: a door, a teleport pad, stairs or a ladder. One is enough. Two teleports that join separate halves of one room don't count as a way to walk, so such a room isn't valid.

Floor that no entrance leads to is allowed, and nothing is asked of the labels on the room's outer border.

## What the promise leaves out

- **The text reader is unproved.** `check_room` turns text into a room, and its proof covers only memory safety. Swap two labels there and the proved build still passes. `tools/compare.py` catches that one.
- **No reason is given.** The answer is yes or no, and not which edge or entrance is wrong.
- **Time and memory.** "Always finishes" doesn't say how soon, and a program may still stop because it ran out of memory or stack.
- **Rattle itself.** The proof is as good as Rattle's proof checker and its reading of the source, which are new. See [its threat model](https://github.com/anthropics/rattle/blob/main/rattle/docs/THREAT_MODEL.md).

## Use it

Write a room as text, as in [`examples/`](examples):

```
size 3 1
tile 0 0 0 0 wall
tile 0 1 0 1 floor
tile 0 1 0 0 floor
row 2 1 0
entrance 0 0
```

`tile` gives the labels of the top, right, bottom and left edges, then `floor` or `wall`. Tiles count from 0 in the order listed, and `row` names them. `entrance` gives a column and a row, also from 0. A line that starts with `# ` is a comment.

```
$ bazel-bin/check_room/check_room < examples/bad-edge.room
not valid
```

It exits with 0 for valid, 1 for not valid, and 2 for text that it can't read.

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
   bazel build //check_room
   ```

   The setup and the first build take about three minutes. If it exits with 0, the proofs passed. If it fails, ignore any program in `bazel-bin`, since it's from an earlier build.

3. Check the answers, and watch the planted bugs get refused:

   ```sh
   python3 tools/compare.py bazel-bin/check_room/check_room 20000
   python3 tools/plant_bugs.py
   ```

4. Delete the machine.

While you edit, `bazel run //rooms:rooms.dev` checks again in seconds and prints each goal that has no proof. It gives no verdict, so finish with `bazel build //check_room`.

The build takes the proofs of Rattle's own library as the release recorded them. To check those too, run `bazel build --define checked=off //check_room`, which takes 11 to 13 minutes on 8 cores.

## What is where

| Path | What it is |
|---|---|
| `rooms/src/lib.rt` | The checker |
| `rooms/specs/Meaning.antt` | What a valid room is |
| `rooms/specs/Search.antt` | What private functions promise each other; skip it |
| `rooms/proofs/` | The proofs, which Rattle checks so that nobody has to |
| `check_room/` | The command-line program |
| `tools/` | The machine setup, the comparison with a slow check, and the planted bugs |
