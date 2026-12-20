#!/usr/bin/env python3
"""Draws seeds 1 to 4 of some orders: a PNG for each map, and one with all of them.

    python3 tools/draw_layouts.py FOLDER SHEET ORDER..

It runs build_layout, so build that first. FOLDER also gets each map's JSON, which is all that the drawing reads. Each
order has a row in SHEET. S is the start, F the big fight, I an item, E the exit, B a boss, and brown is a door. A
dotted line joins two doors that lead to each other. It uses only Python's own library.
"""
import json
import pathlib
import subprocess
import sys

from draw import png

PROGRAM = pathlib.Path(__file__).resolve().parent.parent / "bazel-bin/build_layout/build_layout"
PAPER, WALL, FLOOR, HALL = (247, 245, 240), (52, 58, 70), (236, 226, 204), (222, 208, 178)
DOOR, LINE = (150, 96, 48), (150, 150, 158)
JOBS = {"start": ("S", (176, 216, 170)), "exit": ("E", (176, 216, 170)), "boss": ("B", (232, 150, 140)),
    "fight": ("F", (244, 200, 130)), "item": ("I", (168, 200, 232))}
LETTERS = {"S": "01110 10000 10000 01110 00001 00001 11110", "E": "11111 10000 10000 11110 10000 10000 11111",
    "B": "11110 10001 10001 11110 10001 10001 11110", "F": "11111 10000 10000 11110 10000 10000 10000",
    "I": "11111 00100 00100 00100 00100 00100 11111"}
SEEDS = range(1, 5)


def squares(area):
    return [(area["x"] + i, area["y"] + j) for i in range(area["width"]) for j in range(area["height"])]


def colors(made):
    """The color of each square that isn't empty."""
    grid = {}
    for hall in made["hallways"]:
        grid |= {square: HALL for part in hall["parts"] for square in squares(part)}
    for room in made["rooms"]:
        cut = {square for area in room["cuts"] for square in squares(area)}
        # A single room both starts and ends the map. It is drawn as the end.
        color = JOBS[room["jobs"][-1]][1] if room["jobs"] else FLOOR
        grid |= {square: color for square in squares(room) if square not in cut}
    walls = {(x + i, y + j) for x, y in grid for i in (-1, 0, 1) for j in (-1, 0, 1)} - set(grid)
    grid |= {square: WALL for square in walls}
    return grid | {square: DOOR for door in made["doors"] for square in squares(door)}


def dots(one, other):
    """The squares between two doors, along a line that bends halfway."""
    (x, y), (u, v) = [(door["x"] + door["width"] // 2, door["y"] + door["height"] // 2) for door in (one, other)]
    if one["side"] in ("north", "south"):
        return [(b, a) for a, b in dots(*({**door, "x": door["y"], "y": door["x"], "width": door["height"],
            "height": door["width"], "side": "east"} for door in (one, other)))]
    middle = (x + u) // 2
    line = [(i, y) for i in range(x + 1, middle + 1)]
    line += [(middle, j) for j in range(min(y, v), max(y, v) + 1)] if y != v else []
    return line + [(i, v) for i in range(middle, u)]


def draw(made, longest):
    """Width, height and pixels, with the longer side about this long."""
    size = max(3, longest // (max(made["width"], made["height"]) + 2))
    width, height = (made["width"] + 2) * size, (made["height"] + 2) * size
    pixels = bytearray(bytes(PAPER) * (width * height))

    def rectangle(left, top, wide, high, color):
        for row in range(top, top + high):
            start = 3 * (row * width + left)
            pixels[start : start + 3 * wide] = bytes(color) * wide

    for i, door in enumerate(made["doors"]):
        if door["leads_to"] is not None and door["leads_to"] > i:
            for x, y in dots(door, made["doors"][door["leads_to"]]):
                rectangle((x + 1) * size + size // 3, (y + 1) * size + size // 3, size // 3 + 1, size // 3 + 1, LINE)
    for (x, y), color in colors(made).items():
        rectangle((x + 1) * size, (y + 1) * size, size - 1, size - 1, color)
    for room in made["rooms"]:
        if room["jobs"]:
            dot = max(2, size // 4)
            x, y = (2 * room["x"] + room["width"] + 2) * size // 2, (2 * room["y"] + room["height"] + 2) * size // 2
            for j, row in enumerate(LETTERS[JOBS[room["jobs"][-1]][0]].split()):
                for i, bit in enumerate(row):
                    if bit == "1":
                        rectangle(x + (2 * i - 5) * dot // 2, y + (2 * j - 7) * dot // 2, dot + 1, dot + 1, WALL)
    return width, height, pixels


def main():
    folder, sheet, *orders = map(pathlib.Path, sys.argv[1:])
    folder.mkdir(parents=True, exist_ok=True)
    cell, gap = 480, 20
    wide, high = len(SEEDS) * (cell + gap) + gap, len(orders) * (cell + gap) + gap
    page = bytearray(bytes(PAPER) * (wide * high))
    for row, path in enumerate(orders):
        for column, seed in enumerate(SEEDS):
            asked = f"{path.read_text()}seed {seed}\n"
            text = subprocess.run([PROGRAM], input=asked, capture_output=True, text=True, check=True).stdout
            made = json.loads(text)
            (folder / f"{path.stem}-{seed}.json").write_text(text)
            (folder / f"{path.stem}-{seed}.png").write_bytes(png(*draw(made, 1000)))
            width, height, pixels = draw(made, cell)
            left, top = gap + column * (cell + gap) + (cell - width) // 2, gap + row * (cell + gap) + (cell - height) // 2
            for line in range(height):
                start = 3 * ((top + line) * wide + left)
                page[start : start + 3 * width] = pixels[3 * line * width : 3 * (line + 1) * width]
    sheet.write_bytes(png(wide, high, page))


if __name__ == "__main__":
    main()
