#!/usr/bin/env python3
"""Draws 12 rooms from 12 seeds as one PNG.

    python3 tools/draw.py examples/plain.order examples/plain.png

It runs build_room and list_floor, so build those first. Seeds 1 to 12 go left to right, then down. Floor that
list_floor doesn't name is sealed off. It uses only Python's own library.
"""
import pathlib
import struct
import subprocess
import sys
import zlib

BIN = pathlib.Path(__file__).resolve().parent.parent / "bazel-bin"
WALL, FLOOR, ENTRANCE, SEALED = (52, 58, 70), (236, 226, 204), (222, 92, 40), (120, 160, 200)
PAPER = (255, 255, 255)
CELL, GAP, ACROSS, DOWN = 18, 24, 4, 3


def run(program, text):
    return subprocess.run([BIN / program / program], input=text, capture_output=True, text=True, check=True).stdout


def colors(order, seed):
    """Width, height, and the color of each place."""
    text = run("build_room", f"{order}\nseed {seed}\n")
    walk = {tuple(map(int, line.split())) for line in run("list_floor", text).splitlines()}
    lines = [line.split() for line in text.splitlines()]
    floor = [words[5] == "floor" for words in lines if words[0] == "tile"]
    entrances = {(int(words[1]), int(words[2])) for words in lines if words[0] == "entrance"}
    rows = [[floor[int(cell)] for cell in words[1:]] for words in lines if words[0] == "row"]
    grid = {}
    for y, row in enumerate(rows):
        for x, can_stand in enumerate(row):
            at = (x, y)
            grid[at] = ENTRANCE if at in entrances else FLOOR if at in walk else SEALED if can_stand else WALL
    return len(rows[0]), len(rows), grid


def png(width, height, pixels):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    rows = b"".join(b"\0" + bytes(pixels[y * width * 3 : (y + 1) * width * 3]) for y in range(height))
    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")


def main():
    order = pathlib.Path(sys.argv[1]).read_text()
    rooms = [colors(order, seed) for seed in range(1, ACROSS * DOWN + 1)]
    wide, high = rooms[0][0] * CELL + GAP, rooms[0][1] * CELL + GAP
    width, height = ACROSS * wide + GAP, DOWN * high + GAP
    pixels = bytearray(PAPER * (width * height))
    for i, (_, _, grid) in enumerate(rooms):
        left, top = GAP + i % ACROSS * wide, GAP + i // ACROSS * high
        for (x, y), color in grid.items():
            for line in range(CELL - 1):
                start = 3 * ((top + y * CELL + line) * width + left + x * CELL)
                pixels[start : start + 3 * (CELL - 1)] = bytes(color) * (CELL - 1)
    pathlib.Path(sys.argv[2]).write_bytes(png(width, height, pixels))


if __name__ == "__main__":
    main()
