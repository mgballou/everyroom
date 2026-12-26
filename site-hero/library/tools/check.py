#!/usr/bin/env python3
"""Unproved. Runs the slow map check of tools/measure_layouts.py on every map, split over processes.

    python3 check.py UNPACKED.jsonl.gz [PROCESSES]

The input is what check.ts writes. Each process checks one slice of the maps, so that it takes under a minute.
It exits with 1 if a map is wrong, or if a slice took longer.
"""
import gzip
import json
import pathlib
import subprocess
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[3] / "tools"))
import measure_layouts  # noqa: E402

SLICE, LIMIT = 400, 60  # maps a process checks, and the most seconds it may take


def maps(path):
    with gzip.open(path, "rt") as lines:
        return [each for each in map(json.loads, lines) if each["exit"] == 0]


def part(path, first):
    wrong = 0
    for each in maps(path)[first:first + SLICE]:
        order, made = measure_layouts.parse(each["order"]), json.loads(each["stdout"])
        problem = measure_layouts.broken_promise(order, made) or measure_layouts.broken_wish(order, made)
        if problem:
            wrong += 1
            print(f"WRONG: {problem}\n{each['order']}", file=sys.stderr)
    return wrong


def main():
    path = sys.argv[1]
    if sys.argv[2:3] == ["--part"]:
        return 1 if part(path, int(sys.argv[3])) else 0
    at_once = int(sys.argv[2]) if len(sys.argv) > 2 else 4
    count = len(maps(path))
    waiting, running, failed, longest = list(range(0, count, SLICE)), {}, 0, 0.0
    parts = len(waiting)
    while waiting or running:
        while waiting and len(running) < at_once:
            first = waiting.pop(0)
            running[subprocess.Popen([sys.executable, __file__, path, "--part", str(first)])] = time.monotonic()
        time.sleep(0.1)
        for process, began in list(running.items()):
            if process.poll() is not None:
                failed += process.returncode != 0
                longest = max(longest, time.monotonic() - began)
                del running[process]
    print(f"{count} maps checked in {parts} processes, {failed} of them with a wrong map; the longest took {longest:.0f} s")
    return 1 if failed or longest > LIMIT else 0


if __name__ == "__main__":
    sys.exit(main())
