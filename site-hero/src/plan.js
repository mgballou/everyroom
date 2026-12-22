// What the drawing needs from a map's JSON: its outline, the way from the start to every room, and the facts that the
// notes state. Nothing here knows about pixels: one unit is one square, and 0, 0 is the map's top left corner.
import { jobSpots, readMap, squaresOf } from "../../export/src/map.js";

const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** Steps from one square to each floor square, left, right, up or down. `shut` says which squares to keep out of. */
export function stepsFrom(map, { x, y }, shut = () => false) {
  const steps = new Map([[`${x},${y}`, 0]]), line = [[x, y]];
  for (const [i, j] of line) for (const [dx, dy] of WAYS) {
    const [p, q] = [i + dx, j + dy], key = `${p},${q}`;
    if (!map.isFloor(p, q) || steps.has(key) || shut(p, q)) continue;
    steps.set(key, steps.get(`${i},${j}`) + 1);
    line.push([p, q]);
  }
  return steps;
}

/** The middle of a room: where its job stands, or else the floor square that is nearest to its middle. */
function spotOf(map, room) {
  const [spot] = jobSpots({ ...map, rooms: [{ ...room, jobs: ["middle"] }] });
  return { x: spot.x, y: spot.y };
}

/**
 * What the notes say, all counted on the map's own floor.
 * order: the rooms, nearest to the start first, each with its steps from the start.
 * halls: for each hallway, the rooms that nobody could reach without it.
 */
export function factsOf(json) {
  const map = readMap(json), start = map.rooms.find((room) => room.id === map.start);
  const from = spotOf(map, start), steps = stepsFrom(map, from);
  const order = map.rooms
    .map((room) => { const spot = spotOf(map, room); return { room, spot, steps: steps.get(`${spot.x},${spot.y}`) }; })
    .filter((each) => each.steps !== undefined).sort((a, b) => a.steps - b.steps);
  const halls = map.hallways.map((hall) => {
    const own = new Set(hall.parts.flatMap(squaresOf).map(String));
    const left = stepsFrom(map, from, (x, y) => own.has(`${x},${y}`));
    return { hall, lost: order.filter(({ spot }) => !left.has(`${spot.x},${spot.y}`)).map(({ room }) => room.id) };
  });
  return { map, start, from, steps, most: Math.max(...steps.values()), order, farthest: order.at(-1), halls };
}

/**
 * The way from the start to any square, for a finger to ask for: the fewest steps, drawn as few straight lines.
 * `begin` is the point where the start is drawn. Undefined if the square can't be reached.
 */
export function wayTo({ map, steps }, begin, x, y) {
  const count = steps.get(`${x},${y}`);
  if (count === undefined) return undefined;
  const squares = [[x, y]];
  for (let n = count, last = 0; n > 0; n--) {
    const [i, j] = squares[0], to = [last, 0, 1, 2, 3].find((way) => steps.get(`${i + WAYS[way][0]},${j + WAYS[way][1]}`) === n - 1);
    squares.unshift([i + WAYS[to][0], j + WAYS[to][1]]);
    last = to;
  }
  const all = [begin, ...squares.slice(1).map(([i, j]) => [i + 0.5, j + 0.5])];
  const isClear = ([a, b], [c, d]) => {
    const n = Math.ceil(Math.hypot(c - a, d - b) * 3);
    for (let k = 0; k <= n; k++) for (const [i, j] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]])
      if (!map.isFloor(Math.floor(a + ((c - a) * k) / n + i), Math.floor(b + ((d - b) * k) / n + j))) return false;
    return true;
  };
  const points = [all[0]];
  for (let i = 0; i < all.length - 1;) {
    let j = all.length - 1;
    while (j > i + 1 && !isClear(all[i], all[j])) j--;
    points.push(all[j]);
    i = j;
  }
  return { points, steps: count };
}

/** The edge of the floor as closed loops of corners, with the floor on the right hand. */
export function loopsOf(map) {
  const next = new Map(), add = (a, b) => next.set(String(a), [...(next.get(String(a)) ?? []), b]);
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (map.isFloor(x, y)) {
    if (!map.isFloor(x, y - 1)) add([x, y], [x + 1, y]);
    if (!map.isFloor(x + 1, y)) add([x + 1, y], [x + 1, y + 1]);
    if (!map.isFloor(x, y + 1)) add([x + 1, y + 1], [x, y + 1]);
    if (!map.isFloor(x - 1, y)) add([x, y + 1], [x, y]);
  }
  const loops = [];
  while (next.size) {
    const loop = [];
    let key = next.keys().next().value;
    while (next.has(key)) {
      const [to, ...rest] = next.get(key);
      if (rest.length) next.set(key, rest); else next.delete(key);
      loop.push(to);
      key = String(to);
    }
    const straight = (a, b, c) => (a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1]);
    loops.push(loop.filter((at, i) => !straight(loop.at(i - 1), at, loop[(i + 1) % loop.length])));
  }
  return loops;
}

