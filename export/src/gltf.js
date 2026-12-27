// Builds a map from a kit of 3D pieces, as one .glb.
//
// One unit is one meter, y points up, and the map's top left corner is at 0, 0, 0. x grows to the east and z to the
// south, so square (x, y) has its middle at ((x + 0.5) * square, 0, (y + 0.5) * square).

import { CORNERS, SIDES, chance, jobSpots, pick } from "./map.js";
import { dressingSpots } from "./dressing.js";
import { Glb, readPiece } from "./glb.js";

const RADIANS = Math.PI / 180;

/** Turns by `turn` degrees clockwise, seen from above, after tipping by `tip` degrees about x. */
function rotation(turn, tip = 0) {
  const [a, b] = [(-turn * RADIANS) / 2, (tip * RADIANS) / 2];
  const q = [Math.cos(a) * Math.sin(b), Math.sin(a) * Math.cos(b), -Math.sin(a) * Math.sin(b), Math.cos(a) * Math.cos(b)];
  return q.map((n) => +n.toFixed(7));
}

/** Where a part goes: first its own scale, turn and move from the kit, then the turn and place on the map. */
function placed(part, at, turn, random, stretch = 1) {
  const own = part.turn === "any" ? Math.floor(random * 4) * 90 : part.turn ?? 0;
  const [mx, my, mz] = part.move ?? [0, 0, 0], [sx, sy, sz] = Array.isArray(part.scale) ? part.scale : Array(3).fill(part.scale ?? 1);
  const cos = Math.round(Math.cos(turn * RADIANS)), sin = Math.round(Math.sin(turn * RADIANS));
  const q = rotation(own + turn, part.tip);
  return {
    translation: [at[0] + mx * cos - mz * sin, (at[1] ?? 0) + my, at[2] + mx * sin + mz * cos].map((n) => +n.toFixed(5)),
    ...(q[3] < 1 && { rotation: q }),
    ...((sx * stretch !== 1 || sy !== 1 || sz !== 1) && { scale: [sx * stretch, sy, sz] }),
  };
}

const partsOf = (choices) => (choices === undefined ? [] : [choices].flat());

/** map: from readMap. kit: a kit file of kind "pieces". read(path): the bytes of a file that the kit names. */
export async function toGlb(map, kit, read) {
  const files = new Set([kit.floor, kit.wall, kit.foot, kit.corner_in, kit.corner_out, kit.door, ...Object.values(kit.things ?? {}),
    ...Object.values(kit.dressing ?? {}).map((d) => d.parts)]
    .flatMap(partsOf).map((part) => part.file));
  const pieces = new Map(await Promise.all([...files].map(async (file) => [file, await readPiece(file, read)])));

  const glb = new Glb({ matte: kit.matte, colors: kit.colors });
  placeMap(map, kit, {
    node(data, parent) { return glb.node(data, parent); },
    place: (part, node, parent) => glb.place(pieces.get(part.file), node, parent, part.leave_out),
  });
  return glb.bytes();
}

