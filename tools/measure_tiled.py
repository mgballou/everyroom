#!/usr/bin/env python3
"""Runs build_tiled on many seeds of each example order with each tile set, checks each tiled map in Python, and
prints how it went.

    python3 tools/measure_tiled.py [SEEDS] [FILE..]

A FILE that ends in `.tiles` is a tile set, and one that ends in `.order` is an order for a map. With none of a kind,
it takes the examples. Run it after `bazel build //build_layout //build_tiled`. It exits with 1 if a tiled map is wrong,
if its map differs from the one that build_layout gives for the same order, or if a second run of a seed differs.

The check shares no code with the Rattle one. The map's part is that of measure_layouts.py, and the tiles' part is
below: it looks at each tile and its neighbors, and walks the tiles square by square.
"""
import json
import pathlib
import re
import subprocess
import sys
import time

import measure_layouts as maps

HERE = pathlib.Path(__file__).resolve().parent.parent
PROGRAM = HERE / "bazel-bin/build_tiled/build_tiled"
TILE_SETS = [HERE / f"examples/tiles/{name}.tiles" for name in ("sides", "plain")]
COUNTS = r"seed \d+: map tries (\d+) got stuck and (\d+) were refused; tile tries (\d+) got stuck and (\d+) were refused"


def tile_set(text):
    """Each `tile` line, as (top, right, bottom, left, walkable, weight). A missing weight is 1."""
    tiles = []
    for line in text.splitlines():
        words = line.split()
        if words and words[0] == "tile":
            weight = int(words[6]) if len(words) > 6 else 1
            tiles.append((*map(int, words[1:5]), words[5] == "floor", weight))
    return tiles


def map_part(asked):
    """The order without the lines about tiles, which is what build_layout takes."""
    return "".join(line + "\n" for line in asked.splitlines() if (line.split() or ["#"])[0] not in ("tile", "tile_retries"))


def broken_tiles(tiles, made):
    """What is wrong with the tiles, or None."""
    width, height, grid = made["width"], made["height"], made["tiles"]
    printed = [(t["top"], t["right"], t["bottom"], t["left"], t["walkable"], t["weight"]) for t in made["tile_set"]]
    if printed != tiles:
        return "the tile set isn't the one ordered"
    if len(grid) != height or any(len(row) != width for row in grid):
        return "the tiles have another size than the map"
    if any(type(number) is not int or not 0 <= number < len(tiles) for row in grid for number in row):
        return "a cell names no tile of the set"
    for y in range(height):
        for x in range(width):
            here = tiles[grid[y][x]]
            if x + 1 < width and here[1] != tiles[grid[y][x + 1]][3]:
                return "a tile doesn't fit the one on its right"
            if y + 1 < height and here[2] != tiles[grid[y + 1][x]][0]:
                return "a tile doesn't fit the one below it"
    stand = {(x, y) for y in range(height) for x in range(width) if tiles[grid[y][x]][4]}
    floor = {(x, y) for y, row in enumerate(made["floor"]) for x, square in enumerate(row) if square == "."}
    if floor - stand:
        return "a floor square has a tile that one can't stand on"
    if stand - floor:
        return "a square that isn't floor has a tile that one can stand on"
    start = maps.squares(made["rooms"][made["start"]])
    if maps.reached(stand, made["doors"], min(start & stand)) != stand:
        return "one can't walk on the tiles from the start to every tile that one can stand on"
    return None


def build(program, asked):
    try:
        return subprocess.run([program], input=asked, capture_output=True, text=True, timeout=120)
    except subprocess.TimeoutExpired:
        sys.exit(f"no answer in 120 s\n{asked}")


