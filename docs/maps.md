[← Everyroom](../README.md)

# Maps

## What a map as ordered is

`everyroom map` turns an order into a map of rooms joined by hallways or doors. These hold for every map that it gives, and [`layouts/specs/Meaning.antt`](../layouts/specs/Meaning.antt) states each one:

1. **One can get to every room.** There is a way from each floor square to each other one, so from the start to every room and back. One walks left, right, up or down, or goes through a door and comes out of the door that it leads to. That door leads back. Rooms are joined only as ordered: by hallways, by doors, or not at all.
2. **No two rooms overlap.** They don't touch either: there is a wall between them.
3. **The map is within the size limit.** It is no wider, no higher, and no larger than ordered.
4. **The rooms are those ordered.** There are as many as ordered, with one start, and one exit or one boss. The start and the end are two rooms, unless there is only one.
5. **The start is farthest back.** On a map with an exit, no room lies farther from the exit's side than the start does. Another room may lie just as far back.
6. **The list of floor is right.** It says yes for the squares of rooms, hallways and doors, and for no others.
7. **No hallway is longer than ordered.** From any square of a hallway, one can walk into either of its two rooms in at most `longest_hallway` steps, without leaving the hallway on the way. The last step is the one into the room.
8. **A hallway touches only the two rooms it joins.** It reaches both. No square of it is in a room, or beside a square of any other room. Two hallways never touch each other either.
9. **No wall is thinner than ordered.** With `wall 2 3`, take any two floor squares that are at most 2 columns and at most 3 rows apart. One can walk from one to the other with no detour: in as many steps as there are columns and rows between them.

Where doors join the rooms there are no hallways, so 7 and 8 say nothing there, and `longest_hallway` changes nothing. `wall` then counts within each room and its own doors, such as between two doors in the same side. The squares between two rooms mean nothing.

**Why does 9 make walls thick?** If wall lies between two floor squares of one row, the way round it is a detour. So they are more than 2 columns apart, with at least 2 squares of wall between them. In a column, it's at least 3. Where two floor areas come close at a corner, 2 columns or 3 rows of wall between them are enough. The corner of one room is no thin wall, since one can walk round the inside of it with no detour.

`wall 2 3` leaves room to draw a wall with bricks on the square above each floor edge, and rock behind that. No wall square then has floor or bricks on two opposite sides, or on one side and at a far corner. The slow check tests that on every map with such an order; the proof is about 9.

**How long is a hallway?** Count the squares that one walks from one room to the other, bends included. A straight hallway across a gap of 7 squares has length 7, whether it is 1 or 3 wide. One that also shifts 5 squares to the side has length 12. The steps in 7 come to the same number, since the square that is farthest from one room lies beside the other. That last part is unproved, and tested on every map.

## Outside the proof

