#!/usr/bin/env python3
"""Runs build_layout on many seeds of each example order, checks each map in Python, and prints how it went.

    python3 tools/measure_layouts.py [SEEDS] [ORDER..]

Run it after `bazel build //build_layout`. It exits with 1 if a map is wrong, or if a second run of a seed differs.
The check shares no code with the Rattle one. It works on sets of squares, square by square, so it is slow.
"""
import collections
import json
import pathlib
import re
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent.parent
PROGRAM = HERE / "bazel-bin/build_layout/build_layout"
EXAMPLES = [HERE / f"examples/layouts/{name}.order" for name in ("mine-north", "mine-east", "dungeon", "separate")]
AHEAD = {"north": (0, -1), "east": (1, 0), "south": (0, 1), "west": (-1, 0)}


# What build_layout takes for a line that the order leaves out.
PLAIN = {"path": [5], "sides": [3], "room_width": [6, 11], "room_height": [5, 8], "hallway": [2], "gap": [3, 7],
    "loops": [0], "corners": [0], "heading": ["east"], "join": ["hallways"], "ending": ["exit"],
    "wall": [0, 0], "most_product": [2**20, 0, 0], "most_size": [1024, 1024]}


def parse(text):
    order = dict(PLAIN)
    for line in text.splitlines():
        word, *rest = line.split() or ["#"]
        if word != "#":
            order[word] = [int(each) if each.isdigit() else each for each in rest]
    # An order that gives no longest hallway gets 12, or twice its longest gap if that is more.
    order.setdefault("longest_hallway", [max(12, 2 * order["gap"][1])])
    return order


def squares(area):
    return {(area["x"] + i, area["y"] + j) for i in range(area["width"]) for j in range(area["height"])}


def beside(square):
    x, y = square
    return [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)]


def grown(cells):
    """The squares and those beside them."""
    return cells | {each for square in cells for each in beside(square)}


def reached(floor, doors, start):
    """Each square that one can get to on foot, and through doors that lead to doors."""
    through = collections.defaultdict(set)
    for door in doors:
        if door["leads_to"] is not None:
            for square in squares(door):
                through[square] |= squares(doors[door["leads_to"]])
    seen, waiting = {start}, collections.deque([start])
    while waiting:
        at = waiting.popleft()
        for after in [*beside(at), *through[at]]:
            if after in floor and after not in seen:
                seen.add(after)
                waiting.append(after)
    return seen


def steps_into(hall, room):
    """For each square of a hallway that leads to the room, the fewest steps into it with no other room on the way."""
    steps = {square: 1 for square in hall & grown(room)}
    waiting = collections.deque(steps)
    while waiting:
        at = waiting.popleft()
        for after in beside(at):
            if after in hall and after not in steps:
                steps[after] = steps[at] + 1
                waiting.append(after)
    return steps


def hallway_length(made, hall):
    """The most steps from any square of it into either of its rooms, or None if some square leads to only one."""
    cells = set().union(*map(squares, hall["parts"]))
    longest = 0
    for i in (hall["from"], hall["to"]):
        room = squares(made["rooms"][i]) - set().union(*map(squares, made["rooms"][i]["cuts"]))
        steps = steps_into(cells, room)
        if not cells or set(steps) != cells:
            return None
        longest = max(longest, *steps.values())
    return longest


def broken_hallway(order, made, rooms, halls):
    """What is wrong with a hallway by the promises that are proved, or None."""
    for hall, cells in zip(made["hallways"], halls):
        ends = {hall["from"], hall["to"]}
        if any(cells & room for room in rooms):
            return "a hallway cuts into a room"
        if any(grown(cells) & room for i, room in enumerate(rooms) if i not in ends):
            return "a hallway touches a room that it doesn't join"
        length = hallway_length(made, hall)
        if length is None or len(ends) != 2:
            return "a hallway doesn't reach two rooms"
        if length > order["longest_hallway"][0]:
            return "a hallway is longer than ordered"
    for i, one in enumerate(halls):
        if any(grown(one) & other for other in halls[:i]):
            return "two hallways touch"
    return None


