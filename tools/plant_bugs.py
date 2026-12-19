#!/usr/bin/env python3
"""Plants one bug at a time in a copy of this folder, and shows what the proved build says.

    python3 tools/plant_bugs.py [NAME..]

Run it on the machine that has Rattle. For each bug it builds the copy twice: with proofs, where the build should
fail, and with no proofs, so that tools/compare.py can look for a room that the program gets wrong.
"""
import pathlib
import re
import shutil
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent.parent
COPY = HERE.parent / (HERE.name + "-bugs")
LIB = "rooms/src/lib.rt"
MEANING = "rooms/specs/Meaning.antt"

# Name, what it is, whether the proved build should pass, and the edits.
CASES = [
    ("control", "no bug: two tests in the other order", True, [(LIB,
        "place.x >= room.width || place.y >= room.height", "place.y >= room.height || place.x >= room.width")]),
    ("skipped-edge", "the last column's edges to the row below are never compared", False, [(LIB,
        "while x < room.width {", "while x + 1 < room.width {")]),
    ("wrong-side", "compares right with right, not with left", False, [(LIB,
        "here.right != next.left", "here.right != next.right")]),
    ("wrong-neighbor", "steps by the height, not the width, to find a tile", False, [(LIB,
        "&room.tiles[room.cells[y * room.width + x]]", "&room.tiles[room.cells[y * room.height + x]]")]),
    ("diagonal", "the search also steps down and right at once", False, [(LIB,
        "        look(room, Place { x: at.x, y: at.y + 1 }, &mut seen, &mut waiting);\n",
        "        look(room, Place { x: at.x, y: at.y + 1 }, &mut seen, &mut waiting);\n"
        "        look(room, Place { x: at.x + 1, y: at.y + 1 }, &mut seen, &mut waiting);\n")]),
    ("diagonal-only", "down is down and right: the same calls, with one wrong number", False, [(LIB,
        "look(room, Place { x: at.x, y: at.y + 1 }", "look(room, Place { x: at.x + 1, y: at.y + 1 }")]),
    ("missed-entrance", "the last entrance is never looked up in the search's marks", False, [(LIB,
        "    while i < room.entrances.len() {\n        let entrance", "    while i + 1 < room.entrances.len() {\n        let entrance")]),
    ("no-entrance", "a room with no way in is fine", False, [(LIB,
        "    if room.entrances.len() == 0 {\n        return false;", "    if room.entrances.len() == 0 {\n        return true;")]),
    ("shut-entrance", "nobody asks if the entrances can be walked on", False, [(LIB,
        "    if !entrances_are_open(room) {\n        return false;\n    }\n", "")]),
    ("off-by-one", "a tile number may be one past the end of the set", False, [(LIB,
        "room.cells[i] >= room.tiles.len()", "room.cells[i] > room.tiles.len()")]),
    ("off-by-one-edge", "a place may be one past the right edge", False, [(LIB,
        "place.x >= room.width", "place.x > room.width")]),
    ("overflow", "width times height may wrap around", False, [(LIB,
        "match room.width.checked_mul(room.height)", "match Some(room.width.wrapping_mul(room.height))")]),
    ("endless", "the search never marks what it saw", False, [(LIB, "    seen[cell] = true;\n", "")]),
    # A real bug that no contract covers, so the proof can't see it.
    ("misread-text", "OUTSIDE THE CONTRACT: check_room reads a tile's labels in the wrong order", True, [
        ("check_room/src/main.rt", "Tile { top, right, bottom, left, walkable }",
            "Tile { top, right: left, bottom, left: right, walkable }")]),
    # Not bugs in the code: changes to what is promised.
    ("one-way", "SPEC: promises only that a yes is right", True, [(LIB,
        "ensures { result ≡ true ↔ specs.Valid room.now }", "ensures { result ≡ true → specs.Valid room.now }")]),
    ("one-way-no", "SPEC: the same promise, and the code always says no", True, [
        (LIB, "ensures { result ≡ true ↔ specs.Valid room.now }", "ensures { result ≡ true → specs.Valid room.now }"),
        (LIB, "is_well_formed(room) && fits(room) && is_connected(room)", "false")]),
    ("no-fit-anywhere", "SPEC: both the code and the meaning forget the edges", True, [
        (MEANING, "Valid room = WellFormed room × Fits room × Connected room",
            "Valid room = WellFormed room × Connected room"),
        (LIB, "is_well_formed(room) && fits(room) && is_connected(room)", "is_well_formed(room) && is_connected(room)")]),
    ("meaning-only", "SPEC: only the meaning forgets the edges, and the code still checks them", False, [
        (MEANING, "Valid room = WellFormed room × Fits room × Connected room",
            "Valid room = WellFormed room × Connected room")]),
    ("meaning-diagonal", "SPEC: the meaning allows a corner step, and the code doesn't", False, [(MEANING,
        "((b.x ≡ a.x + 1) ⊎ (a.x ≡ b.x + 1)))\n", "((b.x ≡ a.x + 1) ⊎ (a.x ≡ b.x + 1)))\n"
        "    ⊎ ((b.x ≡ a.x + 1) × (b.y ≡ a.y + 1))\n")]),
]