- **The rest of the order:** how the rooms are shared out between the main path and its sides, the sizes of rooms, the gaps, the width of hallways, the number of loops, the cut corners, which side the doors are on, and which rooms have the big fight and the items. `tools/measure_layouts.py` tests all of these but the gaps and the share of cut corners.
- **That a door is in its own room's wall.** One can get everywhere all the same. The same tool tests it.
- **The one-square wall around the map's outer edge,** and that doors leading out of the map sit on that outer edge. `tools/measure_layouts.py` tests both on every map.
- **How often it gives a map.** The same tool measures it, [below](#how-it-works).
- **Reading the order and printing the map.** Proofs cover only memory safety there. The same tool checks what was printed against the order's text. The `everyroom` command is unproved: it passes on what the proved program printed, and tests check that every byte is the same.
- **That the same order gives the same map, and time and memory.** As for [rooms](rooms.md#outside-the-proof).

## Ask for a map

Write an order, like [`examples/layouts/dungeon.order`](../examples/layouts/dungeon.order). Leave out what you don't mind. If a line comes twice, the later one counts.

| Line | What it says | Without it |
|---|---|---|
| `path 5` | Rooms on the main path, from the start to the end, with both of those | 5 |
| `sides 3` | Rooms off the main path. They get the items | 3 |
| `room_width 6 11` | The least and the most that a room is wide, in squares of floor | 6 11 |
| `room_height 5 8` | The same for its height | 5 8 |
| `hallway 2` | How wide hallways and doors are | 2 |
| `gap 3 7` | The least and the most squares between a room and the one before it | 3 7 |
| `longest_hallway 12` | The most squares that one walks along a hallway from room to room, bends included | 12, or twice the longest `gap` if that is more |
| `wall 2 3` | The thinnest wall allowed between two floor squares: 2 squares across, and 3 down | 0 0, so any wall will do |
| `loops 2` | How many links to add to those that join all rooms | 0 |
| `corners 60` | How many rooms of 100 have corners cut out | 0 |
| `heading north` | Where the main path goes: `north`, `east`, `south` or `west` | east |
| `join doors` | `hallways` for one connected map, `doors` for separate rooms, `single` for one room | hallways |
| `ending boss` | `exit` or `boss` | exit |
| `most_size 100 80` | The most that the map may be wide and high | 1024 1024 |
| `most_product 10240 15 14` | `(width + 15) * (height + 14)` is at most 10,240. Without the last two numbers, it limits width times height | 1048576 |
| `seed 1` | Another seed gives another map | 1 |
| `retries 200` | How often to start over at most | 200 |
| `# ...` | A comment | |

A short `longest_hallway` or a thick `wall` leaves fewer places for loops, so the builder starts over more often, or finds no map.

A map with loops may have a way to the end that is shorter than its main path. For a single room, write `path 1`, `sides 0` and `join single`. The builder gives none for more than 256 rooms, or a map of more than 1,048,576 squares.

```sh
everyroom map --order examples/layouts/dungeon.order --out my.json
```

| Flag | What it does |
|---|---|
| `--order FILE` | Reads your order. `-` reads it from standard input |
| `--seed 7` | Replaces the order's seed |
| `--out FILE` | Writes the map there. Without it, the map is printed |

It exits with 0 for a map, 1 for none and 2 for an order that it can't read or a mistake in what you typed. It writes a file only when there is a map, and says how many tries got stuck.

[Get it](../README.md#get-it) puts `everyroom` on your `PATH`. The program behind it is `build_layout`, in the same folder. It reads an order from standard input and prints the map, with the same exit codes.

## What it prints

JSON, or `null` for none. Squares count from 0 at the top left. A rectangle has `x`, `y`, `width` and `height`.

| Field | What it holds |
|---|---|
| `seed`, `join`, `heading` | As ordered |
| `width`, `height` | The size of the map, with one square of wall around it |
| `start`, `end` | The `id` of the first room, and of the room with the exit or the boss |
| `floor` | A text for each row: `.` where one can stand, `#` elsewhere. Doors are floor |
| `rooms` | Each room's `id`, rectangle, `jobs`, and `cuts`: the rectangles cut out of its corners. A job is `start`, `exit`, `boss`, `fight` or `item` |
| `hallways` | The rooms that each one goes `from` and `to`, and its `parts`: one to three rectangles |
| `doors` | Each door's `id`, `room`, `side` of the room, rectangle, and `leads_to`: the `id` of the door where one comes out. It is `null` for the ways into and out of the map |

With `join doors`, the rooms still share one grid, so that one can draw them. Their places on it mean nothing else.

## How it works

1. Put down the main path, each room a short way from the last. Then hang the side rooms on it.
2. On a map with an exit, take the room that is farthest back as the start. If that makes the main path longer or shorter than ordered, start over.
3. Add the loops, with hallways or doors that touch no other room. Wherever a hallway would be too long, try another place.
4. Give out the jobs. The big fight goes to the largest room between the start and the end.
5. Ask `is_as_ordered`. If it says no, or a step got stuck, start over. At first, steps 1 to 3 pay no heed to thin walls. After the first no, they leave walls as thick as ordered. So `wall` changes only the maps that would break it.

Step 5 is why the promises hold, so steps 1 to 4 need no proof that their rooms fit. `is_as_ordered` doesn't search for ways either. A plain search numbers each square by its distance from one square, and the proved code checks that each square has a neighbor with a lower number. Follow the numbers down and you always get there. It checks the length of each hallway in the same way, with numbers that count the steps to each of its rooms. For walls, it looks at each two floor squares that are close, and checks that some step from the one leads nearer to the other.

Here are 1,000 seeds of each example:

| Order | Gave a map | On the first try | Most retries | Mean time | Slowest |
|---|---|---|---|---|---|
| `mine-north` | 100% | 51.3% | 9 | 1.6 ms | 2.6 ms |
| `mine-east` | 100% | 46.9% | 10 | 1.6 ms | 3.3 ms |
| `dungeon` | 100% | 20.9% | 25 | 2.0 ms | 3.5 ms |
| `separate` | 100% | 43.1% | 13 | 1.3 ms | 2.8 ms |

Most failed tries got stuck. `is_as_ordered` turned away 169, 153, 398 and 0, each for a wall that was too thin. All the maps of one order were different, and all passed a slow check in Python that shares no code with the builder. Harder orders fail more often: 60 rooms on the path and 100 off it, joined by doors, gave none in 201 tries. With the size held to 45 x 40 squares, `dungeon` gave none for 146 of 200 seeds, and `mine-east` for 1. The dungeon with its two loops raised to four gave none for any of 100 seeds, since hallways of 12 leave too few places for them. With `longest_hallway 100` and no `wall`, 31 of 100 gave one.