def thin_wall(cells, across, down):
    """Two floor squares that are close, with no way between them but a detour. None if there are none."""
    for x, y in cells:
        for turn in (1, -1):
            straight = {(0, 0)}
            for j in range(down + 1):
                for i in range(across + 1):
                    if (i or j) and (x + turn * i, y + j) in cells:
                        if (i - 1, j) not in straight and (i, j - 1) not in straight:
                            return (x, y), (x + turn * i, y + j)
                        straight.add((i, j))
    return None


def short_run(cells, across, down):
    """Whether fewer wall squares than that lie between two floor squares of one row or column."""
    for turned, least in ((False, across), (True, down)):
        lines = collections.defaultdict(list)
        for x, y in cells:
            lines[x if turned else y].append(y if turned else x)
        for line in lines.values():
            line.sort()
            if any(1 < after - before <= least for before, after in zip(line, line[1:])):
                return True
    return False


def hard_to_draw(cells):
    """A wall square with no simple look, if the wall squares just above floor show bricks: one with floor or bricks on
    two opposite sides, or on one side and at a far corner, or at two corners and no side. `wall 2 3` is for this."""
    opened = cells | {(x, y - 1) for x, y in cells}
    for x, y in grown(grown(opened)) - opened:
        north, east, south, west = [(x + i, y + j) in opened for i, j in ((0, -1), (1, 0), (0, 1), (-1, 0))]
        ne, se, sw, nw = [(x + i, y + j) in opened for i, j in ((1, -1), (1, 1), (-1, 1), (-1, -1))]
        # A corner counts only if no open side leads to it.
        corners = sum([ne and not (north or east), se and not (south or east), sw and not (south or west),
            nw and not (north or west)])
        if north and south or east and west or corners > 1 or corners and (north or east or south or west):
            return x, y
    return None


def broken_wall(order, made, rooms, halls):
    """What is wrong with a wall. Where doors join the rooms, only the walls within one room and its doors count."""
    across, down = order["wall"]
    if made["join"] == "doors":
        spaces = [room.union(*(squares(door) for door in made["doors"] if door["room"] == i)) for i, room in enumerate(rooms)]
    else:
        spaces = [set().union(*rooms, *halls, *map(squares, made["doors"]))]
    for cells in spaces:
        if thin_wall(cells, across, down) or short_run(cells, across, down):
            return "a wall is thinner than ordered"
        if across >= 2 and down >= 3 and hard_to_draw(cells):
            return "a wall is hard to draw"
    return None


def broken_promise(order, made):
    """What is wrong with the map by the promises that are proved, or None."""
    width, height, rows = made["width"], made["height"], made["floor"]
    if len(rows) != height or any(len(row) != width or set(row) - {".", "#"} for row in rows):
        return "the floor has another size"
    listed = {(x, y) for y, row in enumerate(rows) for x, square in enumerate(row) if square == "."}
    rooms = [squares(room) - set().union(*map(squares, room["cuts"])) for room in made["rooms"]]
    halls = [set().union(*map(squares, hall["parts"])) for hall in made["hallways"]]
    doors = made["doors"]
    if listed != set().union(*rooms, *halls, *map(squares, doors)):
        return "the floor isn't that of the rooms, hallways and doors"
    if not all(rooms):
        return "a room has no floor"
    for i, one in enumerate(rooms):
        for other in rooms[:i]:
            if grown(one) & other:
                return "two rooms overlap or touch"
    start = min(rooms[made["start"]])
    if reached(listed, doors, start) != listed:
        return "one can't get everywhere from the start"
    if any(door["leads_to"] is not None and doors[door["leads_to"]]["leads_to"] != i for i, door in enumerate(doors)):
        return "a door doesn't lead back"
    join = order["join"][0]
    if join != made["join"] or (join != "hallways" and halls):
        return "hallways that nobody ordered"
    if join != "doors" and any(door["leads_to"] is not None for door in doors):
        return "doors that nobody ordered"
    product, add_width, add_height = (order["most_product"] + [0, 0])[:3]
    if (width + add_width) * (height + add_height) > product:
        return "over the size limit"
    if width > order["most_size"][0] or height > order["most_size"][1]:
        return "over the size limit"
    if len(rooms) != order["path"][0] + order["sides"][0]:
        return "the wrong number of rooms"
    ending = order["ending"][0]
    jobs = collections.Counter(job for room in made["rooms"] for job in room["jobs"])
    if jobs["start"] != 1 or jobs[ending] != 1 or jobs["boss"] + jobs["exit"] != 1:
        return "not one start and one end"
    if "start" not in made["rooms"][made["start"]]["jobs"] or ending not in made["rooms"][made["end"]]["jobs"]:
        return "start or end name another room"
    if made["start"] == made["end"] and len(rooms) != 1:
        return "the start is the end"
    if ending == "exit":
        dx, dy = AHEAD[order["heading"][0]]
        back = [min(x * dx + y * dy for x, y in room) for room in rooms]
        if back[made["start"]] != min(back):
            return "a room is farther back than the start"
    return broken_hallway(order, made, rooms, halls) or broken_wall(order, made, rooms, halls)