def bazel(target):
    run = subprocess.run(["bazel", "build", "--noshow_progress", target], cwd=COPY, capture_output=True, text=True)
    return run.returncode, run.stdout + run.stderr


def what_failed(log):
    """The first error and the goals that stayed open."""
    errors = re.findall(r"^error: .*(?:\n  +--> .*)?", log, re.M)
    goals = re.findall(r"^    goal ([^:]*), (line \d+)", log, re.M)
    lines = [re.sub(r"\s+", " ", error)[:230] for error in errors[:2]]
    return lines + [f"open goal: {name}, {line}" for name, line in goals[:4]]


def main():
    surprises = 0
    chosen = sys.argv[1:]
    for name, what, should_pass, edits in CASES:
        if chosen and name not in chosen:
            continue
        COPY.mkdir(exist_ok=True)
        for old in COPY.iterdir():
            if not old.name.startswith("bazel-"):
                shutil.rmtree(old) if old.is_dir() else old.unlink()
        shutil.copytree(HERE, COPY, dirs_exist_ok=True, ignore=shutil.ignore_patterns("bazel-*", ".git"))
        for path, before, after in edits:
            text = (COPY / path).read_text()
            assert text.count(before) == 1, f"{name}: {path} has {text.count(before)} of: {before}"
            (COPY / path).write_text(text.replace(before, after))
        code, log = bazel("//check_room")
        surprises += (code == 0) != should_pass
        print(f"\n== {name}: {what}\nproved build: exit {code}, {'PASSES' if code == 0 else 'REFUSED'}"
            + ("" if (code == 0) == should_pass else "  <-- not what was expected"))
        for line in what_failed(log) if code else []:
            print("  " + line)
        # The same source with no proofs. Only this copy has such a target.
        source = COPY / "unproved_copy"
        shutil.copytree(COPY / "check_room", source)
        rule = (source / "BUILD.bazel").read_text()
        (source / "BUILD.bazel").write_text(rule.replace('name = "check_room",', 'name = "unproved_copy",\n    proved = False,'))
        code, log = bazel("//unproved_copy")
        if code:
            print("unproved build: exit", code, *what_failed(log))
            continue
        run = subprocess.run([sys.executable, HERE / "tools/compare.py", COPY / "bazel-bin/unproved_copy/unproved_copy"],
            capture_output=True, text=True)
        print("unproved, against the slow check: " + (run.stdout + run.stderr).strip().replace("\n", "\n    "), flush=True)
    print(f"\n{surprises} surprises")
    return 1 if surprises else 0


if __name__ == "__main__":
    sys.exit(main())
