#!/usr/bin/env python3
"""Runs build_room on many seeds and sizes, checks each room in Python, and prints how it went.

    python3 tools/measure.py [SEEDS]

Run it after `bazel build //build_room`. It exits with 1 if a room is wrong, or if a second run of a seed differs.
"""
import pathlib
import re
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent.parent
PROGRAM = HERE / "bazel-bin/build_room/build_room"
ORDER = (HERE / "examples/plain.order").read_text()
SIDES = (8, 16, 32)


def order(side, pins, seed, retries=20):
    kept = [line for line in ORDER.splitlines() if line.startswith("tile")]
    places = [(0, side // 2), (side - 1, side // 3), (side // 2, side - 1)]
    kept += [f"size {side} {side}", f"seed {seed}", f"retries {retries}", f"pins {pins}"]
    return "\n".join(kept + ["entrance %d %d" % place for place in places]) + "\n"


def parse(text):
    """Size, tiles, cells and entrances."""
    size, tiles, cells, entrances = None, [], [], []
    for line in text.splitlines():
        word, *rest = line.split() or ["#"]
        if word == "size":
            size = tuple(map(int, rest))
        elif word == "tile":
            tiles.append((*map(int, rest[:4]), rest[4] == "floor", int(rest[5])))
        elif word == "row":
            cells += map(int, rest)
        elif word == "entrance":
            entrances.append(tuple(map(int, rest)))
    return size, tiles, cells, entrances


def reachable(size, tiles, cells, start):
    width, height = size
    seen, waiting = set(), [start]
    while waiting:
        x, y = waiting.pop()
        if 0 <= x < width and 0 <= y < height and (x, y) not in seen and tiles[cells[y * width + x]][4]:
            seen.add((x, y))
            waiting += [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)]
    return seen


def wrong(asked, given):
    """What is wrong with the room, or None."""
    size, tiles, cells, entrances = given
    width, height = size
    if (size, tiles, entrances) != (asked[0], asked[1], asked[3]):
        return "not what was asked for"
    if len(cells) != width * height:
        return "wrong number of cells"
    for i, cell in enumerate(cells):
        if i % width + 1 < width and tiles[cell][1] != tiles[cells[i + 1]][3]:
            return f"bad edge right of {i}"
        if i + width < len(cells) and tiles[cell][2] != tiles[cells[i + width]][0]:
            return f"bad edge below {i}"
    if not entrances or not set(entrances) <= reachable(size, tiles, cells, entrances[0]):
        return "not connected"
    return None


def main():
    seeds = int(sys.argv[1]) if len(sys.argv) > 1 else 1000
    print(f"{seeds} seeds each, with at most 20 retries. Times are for a whole run of build_room.\n")
    print("| Size | Pins | Gave a room | On the first try | Tries that got stuck | Tries refused | Most retries "
        "| Mean time | Slowest | Different rooms | With sealed-off floor |")
    print("|" + "---|" * 11)
    for side in SIDES:
        for pins in ("nothing", "entrances", "paths"):
            rooms, times = {}, []
            first = stuck = refused = most = sealed = 0
            for seed in range(1, seeds + 1):
                asked = order(side, pins, seed)
                start = time.perf_counter()
                run = subprocess.run([PROGRAM], input=asked, capture_output=True, text=True)
                times.append(time.perf_counter() - start)
                counts = re.match(r"# seed \d+: (\d+) tries got stuck and (\d+) gave", run.stdout)
                if not counts or run.returncode not in (0, 1):
                    sys.exit(f"seed {seed} at {side}, {pins}: exit {run.returncode}\n{run.stdout}{run.stderr}")
                if subprocess.run([PROGRAM], input=asked, capture_output=True, text=True).stdout != run.stdout:
                    sys.exit(f"seed {seed} at {side}, {pins}: a second run gave another answer")
                lost = [int(count) for count in counts.groups()]
                stuck, refused = stuck + lost[0], refused + lost[1]
                if run.returncode == 1:
                    continue
                given = parse(run.stdout)
                problem = wrong(parse(asked), given)
                if problem:
                    sys.exit(f"seed {seed} at {side}, {pins}: {problem}\n{run.stdout}")
                first += sum(lost) == 0
                most = max(most, sum(lost))
                rooms.setdefault(tuple(given[2]), []).append(seed)
                floor = sum(given[1][cell][4] for cell in given[2])
                sealed += floor > len(reachable(given[0], given[1], given[2], given[3][0]))
            gave = sum(map(len, rooms.values()))
            print(f"| {side} x {side} | {pins} | {gave / seeds:.1%} | {first / seeds:.1%} | {stuck} | {refused} | {most} "
                f"| {1000 * sum(times) / seeds:.1f} ms | {1000 * max(times):.1f} ms | {len(rooms)} of {gave} "
                f"| {sealed / max(gave, 1):.0%} |", flush=True)
    print("\nEvery room passed the check in Python, and a second run of each seed printed the same text.")


if __name__ == "__main__":
    main()