def broken_wish(order, made):
    """What is wrong by the rest of the order, which nothing proves, or None."""
    rooms = [squares(room) - set().union(*map(squares, room["cuts"])) for room in made["rooms"]]
    halls = [set().union(*map(squares, hall["parts"])) for hall in made["hallways"]]
    doors = made["doors"]
    count, breadth = len(rooms), order["hallway"][0]
    for room in made["rooms"]:
        for side in ("width", "height"):
            least, most = order[f"room_{side}"]
            if not least <= room[side] <= most:
                return f"a room's {side} isn't as ordered"
    pairs = [(hall["from"], hall["to"]) for hall in made["hallways"]]
    pairs += [(door["room"], doors[door["leads_to"]]["room"]) for i, door in enumerate(doors) if (door["leads_to"] or -1) > i]
    if len(pairs) != count - 1 + order["loops"][0]:
        return "the wrong number of links"
    if len({frozenset(pair) for pair in pairs}) != len(pairs):
        return "two links join the same rooms"
    for hall in made["hallways"]:
        for part in hall["parts"]:
            if part["width"] != breadth and part["height"] != breadth:
                return "a hallway has the wrong width"
    for hall, cells in zip(made["hallways"], halls):
        if len(cells) != breadth * hallway_length(made, hall):
            return "a hallway isn't as large as its length times its width"
    for door in doors:
        cells, (dx, dy) = squares(door), AHEAD[door["side"]]
        if len(cells) != breadth or not all((x - dx, y - dy) in rooms[door["room"]] for x, y in cells):
            return "a door isn't in its room's wall"
        others = set().union(*(room for i, room in enumerate(rooms) if i != door["room"]), *halls,
            *(squares(other) for other in doors if other is not door))
        if grown(cells) & others:
            return "a door touches something else"
        if door["leads_to"] is None:
            edge = {0: "west", made["width"] - 1: "east"} if dx else {0: "north", made["height"] - 1: "south"}
            floor = set().union(*rooms, *halls)
            if any((x + dx * k, y + dy * k) in floor for x, y in cells for k in range(1, 1 + len(edge) * 2000)):
                return "a way out leads to the map's own floor"
    outside = sorted(door["room"] for door in doors if door["leads_to"] is None)
    ends = [made["start"]] + [made["end"]] * (order["ending"][0] == "exit")
    if outside != sorted(ends):
        return "the wrong ways in and out"
    ahead = AHEAD[order["heading"][0]]
    for door in doors:
        if door["leads_to"] is None:
            faces = AHEAD[door["side"]]
            if faces != ahead and faces != (-ahead[0], -ahead[1]):
                return "a way out on the wrong side"
            if count > 1 and (faces == ahead) != (door["room"] == made["end"]):
                return "a way in or out on the wrong side"
    # The rooms on a shortest way from the start to the end, by the links alone.
    def away(start):
        steps, waiting = {start: 0}, collections.deque([start])
        while waiting:
            at = waiting.popleft()
            for pair in pairs:
                if at in pair:
                    after = pair[1] if pair[0] == at else pair[0]
                    if after not in steps:
                        steps[after] = steps[at] + 1
                        waiting.append(after)
        return steps
    here, there = away(made["start"]), away(made["end"])
    shortest = {i for i in range(count) if here[i] + there[i] == here[made["end"]]}
    jobs = [room["jobs"] for room in made["rooms"]]
    items = {i for i, each in enumerate(jobs) if "item" in each}
    fights = [i for i, each in enumerate(jobs) if "fight" in each]
    path = order["path"][0]
    main = set(range(count)) - items
    if len(items) != order["sides"][0] or len(main) != path or not {made["start"], made["end"]} <= main:
        return "the wrong number of rooms on the path"
    if order["loops"] == [0] and main != shortest:
        return "the rooms with no item aren't the way to the end"
    middle = main - {made["start"], made["end"]}
    if len(fights) != (1 if middle else 0) or not set(fights) <= middle:
        return "not one big fight on the path"
    if fights and len(rooms[fights[0]]) != max(len(rooms[i]) for i in middle):
        return "a larger room could have the big fight"
    return None


