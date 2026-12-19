#!/usr/bin/env python3
"""Runs check_room and list_floor on random small rooms, and compares each answer with a slow check in Python.

    python3 tools/compare.py [ROOMS] [SEED] [CHECK_ROOM LIST_FLOOR]

It exits with 0 if all answers agree, and prints the first room where they don't.
"""
import collections
import itertools
import random
import resource
import subprocess
import sys


def walks(stand):
    """Every pair of places with a walk from the first to the second, found by joining shorter walks."""
    reach = {(a, b) for a in stand for b in stand if abs(a[0] - b[0]) + abs(a[1] - b[1]) <= 1}
    for middle, a, b in itertools.product(stand, repeat=3):
        if (a, middle) in reach and (middle, b) in reach:
            reach.add((a, b))
    return reach


def standing(width, tiles, cells):
    return [(i % width, i // width) for i, cell in enumerate(cells) if tiles[cell][4]]


def verdict(width, height, tiles, cells, entrances):
    """The definition of `Valid` in rooms/specs/Meaning.antt, followed literally over every pair of places."""
    if len(cells) != width * height or any(cell >= len(tiles) for cell in cells):
        return "malformed"
    if width == 0 or height == 0:
        return "entrance shut" if entrances else "no entrance"
    at = {(x, y): tiles[cells[y * width + x]] for y in range(height) for x in range(width)}
    for (x, y), (top, right, bottom, left, walkable) in at.items():
        if (x + 1, y) in at and right != at[x + 1, y][3]:
            return "edge"
        if (x, y + 1) in at and bottom != at[x, y + 1][0]:
            return "edge"
    if not entrances:
        return "no entrance"
    stand = standing(width, tiles, cells)
    if any(entrance not in stand for entrance in entrances):
        return "entrance shut"
    reach = walks(stand)
    return "valid" if all(pair in reach for pair in itertools.product(entrances, repeat=2)) else "apart"


def random_room(rng):
    width, height = rng.choice([0, 1, 2, 3, 3, 4, 4, 5]), rng.choice([0, 1, 2, 3, 3, 4, 4])
    labels = rng.choice([1, 1, 1, 2])
    tiles = [[rng.randrange(labels) for _ in range(4)] + [rng.random() < 0.6] for _ in range(rng.randint(1, 4))]
    cells = [rng.randrange(len(tiles)) for _ in range(width * height)]
    if rng.random() < 0.05:
        cells = cells[:-1] if rng.random() < 0.5 else cells + [0]
    if cells and rng.random() < 0.05:
        cells[rng.randrange(len(cells))] = len(tiles) + rng.randrange(2)
    floor = [(i % width, i // width) for i, cell in enumerate(cells) if width and cell < len(tiles) and tiles[cell][4]]
    entrances = []
    for _ in range(rng.choice([0, 1, 2, 2, 3, 3, 4])):
        if floor and rng.random() < 0.95:
            entrances.append(rng.choice(floor))
        elif rng.random() < 0.5:
            entrances.append((rng.randint(0, width), rng.randint(0, height)))
    return width, height, tiles, cells, entrances


# Two sizes whose product is 0 in 64 bits, a room as tall as a number can say, and an entrance far off the grid.
WALL, FLOOR = [0, 0, 0, 0, False], [0, 0, 0, 0, True]
LAST = 2**64 - 1
BY_HAND = [
    (2**32, 2**32, [], [], []),
    (0, LAST, [], [], []),
    (LAST, 0, [], [], []),
    (0, 0, [], [], []),
    (0, 0, [], [], [(0, 0)]),
    (1, 1, [FLOOR], [0], []),
    (1, 1, [FLOOR], [0], [(0, 0)]),
    (2, 1, [FLOOR], [0, 0], [(0, 0), (LAST, LAST)]),
    (2, 2, [WALL, FLOOR], [1, 0, 0, 1], [(0, 0), (1, 1)]),
    (2, 2, [WALL, FLOOR], [0, 1, 1, 0], [(1, 0), (0, 1)]),
]


def as_text(width, height, tiles, cells, entrances):
    lines = [f"size {width} {height}"]
    lines += ["tile %d %d %d %d " % tuple(tile[:4]) + ("floor" if tile[4] else "wall") for tile in tiles]
    step = min(max(width, 1), 100)
    lines += ["row " + " ".join(map(str, cells[i : i + step])) for i in range(0, len(cells), step)]
    lines += [f"entrance {x} {y}" for x, y in entrances]
    return "\n".join(lines) + "\n"


def limit():
    resource.setrlimit(resource.RLIMIT_AS, (2**30, 2**30))


def answer(program, text):
    try:
        run = subprocess.run([program], input=text, capture_output=True, text=True, timeout=10, preexec_fn=limit)
    except subprocess.TimeoutExpired:
        return "no answer in 10 s"
    return run.stdout.strip() if run.returncode in (0, 1) else f"died with {run.returncode}"


def floor(width, height, tiles, cells, entrances):
    """What list_floor should print: each place once, with a walk from some entrance."""
    stand = standing(width, tiles, cells)
    reach = walks(stand)
    places = [place for place in stand if any((entrance, place) in reach for entrance in entrances)]
    return sorted(f"{x} {y}" for x, y in places)


def main():
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 2000
    rng = random.Random(int(sys.argv[2]) if len(sys.argv) > 2 else 1)
    programs = sys.argv[3:] or ["bazel-bin/check_room/check_room", "bazel-bin/list_floor/list_floor"]
    check_room, list_floor = programs
    sealed = 0
    seen = collections.Counter()
    for room in itertools.chain(BY_HAND, (random_room(rng) for _ in range(count))):
        why = verdict(*room)
        expected = "valid" if why == "valid" else "not valid"
        got = answer(check_room, as_text(*room))
        seen[why] += 1
        if got != expected:
            print(f"room {seen.total()}: expected {expected!r} ({why}), got {got!r}\n{as_text(*room)}", end="")
            return 1
        expected = floor(*room) if why == "valid" else []
        got = answer(list_floor, as_text(*room))
        if sorted(got.splitlines()) != expected:
            print(f"room {seen.total()} ({why}): expected the list {expected}, got {got.splitlines()}\n{as_text(*room)}", end="")
            return 1
        if why == "valid":
            sealed += len(expected) < len(standing(room[0], room[2], room[3]))
    print(f"all {seen.total()} agree:", ", ".join(f"{n} {why}" for why, n in seen.most_common()))
    print(f"the floor lists agree too, and {sealed} of the valid rooms have sealed-off floor")
    return 0


if __name__ == "__main__":
    sys.exit(main())