/** The page and the file share every placement, down to the props. */
export function placeMap(map, kit, glb) {
  const size = kit.square;
  const put = (part, name, at, turn, parent, random, stretch) =>
    glb.place(part, { name, ...placed(part, at, turn, random, stretch) }, parent);
  const root = glb.node({
    name: "map",
    extras: {
      square: size, width: map.width, height: map.height, seed: map.seed, join: map.join, heading: map.heading,
      start_room: map.start, end_room: map.end, floor: map.floor, art: `${kit.name} by ${kit.by}, ${kit.license}`,
    },
  });
  const group = (name) => glb.node({ name }, root);
  const middle = (x, y) => [(x + 0.5) * size, 0, (y + 0.5) * size];

  const floor = group("floor");
  for (let y = 0; y < map.height; y++)
    for (let x = 0; x < map.width; x++)
      if (map.isFloor(x, y)) {
        const part = pick(kit.floor, chance(map.seed, x, y, "floor"));
        put(part, `floor_${x}_${y}`, middle(x, y), 0, floor, chance(map.seed, x, y, "turn"));
      }

  // A wall stands wherever floor meets rock, inside the square of rock. Only the far end of a door stays open.
  // Each run of wall is laid along the sides of its squares, with the longest pieces that fit.
  // A kit whose walls are deeply folded can have a foot: a strip for each square, in the rock, that shows in the folds.
  const walls = group("walls"), feet = kit.foot && group("feet");
  SIDES.forEach((side, s) => {
    const [ax, ay] = [Math.abs(side.dy), Math.abs(side.dx)];
    const hasWall = (x, y) =>
      map.isFloor(x, y) && !map.isFloor(x + side.dx, y + side.dy) && map.doorAt(x, y)?.side !== side.name;
    for (let y = 0; y < map.height; y++)
      for (let x = 0; x < map.width; x++) {
        if (feet && hasWall(x, y)) put(pick(kit.foot, 0), `foot_${side.name}_of_${x}_${y}`,
          [(x + 0.5 + side.dx / 2) * size, 0, (y + 0.5 + side.dy / 2) * size], s * 90, feet, 0);
        if (!hasWall(x, y) || hasWall(x - ax, y - ay)) continue;
        let run = 0;
        while (hasWall(x + ax * run, y + ay * run)) run++;
        for (let done = 0; done < run; ) {
          const [i, j] = [x + ax * done, y + ay * done];
          const fits = partsOf(kit.wall).filter((part) => (part.squares ?? 1) <= run - done);
          const longest = Math.max(...fits.map((part) => part.squares ?? 1));
          if (!fits.length) throw new Error("The kit needs a piece of wall that is 1 square long.");
          const part = pick(fits.filter((part) => (part.squares ?? 1) === longest), chance(map.seed, i, j, side.name));
          // Where two walls cross, their tops may lie in one plane and flicker. `step` lifts the walls on the east and west by a hair.
          const at = [
            (i + 0.5 + side.dx / 2 + (ax * (longest - 1)) / 2) * size, (s % 2) * (kit.step ?? 0),
            (j + 0.5 + side.dy / 2 + (ay * (longest - 1)) / 2) * size,
          ];
          put(part, `wall_${side.name}_of_${i}_${j}`, at, s * 90, walls, 0);
          done += longest;
        }
      }
  });

  // At a corner of a room, two walls leave a gap in the rock between them: corner_in. Where rock juts out into the
  // floor, two walls cross: corner_out. Both stand in the rock, whose square is north-west of the corner at turn 0.
  const corners = group("corners");
  for (let y = 0; y <= map.height; y++)
    for (let x = 0; x <= map.width; x++) {
      const isFloor = CORNERS.map((c) => map.isFloor(x + (c.dx - 1) / 2, y + (c.dy - 1) / 2));
      const count = isFloor.filter(Boolean).length;
      CORNERS.forEach((corner, i) => {
        const opposite = isFloor[(i + 2) % 4];
        const kind = isFloor[i] ? undefined : count === 1 && opposite ? "corner_in"
          : count === 3 || (count === 2 && !opposite) ? "corner_out" : undefined;
        if (kind && kit[kind])
          put(pick(kit[kind], chance(map.seed, x, y, kind)), `${kind}_${x}_${y}_${corner.name.slice(7)}`, [x * size, 0, y * size], i * 90, corners, 0);
      });
    }

  // A doorway stands in the line of the room's wall, at the near end of the door's squares.
  const doorways = group("doorways"), doors = group("doors");
  for (const door of map.doors) {
    const s = SIDES.findIndex((side) => side.name === door.side), side = SIDES[s];
    const [ax, ay] = [Math.abs(side.dy), Math.abs(side.dx)], wide = ax ? door.width : door.height;
    const at = [(door.x + door.width / 2) * size, 0, (door.y + door.height / 2) * size];
    const near = (along) => [
      at[0] - (side.dx * door.width * size) / 2 + ax * along * size, 0,
      at[2] - (side.dy * door.height * size) / 2 + ay * along * size,
    ];
    const parts = partsOf(kit.door), exact = parts.filter((part) => (part.squares ?? 1) === wide);
    const single = parts.filter((part) => (part.squares ?? 1) === 1), stretchy = parts.find((part) => part.stretch);
    const random = chance(map.seed, door.x, door.y, "door");
    if (exact.length) put(pick(exact, random), `doorway_${door.id}`, near(0), s * 90, doorways, 0);
    else if (stretchy) put(stretchy, `doorway_${door.id}`, near(0), s * 90, doorways, 0, wide / (stretchy.squares ?? 1));
    else if (single.length)
      for (let i = 0; i < wide; i++) put(pick(single, random), `doorway_${door.id}_${i}`, near(i - (wide - 1) / 2), s * 90, doorways, 0);
    glb.node({
      name: door.leads_to === null ? `door_${door.id}_leads_outside` : `door_${door.id}_leads_to_${door.leads_to}`,
      ...placed({}, at, s * 90, 0),
      extras: { door: door.id, room: door.room, side: door.side, squares: wide, leads_to: door.leads_to },
    }, doors);
  }

  const rooms = group("rooms");
  for (const { id, jobs, x, y, width, height, cuts } of map.rooms)
    glb.node({
      name: `room_${id}`, translation: [(x + width / 2) * size, 0, (y + height / 2) * size],
      extras: { room: id, jobs, x, y, width, height, cuts },
    }, rooms);

  const jobs = group("jobs");
  for (const { job, room, x, y } of jobSpots(map)) {
    const spot = glb.node({ name: `${job}_in_room_${room}`, translation: middle(x, y), extras: { job, room, x, y } }, jobs);
    const part = kit.things?.[job] && pick(kit.things[job], chance(map.seed, x, y, "things"));
    if (part) put(part, `${job}_thing_${room}`, [0, 0, 0], 0, spot, chance(map.seed, x, y, "turn"));
  }

  // The kit's own props. They are only for looks: no job of a room depends on them.
  if (kit.dressing) {
    const { beside_walls, on_walls, underfoot } = kit.dressing, props = group("props");
    const { beside, onWalls, under } = dressingSpots(map, kit.dressing);
    const roll = (x, y, use) => chance(map.seed, x, y, use);
    for (const { x, y, side } of beside)
      put(pick(beside_walls.parts, roll(x, y, "prop")), `beside_${x}_${y}`, middle(x, y), side * 90, props, roll(x, y, "turn"));
    for (const { x, y, side, room } of onWalls) {
      const parts = partsOf(on_walls.parts).filter((part) => room || !part.rooms_only), [mx, , my] = middle(x, y);
      if (parts.length) put(pick(parts, roll(x, y, `hang ${side}`)), `on_${SIDES[side].name}_of_${x}_${y}`,
        [mx + (SIDES[side].dx * size) / 2, 0, my + (SIDES[side].dy * size) / 2], side * 90, props, 0);
    }
    for (const { x, y } of under) {
      const off = (use) => (roll(x, y, use) - 0.5) * 0.6 * size, [mx, , my] = middle(x, y);
      put(pick(underfoot.parts, roll(x, y, "foot")), `under_${x}_${y}`, [mx + off("across"), 0, my + off("down")], 0, props, roll(x, y, "turn"));
    }
  }
}
