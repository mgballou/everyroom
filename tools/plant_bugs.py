#!/usr/bin/env python3
"""Plants one bug at a time in a copy of this folder, and shows what the proved build says.

    python3 tools/plant_bugs.py [NAME..]

Run it on the machine that has Rattle. For each bug it builds the copy twice: with proofs, where the build should
fail, and with no proofs, so that tools/compare.py, measure.py or measure_layouts.py can look for a wrong answer.

The names that start with `map-` are bugs in the map builder, and those that start with `tiled-` bugs in the tiled map
builder. Its solver pins each square to floor or wall, so a hole in its checker alone would show no wrong tiles either.
Most `tiled-` cases plant a hole in the checker and a solver bug that slips through it.

The names that start with `map-` are bugs in the map builder. Its solver seldom errs, so a hole in the checker alone
would show no wrong map. Most of these plant both: a hole, and a bug in the solver that slips through it.
"""
import pathlib
import re
import shutil
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent.parent
COPY = HERE.parent / (HERE.name + "-bugs")
ROOM_PROGRAMS = ["check_room", "list_floor", "build_room"]
MAP_PROGRAMS = ["build_layout"]
TILED_PROGRAMS = ["build_tiled"]
BUILDER = "builder/src/lib.rt"
LIB = "rooms/src/lib.rt"
MEANING = "rooms/specs/Meaning.antt"
MAPS = "layouts/src/lib.rt"
MAP_MEANING = "layouts/specs/Meaning.antt"
MAP_BUILDER = "layout_builder/src/lib.rt"
TILED = "tiled/src/lib.rt"
TILED_MEANING = "tiled/specs/Meaning.antt"
TILED_BUILDER = "tiled_builder/src/lib.rt"

# Bugs in the map solver. With the checker whole, each of them can only lose maps.
LOSES_HALLWAY = (MAP_BUILDER, "    for hall in halls.iter() {\n        for part in hall.parts.iter() {\n            fill(",
    "    halls.pop();\n    for hall in halls.iter() {\n        for part in hall.parts.iter() {\n            fill(")
OVERLAPS = (MAP_BUILDER, "    if !is_clear(plan, &room.area, clearance(plan, 2), new, new) {\n        return None;\n    }\n", "")
IGNORES_LIMIT = (MAP_BUILDER,
    "if width > limit.width || height > limit.height || product > limit.product || size > MOST_SQUARES {",
    "if size > MOST_SQUARES {")

GOES_LONG = (MAP_BUILDER, "    if on_foot(order) && length.wrapping_add(aside) > layouts::longest_hallway(order) {\n"
    "        return None;\n    }\n", "    let _ = aside;\n")
NO_CLEARANCE = "ANY_WALL"
BRUSHES_PAST = (MAP_BUILDER, "is_clear(plan, part, clearance(plan, 1), a, b)", f"is_clear(plan, part, {NO_CLEARANCE}, a, b)")
GOES_THIN = (MAP_BUILDER, "                wall = order.wall;\n", "                wall = ANY_WALL;\n")

# Bugs in the tiles' solver. With the checker whole, each of them can only lose tiled maps.
PIN = "            pin_as(room, &mut wave, Place { x, y }, is_floor);\n"
NEVER_FITS = (BUILDER, "if wave.may_be(next, kind) && !some_option_fits(room, wave, at, side, kind) {",
    "if wave.may_be(next, kind) && !some_option_fits(room, wave, at, side, kind) && kind == usize::MAX {")
FLOOR_UNPINNED = (BUILDER, PIN, "            if !is_floor {\n                pin_as(room, &mut wave, Place { x, y }, false);\n            }\n")
WALL_UNPINNED = (BUILDER, PIN, "            if is_floor {\n                pin_as(room, &mut wave, Place { x, y }, true);\n            }\n")
COMPARE = "if rooms::can_stand(grid, Place { x, y }) != layouts::is_floor(map, Place { x, y }) {"