def checked(asked):
    """The tiled map, or None, and the four counts of lost tries. It stops the program if anything is wrong."""
    run = build(PROGRAM, asked)
    counts = re.match(COUNTS, run.stderr)
    if not counts or run.returncode not in (0, 1) or (run.returncode == 1) != (run.stdout == "null\n"):
        sys.exit(f"exit {run.returncode}\n{asked}{run.stdout}{run.stderr}")
    made = json.loads(run.stdout)
    if made:
        # The map's own fields are those that build_layout prints, byte for byte, and in the same order.
        alone = build(maps.PROGRAM, map_part(asked)).stdout
        if not run.stdout.startswith(alone[:-len("\n}\n")] + ",\n  \"tile_set\": ["):
            sys.exit(f"WRONG: the map isn't the one that build_layout gives\n{asked}{run.stdout}")
        order = maps.parse(map_part(asked))
        problem = maps.broken_promise(order, made) or maps.broken_wish(order, made) or broken_tiles(tile_set(asked), made)
        if problem:
            sys.exit(f"WRONG: {problem}\n{asked}{run.stdout}")
    return run.stdout, made, [int(count) for count in counts.groups()]


def odd_orders():
    """Tile sets that can't tile a map get none, and a tile line that makes no sense can't be read."""
    order = (HERE / "examples/layouts/dungeon.order").read_text()
    cases = [
        ("no tiles", "", 1),
        ("only floor", "tile 0 0 0 0 floor\n", 1),
        ("only wall", "tile 0 0 0 0 wall\n", 1),
        ("floor and wall that don't fit", "tile 0 0 0 0 floor\ntile 1 1 1 1 wall\n", 1),
        ("floor and wall that fit", "tile 0 0 0 0 floor\ntile 0 0 0 0 wall\n", 0),
        ("a word for a label", "tile 0 0 x 0 floor\n", 2),
        ("neither floor nor wall", "tile 0 0 0 0 door\n", 2),
        ("no retries", "tile 0 0 0 0 floor\ntile 0 0 0 0 wall\ntile_retries 0\n", 0),
    ]
    for name, tiles, expected in cases:
        asked = order + tiles
        if expected == 2:
            run = build(PROGRAM, asked)
            if run.returncode != 2:
                sys.exit(f"{name}: exit {run.returncode}, not 2")
            continue
        _, made, _ = checked(asked)
        if bool(made) != (expected == 0):
            sys.exit(f"{name}: {'a tiled map' if made else 'none'}, which was not expected")
    print(f"All {len(cases)} odd tile sets did as expected: none where no tiling can be, and exit 2 for a bad line.")


def main():
    seeds = int(sys.argv[1]) if len(sys.argv) > 1 else 1000
    files = [pathlib.Path(each) for each in sys.argv[2:]]
    tile_sets = [path for path in files if path.suffix == ".tiles"] or TILE_SETS
    orders = [path for path in files if path.suffix == ".order"] or maps.EXAMPLES
    if not files:
        odd_orders()
    print(f"\n{seeds} seeds each, with at most 20 retries for the tiles. Times are for a whole run of build_tiled.\n")
    print("| Order | Tiles | Gave a tiled map | Tiles on the first try | Tile tries stuck | Tile tries refused "
        "| Mean tile retries | Most | Mean time | Slowest | Different tiled maps |")
    print("|" + "---|" * 11, flush=True)
    for tiles_path in tile_sets:
        for path in orders:
            text = path.read_text() + tiles_path.read_text()
            made_ones, times, lost = set(), [], []
            stuck = refused = gave = 0
            for seed in range(1, seeds + 1):
                asked = f"{text}seed {seed}\n"
                start = time.perf_counter()
                build(PROGRAM, asked)
                times.append(time.perf_counter() - start)
                printed, made, counts = checked(asked)
                if build(PROGRAM, asked).stdout != printed:
                    sys.exit(f"{path.stem}, seed {seed}: a second run gave another answer")
                stuck, refused = stuck + counts[2], refused + counts[3]
                if made:
                    gave += 1
                    lost.append(counts[2] + counts[3])
                    made_ones.add(json.dumps({**made, "seed": 0}))
            shown = max(gave, 1)
            print(f"| {path.stem} | {tiles_path.stem} | {gave / seeds:.1%} | {lost.count(0) / seeds:.1%} | {stuck} "
                f"| {refused} | {sum(lost) / shown:.1f} | {max(lost, default=0)} | {1000 * sum(times) / seeds:.1f} ms "
                f"| {1000 * max(times):.1f} ms | {len(made_ones)} of {gave} |", flush=True)
    print("\nEvery tiled map passed the check in Python, its map was the one that build_layout gives, and a second run "
        "of each seed printed the same text.")


if __name__ == "__main__":
    main()