/** The same loops moved out into the rock by `by`: the far face of the wall. */
export const outside = (loops, by) => loops.map((loop) => loop.map(([x, y], i) => {
  const [a, b] = [loop.at(i - 1), loop[(i + 1) % loop.length]];
  const out = ([px, py], [qx, qy]) => [Math.sign(qy - py) * by, -Math.sign(qx - px) * by];
  const [m, n] = [out(a, [x, y]), out([x, y], b)];
  return [x + m[0] + n[0], y + m[1] + n[1]];
}));

/** 45 degree hatching of the wall, `thick` deep, one line each `gap`. */
export function hatching(map, thick, gap) {
  // There is no wall across the way out of the map.
  const ways = map.doors.filter((door) => door.leads_to === null).map(({ side, x, y, width, height }) => ({
    north: [x, y - 1, x + width, y], south: [x, y + height, x + width, y + height + 1],
    west: [x - 1, y, x, y + height], east: [x + width, y, x + width + 1, y + height],
  }[side]));
  const inWall = (x, y) => {
    if (ways.some(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d)) return false;
    if (map.isFloor(Math.floor(x), Math.floor(y))) return false;
    for (const dx of [-thick, 0, thick]) for (const dy of [-thick, 0, thick])
      if (map.isFloor(Math.floor(x + dx), Math.floor(y + dy))) return true;
    return false;
  };
  const lines = [], step = 0.04;
  for (let sum = -1; sum < map.width + map.height + 1; sum += gap) {
    let from;
    for (let x = Math.max(-1, sum - map.height - 1); x <= Math.min(map.width + 1, sum + 1); x += step) {
      const within = inWall(x, sum - x);
      if (within && from === undefined) from = x;
      if (!within && from !== undefined) { if (x - from > 0.12) lines.push([[from, sum - from], [x - step, sum - x + step]]); from = undefined; }
    }
  }
  return lines;
}

/**
 * The way from the start to every room, as straight runs: { from, to, at }, where `at` is how far along the way a run
 * begins. It keeps to points with floor on all four squares round them, so to the middle of a hallway 2 squares wide.
 * It takes the shortest way, and of those one with few turns. Each room's way leaves the way already drawn.
 */
export function routeOf({ map, order, from }) {
  const open = (x, y) => map.isFloor(x, y) && map.isFloor(x - 1, y) && map.isFloor(x, y - 1) && map.isFloor(x - 1, y - 1);
  const near = ({ x, y }) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => [x + i, y + j]).find(([i, j]) => open(i, j)) ?? [x, y];
  const first = near(from), along = new Map([[String(first), 0]]), edges = [], ends = new Map([[order[0].room.id, { point: first, at: 0 }]]);
  for (const { room, spot } of order.slice(1)) {
    const goal = String(near(spot)), best = new Map(), bins = [];
    const push = (cost, state) => (bins[cost] ??= []).push(state);
    // Costs count tenths of a square, so that a turn costs less than a step.
    for (const [key, at] of along) push(at * 10, { key, way: -1, came: null });
    let found;
    for (let cost = 0; cost < bins.length && !found; cost++) for (const state of bins[cost] ?? []) {
      const id = `${state.key} ${state.way}`;
      if (best.has(id)) continue;
      best.set(id, state);
      if (state.key === goal) { found = state; break; }
      const [x, y] = state.key.split(",").map(Number);
      WAYS.forEach(([dx, dy], way) => {
        if (open(x + dx, y + dy)) push(cost + 10 + (state.way !== -1 && state.way !== way ? 4 : 0), { key: `${x + dx},${y + dy}`, way, came: state });
      });
    }
    const way = [];
    for (let state = found; state; state = state.came) way.unshift(state.key);
    for (let i = 1; i < way.length; i++) if (!along.has(way[i])) {
      along.set(way[i], along.get(way[i - 1]) + 1);
      edges.push([way[i - 1], way[i]]);
    }
    ends.set(room.id, { point: goal.split(",").map(Number), at: along.get(goal) });
  }
  const runs = [];
  for (const [a, b] of edges) {
    const [p, q] = [a.split(",").map(Number), b.split(",").map(Number)], last = runs.at(-1);
    const same = last && String(last.to) === a && Math.sign(last.to[0] - last.from[0]) === q[0] - p[0] && Math.sign(last.to[1] - last.from[1]) === q[1] - p[1];
    if (same) last.to = q; else runs.push({ from: p, to: q, at: along.get(a) });
  }
  return { runs, ends, length: Math.max(...along.values()) };
}