# Name, what it is, whether the proved build should pass, and the edits.
CASES = [
    ("control", "no bug: two tests in the other order", True, [(LIB,
        "place.x >= room.width || place.y >= room.height", "place.y >= room.height || place.x >= room.width")]),
    ("skipped-edge", "the last column's edges to the row below are never compared", False, [(LIB,
        "while x < room.width {\n            if !fits_at", "while x + 1 < room.width {\n            if !fits_at")]),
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
    ("list-misses-row", "REACHABLE: the last row is never listed", False, [(LIB,
        "    let mut places = Vec::new();\n    let mut y = 0;\n    while y < room.height {",
        "    let mut places = Vec::new();\n    let mut y = 0;\n    while y + 1 < room.height {")]),
    ("list-all-floor", "REACHABLE: lists sealed-off floor too", False, [(LIB,
        "            if seen[y * room.width + x] {", "            if can_stand(room, Place { x, y }) {")]),
    ("list-twice", "REACHABLE: lists each place twice", False, [(LIB,
        "                places.push(Place { x, y });\n",
        "                places.push(Place { x, y });\n                places.push(Place { x, y });\n")]),
    ("list-swapped", "REACHABLE: swaps column and row", False, [(LIB,
        "                places.push(Place { x, y });", "                places.push(Place { x: y, y: x });")]),
    ("list-unchecked", "REACHABLE: the program lists floor for any room, valid or not", False, [("list_floor/src/main.rt",
        "    if !rooms::is_valid(&room) {\n        eprintln!(\"not valid\");\n        return 1;\n    }\n", "")]),
    # A real bug that no contract covers, so the proof can't see it.
    ("misread-text", "OUTSIDE THE CONTRACT: the text reader takes a tile's labels in the wrong order", True, [
        ("room_text/src/lib.rt", "Tile { top, right, bottom, left, walkable, weight }",
            "Tile { top, right: left, bottom, left: right, walkable, weight }")]),
    ("build-unchecked", "BUILDER: gives the first room, valid or not", False, [(BUILDER,
        "if rooms::is_valid(&room) {", "if true {")]),
    ("build-turned", "BUILDER: swaps width and height", False, [(BUILDER,
        "        width: order.width,\n        height: order.height,", "        width: order.height,\n        height: order.width,")]),
    ("build-lost-entrance", "BUILDER: drops the last entrance", False, [(BUILDER,
        "    loop {\n", "    room.entrances.pop();\n    loop {\n")]),
    ("build-extra-tile", "BUILDER: slips a tile of its own into the set", False, [(BUILDER,
        "    loop {\n",
        "    room.tiles.push(Tile { top: 0, right: 0, bottom: 0, left: 0, walkable: true, weight: 1 });\n    loop {\n")]),
    ("build-endless", "BUILDER: never counts its retries", False, [(BUILDER, "        left -= 1;\n", "")]),
    ("build-zero", "BUILDER: divides by 0 when there is nothing to choose from", False, [(BUILDER,
        "        if count == 0 {\n            return 0;\n        }\n", "")]),
    ("build-overrun", "BUILDER: reads one past the end of the tile set", False, [(BUILDER,
        "    let Some(next) = room.tiles.get(kind) else {\n        return false;\n    };",
        "    let next = &room.tiles[kind.wrapping_add(1)];")]),
    ("build-wrong-side", "OUTSIDE THE CONTRACT: the solver compares top with top", True, [(BUILDER,
        "0 => tile.top == next.bottom", "0 => tile.top == next.top")]),
    ("build-same-room", "OUTSIDE THE CONTRACT: ignores the seed", True, [(BUILDER,
        "Dice { state: order.seed }", "Dice { state: 1 }")]),
    ("build-never", "OUTSIDE THE CONTRACT: the solver always gives up", True, [(BUILDER,
        "    read_out(wave)\n", "    let _ = read_out(wave);\n    None\n")]),
    # Not bugs in the code: changes to what is promised.
    ("build-forgets", "BUILDER, SPEC: drops an entrance, and the promise no longer speaks of them", True, [
        (BUILDER, "    loop {\n", "    room.entrances.pop();\n    loop {\n"),
        ("builder/specs/Lib.antt", "\n    × (room.entrances ≡ order.entrances)", "")]),
    ("one-way", "SPEC: promises only that a yes is right", True, [(LIB,
        "ensures { result ≡ true ↔ specs.Valid room.now }", "ensures { result ≡ true → specs.Valid room.now }")]),
    ("one-way-no", "SPEC: the same promise, and the code always says no", True, [
        (LIB, "ensures { result ≡ true ↔ specs.Valid room.now }", "ensures { result ≡ true → specs.Valid room.now }"),
        (LIB, "is_well_formed(room) && fits(room) && is_connected(room)", "false")]),
    ("no-fit-anywhere", "SPEC: both the code and the meaning forget the edges", True, [
        (MEANING, "Valid room = WellFormed room × Fits room × Connected room",
            "Valid room = WellFormed room × Connected room"),
        (LIB, "is_well_formed(room) && fits(room) && is_connected(room)", "is_well_formed(room) && is_connected(room)"),
        # The proof of `reachable` takes a part of `Valid` by its place.
        ("rooms/proofs/Lib.antt", "known.requires.valid.2 in", "known.requires.valid.1 in")]),
    ("meaning-only", "SPEC: only the meaning forgets the edges, and the code still checks them", False, [
        (MEANING, "Valid room = WellFormed room × Fits room × Connected room",
            "Valid room = WellFormed room × Connected room")]),
    ("meaning-diagonal", "SPEC: the meaning allows a corner step, and the code doesn't", False, [(MEANING,
        "((b.x ≡ a.x + 1) ⊎ (a.x ≡ b.x + 1)))\n", "((b.x ≡ a.x + 1) ⊎ (a.x ≡ b.x + 1)))\n"
        "    ⊎ ((b.x ≡ a.x + 1) × (b.y ≡ a.y + 1))\n")]),
    ("map-control", "MAP: no bug: two tests in the other order", True, [(MAPS,
        "from.x >= map.width || from.y >= map.height", "from.y >= map.height || from.x >= map.width")]),
    ("map-unchecked", "MAP: gives any map that the solver makes, and the solver loses a hallway", False, [LOSES_HALLWAY,
        (MAP_BUILDER, "if layouts::is_as_ordered(order, &map) {", "if true {")]),
    ("map-cut-off", "MAP, PROMISE 1: nobody looks for a step nearer home, and the solver loses a hallway", False, [
        LOSES_HALLWAY, (MAPS, " && !has_nearer(map, &steps, at) {", " && has_nearer(map, &steps, at) && false {")]),
    ("map-circle", "MAP, PROMISE 1: a step may lead from a square that is no nearer home", False, [LOSES_HALLWAY, (MAPS,
        "steps[here] < steps[there]", "steps[here] <= steps[there]")]),
    ("map-corner-step", "MAP, PROMISE 1: a step may cut a corner", False, [(MAPS,
        "Place { x: to.x + 1, y: to.y }, to)", "Place { x: to.x + 1, y: to.y + 1 }, to)")]),
    ("map-one-way", "MAP, PROMISE 1: a door may lead to a door that leads elsewhere", False, [
        (MAPS, "                    if back != i {\n                        return false;\n                    }\n", "                    let _ = back;\n"),
        (MAP_BUILDER, "area: area_b, leads_to: Some(one)", "area: area_b, leads_to: Some(other)")]),
    ("map-stray-hallway", "MAP, PROMISE 1: rooms joined by doors get hallways too", False, [
        (MAPS, "Join::Doors => map.halls.len() == 0,", "Join::Doors => true,"),
        (MAP_BUILDER, "    for way in ways_out.iter() {", "    if halls.len() == 0 && !plan.links.is_empty() {\n"
            "        halls.push(Hall { from: 0, to: 1, parts: Vec::new() });\n    }\n    for way in ways_out.iter() {")]),
    ("map-overlap", "MAP, PROMISE 2: the last earlier room is never compared, and the solver lets rooms overlap", False, [
        OVERLAPS, (MAPS, "    while j < i {\n        if !are_apart(", "    while j + 1 < i {\n        if !are_apart(")]),
    ("map-touch", "MAP, PROMISE 2: rooms may stand wall to wall with no wall", False, [
        (MAPS, "    size < next - start\n", "    size <= next - start\n"),
        (MAP_BUILDER, "is_clear(plan, &room.area, clearance(plan, 2), new, new)", f"is_clear(plan, &room.area, {NO_CLEARANCE}, new, new)")]),
    ("map-no-margin", "MAP, PROMISE 3: forgets the margins of the size limit", False, [IGNORES_LIMIT,
        (MAPS, "wide.checked_mul(high)", "map.width.checked_mul(map.height)")]),
    ("map-wrapped-limit", "MAP, PROMISE 3: the margins may wrap around", False, [IGNORES_LIMIT,
        (MAPS, "let Some(wide) = map.width.checked_add(limit.add_width) else {\n        return false;\n    };",
            "let wide = map.width.wrapping_add(limit.add_width);"),
        (MAPS, "let Some(high) = map.height.checked_add(limit.add_height) else {\n        return false;\n    };",
            "let high = map.height.wrapping_add(limit.add_height);"),
        (MAP_BUILDER, "width.checked_add(limit.add_width)?.checked_mul(height.checked_add(limit.add_height)?)?",
            "width.wrapping_mul(height)")]),
    ("map-lost-room", "MAP, PROMISE 4: one room too few is fine", False, [
        (MAPS, "    if map.rooms.len() != count {", "    if map.rooms.len() > count {"),
        (MAP_BUILDER, "    for _ in 0..order.sides {", "    for _ in 1..order.sides {")]),
    ("map-same-ends", "MAP, PROMISE 4: the boss may be in the first room", False, [
        (MAPS, "    if map.start == map.end && map.rooms.len() != 1 {\n        return false;\n    }\n", ""),
        (MAP_BUILDER, "    finish(order, plan, start, last, &route)\n", "    finish(order, plan, if walks_through(order) { start } else { last }, last, &route)\n")]),
    ("map-wrong-ending", "MAP, PROMISE 4: a boss where an exit was ordered", False, [
        (MAPS, "    is_same_ending(map.ending, order.ending)\n", "    true\n"),
        (MAP_BUILDER, "ending: order.ending,", "ending: Ending::Boss,")]),
    ("map-long-hallway", "MAP, PROMISE 5: no step count is compared with the limit, and the solver ignores it", False, [
        GOES_LONG, (MAPS, "if here >= longest || at.x", "if at.x")]),
    ("map-one-step-more", "MAP, PROMISE 5: a hallway may be one step longer than ordered, in the checker and the solver", False, [
        (MAPS, "if here >= longest || at.x", "if here > longest || at.x"),
        (MAP_BUILDER, "> layouts::longest_hallway(order) {", "> layouts::longest_hallway(order).wrapping_add(1) {")]),
    ("map-default-long", "MAP, PROMISE 5, DEFAULT: without a number the limit is 40, and not 12", False, [
        (MAPS, "if twice > 12 { twice } else { 12 }", "if twice > 40 { twice } else { 40 }")]),
    ("map-default-gap", "MAP, PROMISE 5, DEFAULT: takes four times the longest gap, and not twice", False, [
        (MAPS, "order.gap.most.saturating_mul(2)", "order.gap.most.saturating_mul(4)")]),
    ("map-shortcut", "MAP, PROMISE 5: the walk along a hallway may leave it", False, [
        (MAPS, "    if !in_some(&hall.parts, next) {\n        return false;\n    }\n", "")]),
    ("map-hallway-circle", "MAP, PROMISE 5: the walk along a hallway may go in a circle", False, [
        (MAPS, "Some(number) => number < here,", "Some(number) => number <= here,")]),
    ("map-dead-end", "MAP, PROMISE 6: nobody asks if a hallway reaches its second room, and the solver cuts loops short", False, [
        (MAPS, "\n        && all_lead_into(map, hall, &map.rooms[hall.to], ahead, longest)", ""),
        (MAP_BUILDER, "    let passage = join_up(order, dice, a, b, flat)?;\n",
            "    let mut passage = join_up(order, dice, a, b, flat)?;\n    passage.parts.pop();\n")]),
    ("map-cuts-in", "MAP, PROMISE 6: nobody asks if a hallway cuts into a room, and the solver lets rooms overlap", False, [
        OVERLAPS, (MAPS, "        && hallways_keep_off(map)\n", "")]),
    ("map-brushes-past", "MAP, PROMISE 6: a hallway may touch a room that it doesn't join", False, [BRUSHES_PAST,
        (MAPS, "i == hall.to || all_are_apart(", "i == hall.to || all_are_outside(")]),
    ("map-hallways-touch", "MAP, PROMISE 6: two hallways may touch", False, [BRUSHES_PAST,
        (MAPS, "\n        && hallways_are_apart(map)", "")]),
    ("map-thin-wall", "MAP, PROMISE 7: nobody asks how thick the walls are, and the solver doesn't care", False, [GOES_THIN,
        (MAPS, "\n        && walls_are_thick(order.join, order.wall, map)", "")]),
    ("map-thin-by-one", "MAP, PROMISE 7: a wall may be one square thinner than ordered", False, [GOES_THIN,
        (MAPS, "if reach < size - at { at + reach + 1 }", "if reach < size - at { at + reach }")]),
    ("map-thin-corner", "MAP, PROMISE 7: nobody looks at walls that are thin at a corner", False, [GOES_THIN,
        (MAPS, "    if at.x == to.x && at.y == to.y {\n", "    if (at.x == to.x) == (at.y == to.y) {\n")]),
    ("map-wall-turned", "MAP, PROMISE 7: takes the thickness across for that down, and the other way round", False, [GOES_THIN,
        (MAPS, "end_of_view(at.x, wall.across, map.width)", "end_of_view(at.x, wall.down, map.width)"),
        (MAPS, "end_of_view(at.y, wall.down, map.height)", "end_of_view(at.y, wall.across, map.height)")]),
    ("map-wall-detour", "MAP, PROMISE 7: the way round a wall may be a detour", False, [GOES_THIN,
        (MAPS, "if at.y < to.y && is_open(", "if is_open(")]),
    ("map-wall-doors", "MAP, PROMISE 7: where doors join the rooms, nobody looks at walls", False, [GOES_THIN,
        (MAPS, "Join::Doors => rooms_are_thick(map, wall),", "Join::Doors => true,")]),
    ("map-start-rule", "MAP, START RULE: compares no room, and the solver starts in the first that it placed", False, [
        (MAPS, "Ending::Exit => is_farthest_back(order.heading, map, map.start),", "Ending::Exit => true,"),
        (MAP_BUILDER, "let start = if walks_through(order) { farthest_back(&plan, order.heading, last) } else { 0 };",
            "let start = 0;")]),
    ("map-start-turned", "MAP, START RULE: takes north for south", False, [
        (MAPS, "Side::South => one.y <= other.y,", "Side::South => ends_by(other.y, other.height, one.y, one.height),")]),
    ("map-wrong-list", "MAP: the list of floor is never compared, and the solver leaves out cut corners", False, [
        (MAPS, "if map.floor[y * map.width + x] != is_floor(map, Place { x, y }) {",
            "if map.floor[y * map.width + x] != is_floor(map, Place { x, y }) && false {"),
        (MAP_BUILDER, "fill(&mut floor, width, height, cut, false);", "fill(&mut floor, width, height, cut, true);")]),
    ("map-endless", "MAP, PROMISE 5: never counts its retries", False, [(MAP_BUILDER, "        left -= 1;\n", "")]),
    ("map-zero", "MAP, PROMISE 5: divides by 0 where there are no rooms", False, [(MAP_BUILDER,
        "        if count == 0 {\n            return false;\n        }\n", "")]),
    ("map-overrun", "MAP, PROMISE 5: reads a list with nothing to show that the place is on it", False, [(MAP_BUILDER,
        "    let b = plan.rooms.get(j)?;", "    let b = &plan.rooms[j];")]),
    # The checker has the last word: bugs in the solver alone pass, and only lose maps.
    ("map-solver-hallway", "OUTSIDE THE CONTRACT: the solver loses a hallway, with the checker whole", True, [LOSES_HALLWAY]),
    ("map-solver-overlap", "OUTSIDE THE CONTRACT: the solver lets rooms overlap, with the checker whole", True, [OVERLAPS]),
    ("map-solver-long", "OUTSIDE THE CONTRACT: the solver ignores the longest hallway, with the checker whole", True, [GOES_LONG]),
    ("map-default-short", "OUTSIDE THE CONTRACT: without a number the limit is 9, and not 12", True, [
        (MAPS, "if twice > 12 { twice } else { 12 }", "if twice > 9 { twice } else { 9 }")]),
    ("map-solver-thin", "OUTSIDE THE CONTRACT: the solver ignores the thinnest wall, with the checker whole", True, [GOES_THIN]),
    ("map-solver-limit", "OUTSIDE THE CONTRACT: the solver ignores the limit, with the checker whole", True, [IGNORES_LIMIT]),
    ("map-never", "OUTSIDE THE CONTRACT: the solver always gives up", True, [(MAP_BUILDER,
        "    finish(order, plan, start, last, &route)\n}", "    let _ = finish(order, plan, start, last, &route);\n    None\n}")]),
    ("map-same-map", "OUTSIDE THE CONTRACT: ignores the seed", True, [(MAP_BUILDER,
        "Dice { state: order.seed }", "Dice { state: 1 }")]),
    ("map-misprint", "OUTSIDE THE CONTRACT: prints the start's job on the end", True, [("layout_text/src/lib.rt",
        "    if i == map.start {", "    if i == map.end {")]),
    # A change to what is promised.
    ("map-forgets-touch", "MAP, SPEC: both the code and the meaning let rooms touch", True, [
        (MAPS, "if !are_apart(&map.rooms[i].area,", "if !are_outside(&map.rooms[i].area,"),
        (MAP_BUILDER, "is_clear(plan, &room.area, clearance(plan, 2), new, new)", f"is_clear(plan, &room.area, {NO_CLEARANCE}, new, new)"),
        (MAP_MEANING, "→ InRoom one a → InRoom other b → (a ≡ b) ⊎ Beside a b → i ≡ j", "→ InRoom one a → InRoom other b → a ≡ b → i ≡ j"),
        ("layouts/specs/Checks.antt", "    → Apart one.area other.area\n", "    → Outside one.area other.area\n"),
        ("layouts/proofs/Invariants.antt", "→ Apart one.area other.area;", "→ Outside one.area other.area;"),
        ("layouts/proofs/Items.antt", "use AllInside, Apart, ApartFromEarlier, Inside\n", "use AllInside, Apart, ApartFromEarlier, Inside, Outside\n"),
        ("layouts/proofs/Items.antt", "pub all_apart : ", "not_same : (one other : Area) (a b : Place) → Outside one other → InArea one a → InArea other b → ¬ (a ≡ b)\n"
            "not_same one other a b outside in_a in_b same =\n"
            "    let x : a.x ≡ b.x = ap (λ at. at.x) same in\n"
            "    let y : a.y ≡ b.y = ap (λ at. at.y) same in\n"
            "    omega only (outside, in_a, in_b, x, y)\n\npub all_apart : "),
        ("layouts/proofs/Items.antt", "not_near one.area other.area a b apart in_a.0", "not_same one.area other.area a b apart in_a.0"),
        ("layouts/proofs/Items.antt", "not_near one.area other.area a b (omega only apart)", "not_same one.area other.area a b (omega only apart)")]),
    ("map-meaning-only", "MAP, SPEC: the meaning wants a map under the limit, and the code allows one right at it", False, [
        (MAP_MEANING, "(map.height + limit.add_height) ≤ limit.product)", "(map.height + limit.add_height) < limit.product)")]),
    ("map-meaning-wall", "MAP, SPEC: the meaning wants walls one thicker than the code does", False, [
        (MAP_MEANING, "→ Columns a b ≤ wall.across →", "→ Columns a b ≤ wall.across + 1 →")]),
    ("map-meaning-default", "MAP, SPEC: the meaning's limit without a number is 11, and the code's is 12", False, [
        (MAP_MEANING, "(max 12 (2", "(max 11 (2")]),
    ("tiled-control", "no bug: compares floor with tile, and not tile with floor", True, [(TILED, COMPARE,
        "if layouts::is_floor(map, Place { x, y }) != rooms::can_stand(grid, Place { x, y }) {")]),
    ("tiled-no-fit", "TILES FIT: nobody asks if the tiles fit, and the solver lets any tile stand beside any other", False, [
        (TILED, "        && rooms::fits(&tiled.grid)\n", ""), NEVER_FITS]),
    ("tiled-floor-as-wall", "FLOOR: a floor square may have a wall tile, and the solver leaves floor unpinned", False, [
        (TILED, COMPARE, "if rooms::can_stand(grid, Place { x, y }) && !layouts::is_floor(map, Place { x, y }) {"),
        FLOOR_UNPINNED]),
    ("tiled-wall-as-floor", "FLOOR: a wall square may have a floor tile, and the solver leaves walls unpinned", False, [
        (TILED, COMPARE, "if layouts::is_floor(map, Place { x, y }) && !rooms::can_stand(grid, Place { x, y }) {"),
        WALL_UNPINNED]),
    ("tiled-last-column", "FLOOR: the last column is never compared, and the solver leaves floor unpinned", False, [
        (TILED, "        while x < map.width {\n            if rooms::can_stand",
            "        while x + 1 < map.width {\n            if rooms::can_stand"), FLOOR_UNPINNED]),
    ("tiled-unchecked", "BUILDER: gives the first tiles, right or not, and the solver lets any tile stand beside any other",
        False, [(TILED_BUILDER, "if tiled::is_tiled(order, &tiled) {", "if true {"), NEVER_FITS]),
    ("tiled-short-grid", "ONE TILE EACH: nobody compares the heights of the tiles and the map", False, [
        (TILED, "        && tiled.grid.height == tiled.map.height\n", "")]),
    ("tiled-no-walk", "WALK: nobody says that one can walk on the tiles", False, [
        (TILED, "        && walks_on_tiles(order, &tiled.map, &tiled.grid)\n", "")]),
    ("tiled-endless", "BUILDER: never counts its retries", False, [(TILED_BUILDER, "        left -= 1;\n", "")]),
    ("tiled-solver-fit", "OUTSIDE THE CONTRACT: the solver lets any tile stand beside any other, with the checker whole",
        True, [NEVER_FITS]),
    ("tiled-solver-floor", "OUTSIDE THE CONTRACT: the solver leaves floor unpinned, with the checker whole", True,
        [FLOOR_UNPINNED]),
    ("tiled-same-tiles", "OUTSIDE THE CONTRACT: the tiles ignore the seed", True, [(TILED_BUILDER,
        "Dice { state: order.seed }", "Dice { state: 1 }")]),
    # Changes to what is promised.
    ("tiled-meaning-only", "SPEC: the meaning asks about one column past the map, and the code doesn't", False, [
        (TILED_MEANING, "use ◌<◌, ◌↔◌", "use ◌+◌, ◌<◌, ◌↔◌"),
        (TILED_MEANING, "(at : Place) → at.x < map.width → at.y", "(at : Place) → at.x < map.width + 1 → at.y")]),
    ("tiled-forgets-walk", "SPEC: both the code and the meaning forget walking on the tiles", True, [
        (TILED, "        && walks_on_tiles(order, &tiled.map, &tiled.grid)\n", ""),
        (TILED_MEANING, "    × StandsOnFloor tiled.map tiled.grid\n    -- 5. One can walk on the tiles from each tile that one "
            "can stand on to each other one.\n    × WalksOnTiles tiled.map tiled.grid", "    × StandsOnFloor tiled.map tiled.grid")]),
]


