#!/usr/bin/env python3
"""Unproved. Runs build_layout once for every order of a grid, and keeps what it printed.

Run it where the program was built, as docs/build.md says, never elsewhere:

    python3 make.py PROGRAM GRID.json OUT.jsonl.gz
    python3 make.py PROGRAM GRID.json --sample VARIANTS.json

Each line of OUT holds an order's text, the program's exit status, and what it printed on standard output and error.
--sample runs 2 seeds of every order under each variant (lines added to the grid's fixed ones, where a later line
counts), and prints how many orders gave no map.
"""
import collections
import concurrent.futures
import gzip
import itertools
import json
import os
import subprocess
import sys
import time


def asks(grid, seeds):
    """Every order, in the order of reader.ts's orderIndex, with each seed."""
    for path, sides, size, loops, hallway, seed in itertools.product(
            grid["path"], grid["sides"], grid["sizes"], grid["loops"], grid["hallway"], seeds):
        yield {"path": path, "sides": sides, "size": size, "loops": loops, "hallway": hallway, "seed": seed}


def order_text(grid, ask, extra=()):
    """The same text as orderText in reader.ts, with any extra lines after the fixed ones."""
    size = ask["size"]
    by_loops = grid.get("by_loops", {}).get(str(ask["loops"]), [])
    return "\n".join([*grid["fixed"], *extra, *by_loops, f"path {ask['path']}", f"sides {ask['sides']}",
        "room_width {} {}".format(*size["room_width"]), "room_height {} {}".format(*size["room_height"]),
        f"hallway {ask['hallway']}", f"loops {ask['loops']}", f"seed {ask['seed']}", ""])


def run_one(program, order):
    began = time.monotonic()
    run = subprocess.run([program], input=order, capture_output=True, text=True, timeout=600)
    if run.returncode not in (0, 1) or (run.returncode == 1) != (run.stdout == "null\n"):
        raise SystemExit(f"exit {run.returncode}\n{order}{run.stdout}{run.stderr}")
    return {"order": order, "exit": run.returncode, "stdout": run.stdout, "stderr": run.stderr,
        "ms": round(1000 * (time.monotonic() - began), 1)}


def run_all(program, orders):
    with concurrent.futures.ThreadPoolExecutor(os.cpu_count()) as pool:
        return list(pool.map(lambda order: run_one(program, order), orders))


def sample(program, grid, variants):
    wanted = list(asks(grid, grid["seeds"][:2]))
    for name, extra in variants.items():
        began = time.monotonic()
        made = run_all(program, [order_text(grid, ask, extra) for ask in wanted])
        print(f"\n== {name} {extra}: {sum(m['exit'] for m in made)} of {len(made)} gave no map, "
            f"{time.monotonic() - began:.0f} s, slowest run {max(m['ms'] for m in made):.0f} ms")
        for key in ("path", "sides", "size", "loops", "hallway"):
            none, total = collections.Counter(), collections.Counter()
            for ask, m in zip(wanted, made):
                value = ask[key]["name"] if key == "size" else ask[key]
                total[value] += 1
                none[value] += m["exit"]
            print(f"  {key:8}", "  ".join(f"{v}:{100 * none[v] / total[v]:.0f}%" for v in total))
        for loops in grid["loops"]:
            row = []
            for size in grid["sizes"]:
                picked = [m for ask, m in zip(wanted, made) if ask["loops"] == loops and ask["size"] is size]
                row.append(f"{size['name']}:{100 * sum(m['exit'] for m in picked) / len(picked):.0f}%")
            print(f"  loops {loops}  ", "  ".join(row))
        sys.stdout.flush()


def main():
    program, grid = sys.argv[1], json.load(open(sys.argv[2]))
    if sys.argv[3] == "--sample":
        return sample(program, grid, json.load(open(sys.argv[4])))
    began = time.monotonic()
    made = run_all(program, [order_text(grid, ask) for ask in asks(grid, grid["seeds"])])
    with gzip.open(sys.argv[3], "wt", compresslevel=9) as out:
        for each in made:
            out.write(json.dumps(each) + "\n")
    print(f"{len(made)} orders, {sum(m['exit'] for m in made)} gave no map, {time.monotonic() - began:.0f} s, "
        f"slowest run {max(m['ms'] for m in made):.0f} ms")


if __name__ == "__main__":
    main()