def build(asked):
    try:
        return subprocess.run([PROGRAM], input=asked, capture_output=True, text=True, timeout=60)
    except subprocess.TimeoutExpired:
        sys.exit(f"no answer in 60 s\n{asked}")


def checked(asked):
    """The map, or None, and how many tries were lost. It stops the program if anything is wrong."""
    run = build(asked)
    counts = re.match(r"seed \d+: (\d+) tries got stuck and (\d+) were refused", run.stderr)
    if not counts or run.returncode not in (0, 1) or (run.returncode == 1) != (run.stdout == "null\n"):
        sys.exit(f"exit {run.returncode}\n{asked}{run.stdout}{run.stderr}")
    made, order = json.loads(run.stdout), parse(asked)
    problem = made and (broken_promise(order, made) or broken_wish(order, made))
    if problem:
        sys.exit(f"WRONG: {problem}\n{asked}{run.stdout}")
    return run.stdout, made, [int(count) for count in counts.groups()]


def odd_orders():
    """Orders that no map can meet, and orders at the edge of what one can ask for."""
    hopeless = {
        "no rooms": "path 0\nsides 0\n",
        "only side rooms": "path 0\nsides 4\n",
        "a side room with no path to hang it on": "path 1\nsides 1\n",
        "more rooms than a number can count": f"path {2**64 - 1}\nsides 2\nretries 3\n",
        "a single room, and then some": "join single\npath 3\nsides 0\n",
        "too small a limit": "most_size 12 12\n",
        "a limit that its own margins break": "most_product 100 15 14\n",
        "margins that wrap around": f"most_product 1048576 {2**64 - 1} {2**64 - 1}\n",
        "rooms larger than a number can say": f"room_width {2**63} {2**64 - 1}\nretries 3\n",
        "hallways wider than the rooms": "hallway 12\nretries 3\n",
        "more loops than there are pairs": "loops 40\nretries 3\n",
        "hallways shorter than any gap": "gap 5 7\nlongest_hallway 4\n",
        "hallways of no length": "longest_hallway 0\n",
        "walls thicker than any gap": "gap 3 4\nwall 5 5\n",
        "walls thicker than a number can say": f"wall {2**64 - 1} {2**64 - 1}\nretries 3\n",
    }
    for name, asked in hopeless.items():
        _, made, _ = checked(asked)
        if made:
            sys.exit(f"{name}: got a map\n{asked}")
    fine = [f"path 1\nsides 0\njoin {join}\nending {ending}\nheading {heading}\nseed {seed}\n"
        for join in ("hallways", "doors", "single") for ending in ("exit", "boss") for heading in AHEAD for seed in range(5)]
    fine += [f"path {path}\nsides {sides}\njoin {join}\nending {ending}\nheading {heading}\nseed 7\ngap 3 9\n"
        for path, sides in ((2, 0), (2, 3), (9, 6)) for join in ("hallways", "doors") for ending in ("exit", "boss")
        for heading in AHEAD]
    # Limits that turn away many tries, so that a map which breaks one would show.
    fine += [f"{limit}\njoin {join}\ngap 3 9\nseed {seed}\n" for join in ("hallways", "doors") for seed in range(20)
        for limit in ("most_product 2000", "most_product 3400 15 14", "most_size 45 40", "most_size 1024 30")]
    fine += [f"longest_hallway {longest}\ngap 2 5\nhallway {breadth}\nloops {loops}\nseed {seed}\n" for longest in (2, 3, 5, 9)
        for breadth in (1, 2, 3) for loops in (0, 1) for seed in range(5)]
    fine += [f"wall {wall}\njoin {join}\ngap 3 9\nhallway {breadth}\nloops {loops}\ncorners 60\nseed {seed}\n"
        for wall in ("1 1", "2 3", "3 2", "0 4", "4 0", "5 5") for join in ("hallways", "doors")
        for breadth in (1, 2) for loops in (0, 1) for seed in range(5)]
    none = 0
    for asked in fine:
        _, made, _ = checked(asked)
        none += made is None
    print(f"{len(hopeless)} orders that no map can meet got none. Of {len(fine)} odd ones, {none} got none, "
        "and the rest got a right map.")