def bazel(*targets):
    run = subprocess.run(["bazel", "build", "--noshow_progress", *targets], cwd=COPY, capture_output=True, text=True)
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
        programs = MAP_PROGRAMS if name.startswith("map-") else ROOM_PROGRAMS
        if name.startswith("tiled-"):
            programs = MAP_PROGRAMS + TILED_PROGRAMS
        COPY.mkdir(exist_ok=True)
        for old in COPY.iterdir():
            if not old.name.startswith("bazel-"):
                shutil.rmtree(old) if old.is_dir() else old.unlink()
        shutil.copytree(HERE, COPY, dirs_exist_ok=True, ignore=shutil.ignore_patterns("bazel-*", ".git"))
        for path, before, after in edits:
            text = (COPY / path).read_text()
            assert text.count(before) == 1, f"{name}: {path} has {text.count(before)} of: {before}"
            (COPY / path).write_text(text.replace(before, after))
        code, log = bazel(*["//" + program for program in programs])
        surprises += (code == 0) != should_pass
        print(f"\n== {name}: {what}\nproved build: exit {code}, {'PASSES' if code == 0 else 'REFUSED'}"
            + ("" if (code == 0) == should_pass else "  <-- not what was expected"))
        for line in what_failed(log) if code else []:
            print("  " + line)
        # The same source with no proofs. Only this copy ever says `proved = False`.
        for program in programs:
            rule = COPY / program / "BUILD.bazel"
            rule.write_text(rule.read_text().replace("    deps = [", "    proved = False,\n    deps = [", 1))
        code, log = bazel(*["//" + program for program in programs])
        if code:
            print("unproved build: exit", code, *what_failed(log))
            continue
        tool = ["compare.py"]
        if name.startswith("build-"):
            tool = ["measure.py", "20"]
        elif name.startswith("map-"):
            tool = ["measure_layouts.py", "20"]
        elif name.startswith("tiled-"):
            tool = ["measure_tiled.py", "20", "examples/tiles/sides.tiles"]
        run = subprocess.run([sys.executable, COPY / "tools" / tool[0], *tool[1:]], cwd=COPY, capture_output=True, text=True)
        lines = (run.stdout + run.stderr).strip().splitlines()
        # A wrong map comes with its order and its JSON, which would fill the page.
        if lines and lines[0].startswith("WRONG"):
            lines = lines[:1]
        if tool[0] != "compare.py":
            lines = [line for line in lines if not line.startswith(("tile", "row", "|---"))][:24]
        print(f"unproved, {tool[0]} says: " + "\n    ".join(lines), flush=True)
    print(f"\n{surprises} surprises")
    return 1 if surprises else 0


if __name__ == "__main__":
    sys.exit(main())