def plain_longest():
    """With no `longest_hallway`, an order gets what it would get with the number that README.md gives. Some hallway is
    exactly that long, so the limit isn't shorter either. Where doors join the rooms, the number changes nothing."""
    found = []
    for gap, longest in (("3 5", 12), ("3 7", 14), ("6 15", 30)):
        most = 0
        for seed in range(1, 101):
            asked = f"gap {gap}\nloops 2\nsides 4\nhallway 1\nseed {seed}\n"
            printed, made, _ = checked(asked)
            if printed != checked(f"{asked}longest_hallway {longest}\n")[0]:
                sys.exit(f"WRONG: without longest_hallway, gap {gap} doesn't mean {longest}\n{asked}")
            most = max([most] + [hallway_length(made, hall) for hall in made["hallways"]] if made else [most])
        if most != longest:
            sys.exit(f"WRONG: gap {gap} allows {longest} steps, but no hallway had more than {most}")
        found.append(f"{longest} for gap {gap}")
    for seed in range(1, 21):
        asked = f"join doors\nloops 1\nseed {seed}\n"
        if checked(asked)[0] != checked(f"{asked}longest_hallway 1\n")[0]:
            sys.exit(f"WRONG: longest_hallway matters where doors join the rooms\n{asked}")
        if checked(asked)[0] != checked(f"{asked}wall 0 0\n")[0]:
            sys.exit(f"WRONG: without wall, an order doesn't get what wall 0 0 gives\n{asked}")
    print(f"With no longest_hallway, it is {', '.join(found)}. It changes nothing where doors join the rooms.")


def main():
    seeds = int(sys.argv[1]) if len(sys.argv) > 1 else 1000
    orders = [pathlib.Path(each) for each in sys.argv[2:]] or EXAMPLES
    if not sys.argv[2:]:
        odd_orders()
        plain_longest()
    print(f"{seeds} seeds each, with at most 200 retries. Times are for a whole run of build_layout.\n")
    print("| Order | Gave a map | On the first try | Tries that got stuck | Tries refused | Mean retries | Most retries "
        "| Mean time | Slowest | Different maps | Mean size | Longest hallway | Mean hallway |")
    print("|" + "---|" * 13, flush=True)
    for path in orders:
        text = path.read_text()
        maps, times, lost, sizes, lengths = set(), [], [], [], []
        stuck = refused = gave = 0
        for seed in range(1, seeds + 1):
            asked = f"{text}seed {seed}\n"
            start = time.perf_counter()
            build(asked)
            times.append(time.perf_counter() - start)
            printed, made, counts = checked(asked)
            if build(asked).stdout != printed:
                sys.exit(f"{path.stem}, seed {seed}: a second run gave another answer")
            stuck, refused = stuck + counts[0], refused + counts[1]
            if made:
                gave += 1
                lost.append(sum(counts))
                sizes.append((made["width"], made["height"]))
                lengths += [hallway_length(made, hall) for hall in made["hallways"]]
                maps.add(json.dumps({**made, "seed": 0}))
        shown = max(gave, 1)
        print(f"| {path.stem} | {gave / seeds:.1%} | {lost.count(0) / seeds:.1%} | {stuck} | {refused} "
            f"| {sum(lost) / shown:.1f} | {max(lost, default=0)} | {1000 * sum(times) / seeds:.1f} ms "
            f"| {1000 * max(times):.1f} ms | {len(maps)} of {gave} "
            f"| {sum(w for w, _ in sizes) / shown:.0f} x {sum(h for _, h in sizes) / shown:.0f} "
            f"| {max(lengths, default='none')} | {sum(lengths) / max(len(lengths), 1):.1f} |", flush=True)
    print("\nEvery map passed the check in Python, and a second run of each seed printed the same text.")


if __name__ == "__main__":
    main()
