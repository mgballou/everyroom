// The line work. drawSheet draws the paper's grid and the plan, which lie on the ground and tip with it. drawInk draws
// what the pencil adds: the way through the rooms, a tick for each room reached, and the lines from the notes.
import { hatching, loopsOf, outside } from "./plan.js";

export const clamp = (t) => Math.min(1, Math.max(0, t));
export const smooth = (t) => t * t * (3 - 2 * t);
const part = (t, a, b) => clamp((t - a) / (b - a));
const out = (t) => 1 - (1 - t) ** 3;

/** The pencil. It is paler over tiles that have its own color. */
let ink = "255, 194, 77", casing = 3;
const LINE = "234, 243, 255", NAVY = "rgba(8, 28, 60, .82)";
export const WALL = 0.5, TALL = 2;

/** The same small shake for the same place each time, so that a hand line doesn't crawl. */
const shake = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };

/** What to draw for a map. It is worked out once for each map and size of screen. */
export function drawingOf(facts, route, small) {
  const { map, order } = facts, loops = loopsOf(map), walls = outside(loops, WALL);
  // A way out of the map stays open: no line across the far end of its door.
  const open = ([a, b], [c, d]) => map.doors.some((door) => {
    if (door.leads_to !== null) return false;
    const across = door.side === "north" || door.side === "south";
    const end = { north: door.y, south: door.y + door.height, west: door.x, east: door.x + door.width }[door.side];
    return across ? b === end && d === end && Math.min(a, c) === door.x && Math.max(a, c) === door.x + door.width
      : a === end && c === end && Math.min(b, d) === door.y && Math.max(b, d) === door.y + door.height;
  });
  const edges = (list, inner) => list.flatMap((loop, n) => loop.map((to, i) => [loop.at(i - 1), to, open(loops[n].at(i - 1), loops[n][i])]))
    .filter(([, , isOpen]) => !isOpen).map(([a, b]) => ({ a, b, inner, first: (Math.min(a[0], b[0]) / map.width + Math.min(a[1], b[1]) / map.height) / 2 }));
  const tall = walls.flat().flatMap(([x, y]) => [[x, y, 0], [x, y, TALL]]);
  // Points every square along the walls, so that no box can slip between two corners.
  const along = walls.flatMap((loop) => loop.flatMap((to, i) => {
    const from = loop.at(i - 1), n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]));
    return Array.from({ length: n }, (_, k) => [from[0] + ((to[0] - from[0]) * k) / n, from[1] + ((to[1] - from[1]) * k) / n, 0]);
  }));
  const floor = [];
  for (let y = 0; y < map.height; y += 1) for (let x = 0; x < map.width; x += 1) if (map.isFloor(x, y)) floor.push([x + 0.5, y + 0.5, 0]);
  // The 2D tiles show a rim of rock round the floor: one square wide, and two above it, where the wall has a face.
  const rim = [];
  for (let y = -2; y <= map.height; y++) for (let x = -1; x <= map.width; x++)
    if (!map.isFloor(x, y) && [-1, 0, 1].some((i) => [-1, 0, 1, 2].some((j) => map.isFloor(x + i, y + j)))) rim.push([x, y, 0], [x + 1, y, 0], [x, y + 1, 0], [x + 1, y + 1, 0]);
  // Sizes, in squares of floor from wall to wall. A laptop has room to size each room on a side with nothing beside it.
  // A phone has room for the height of the whole map.
  const floorAt = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (map.isFloor(x, y)) return true; return false; };
  const [top, low] = [Math.min(...map.rooms.map((room) => room.y)), Math.max(...map.rooms.map((room) => room.y + room.height))];
  const right = Math.max(...map.rooms.map((room) => room.x + room.width)), OFF = 1.5;
  const sizes = small ? [{ a: [right + OFF, low], b: [right + OFF, top], from: [[right, low], [right, top]], away: 1, text: `${low - top} squares` }]
    : map.rooms.flatMap(({ x, y, width, height }) => [
      [[y - 3, y], y - OFF, y, -1], [[y + height, y + height + 3], y + height + OFF, y + height, 1],
    ].filter(([[from, to]]) => !floorAt(x - 1, from, x + width + 1, to)).slice(0, 1)
      .map(([, at, wall, away]) => ({ a: [x, at], b: [x + width, at], from: [[x, wall], [x + width, wall]], away, text: String(width) }))
      .concat([[[x + width, x + width + 3], x + width + OFF, x + width, 1], [[x - 3, x], x - OFF, x, -1]]
        .filter(([[from, to]]) => !floorAt(from, y - 1, to, y + height + 1)).slice(0, 1)
        .map(([, at, wall, away]) => ({ a: [at, y + height], b: [at, y], from: [[wall, y + height], [wall, y]], away, text: String(height) }))));
  return {
    ...facts, edges: [...edges(loops, true), ...edges(walls, false)], hatch: hatching(map, WALL, small ? 0.62 : 0.4), sizes, small, rim,
    tags: order.map(({ room }, i) => ({ room, n: i + 1, word: room.jobs.length ? room.jobs.join(" ").toUpperCase() : `ROOM ${i + 1}` })),
    solid: [...tall, ...along, ...along.map(([x, y]) => [x, y, TALL]), ...floor],
    ends: sizes.flatMap(({ a, b }) => [a, b].map(([x, y]) => [x, y, 0])),
    route,
  };
}

function clear(pen, ratio, width, height) {
  pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  pen.globalAlpha = 1;
  pen.clearRect(0, 0, width, height);
}

function line(pen, a, b) { pen.beginPath(); pen.moveTo(...a); pen.lineTo(...b); pen.stroke(); }

const TICK = { over: 0.75, up: 1.05 };
/** How large a tick is, in pixels, when a square is `s` pixels wide. */
const tickSize = (small, s) => (small ? 6.4 : Math.max(8, s * 0.5));

/** Puts each room's tag in the corner where the way, the tick and the cut corners leave most room. */
export function placeTags(plan, s) {
  const size = plan.small ? Math.max(8.4 / s, 0.6) : Math.max(11 / s, 0.6), z = tickSize(plan.small, s) / s;
  plan.tagSize = size;
  for (const tag of plan.tags) {
    const { room } = tag, end = plan.route.ends.get(room.id).point, used = [];
    const busy = [
      ...plan.route.runs.map(({ from: [a, b], to: [c, d] }) => [Math.min(a, c) - 0.25, Math.min(b, d) - 0.25, Math.max(a, c) + 0.25, Math.max(b, d) + 0.25, 1]),
      ...room.cuts.map((c) => [c.x, c.y, c.x + c.width, c.y + c.height, 5]),
      [end[0] + z * TICK.over - z, end[1] - z * TICK.up - z * 1.3, end[0] + z * TICK.over + z * 1.1, end[1] - z * TICK.up + z * 0.7, 2],
    ];
    const spot = (text, high) => {
      const wide = text.length * high * 0.6, spots = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([right, low], i) => {
        const x = right ? room.x + room.width - 0.45 - wide : room.x + 0.45, y = low ? room.y + room.height - 0.3 - high : room.y + 0.3;
        const over = [...busy, ...used].reduce((sum, [a, b, c, d, weight]) =>
          sum + weight * Math.max(0, Math.min(c, x + wide) - Math.max(a, x)) * Math.max(0, Math.min(d, y + high) - Math.max(b, y)), 0);
        return { x, y: y + high / 2, wide, high, over, cost: over + i * 0.01 };
      }).sort((a, b) => a.cost - b.cost);
      used.push([spots[0].x - 0.3, spots[0].y - high / 2 - 0.2, spots[0].x + wide + 0.3, spots[0].y + high / 2 + 0.2, 4]);
      return spots[0];
    };
    tag.at = spot(tag.word, size);
  }
}

/** Lettering that lies on the ground, `size` squares high. */
function lettering(pen, ratio, view, text, x, y, size, { align = "left", up = false, alpha = 1 } = {}) {
  const [p, q, r] = [view.at(x, y), up ? view.at(x, y - 1) : view.at(x + 1, y), up ? view.at(x + 1, y) : view.at(x, y + 1)];
  const k = (size / 100) * ratio;
  pen.save();
  pen.setTransform((q[0] - p[0]) * k, (q[1] - p[1]) * k, (r[0] - p[0]) * k, (r[1] - p[1]) * k, p[0] * ratio, p[1] * ratio);
  pen.font = "100px 'Routed Gothic', sans-serif";
  pen.textAlign = align;
  pen.textBaseline = "middle";
  pen.fillStyle = `rgba(${LINE}, ${alpha})`;
  pen.fillText(text, 0, 0);
  pen.restore();
}

/** t runs from 0 to 1 while the plan is drawn. seen is how strong the sizes are: they belong to the
 * bare plan. drawn is how strong the plan is: it goes once art covers it. */
export function drawSheet(pen, ratio, width, height, view, plan, t, seen, drawn) {
  clear(pen, ratio, width, height);
  const { map } = plan, { at, under, place: { s } } = view;
  // The grid is the map's own: one light square is one square of the map, and every tenth line is heavier.
  const ends = [under(0, 0), under(width, 0), under(0, height), under(width, height)];
  const [x0, x1, y0, y1] = [Math.min(...ends.map((e) => e[0])), Math.max(...ends.map((e) => e[0])), Math.min(...ends.map((e) => e[1])), Math.max(...ends.map((e) => e[1]))].map(Math.round);
  for (const heavy of [false, true]) {
    pen.beginPath();
    for (let x = x0 - 1; x <= x1 + 1; x++) if ((x % 10 === 0) === heavy) { pen.moveTo(...at(x, y0 - 1)); pen.lineTo(...at(x, y1 + 1)); }
    for (let y = y0 - 1; y <= y1 + 1; y++) if ((y % 10 === 0) === heavy) { pen.moveTo(...at(x0 - 1, y)); pen.lineTo(...at(x1 + 1, y)); }
    pen.lineWidth = 1;
    pen.strokeStyle = `rgba(${LINE}, ${heavy ? 0.17 : s < 13 ? 0.05 : 0.075})`;
    pen.stroke();
  }
  if (!plan.edges || t <= 0 || drawn <= 0) return;
  pen.globalAlpha = drawn;

  // Construction lines: each room's sides, run out across the sheet and then rubbed back to stubs.
  const shot = out(part(t, 0, 0.34)), rubbed = smooth(part(t, 0.5, 0.95));
  pen.lineWidth = 0.75;
  map.rooms.forEach((room, i) => {
    const mine = clamp(shot * 1.5 - (i / map.rooms.length) * 0.5);
    if (mine <= 0) return;
    const [a, b, c, d] = [room.x, room.x + room.width, room.y, room.y + room.height];
    const reach = (from, edge) => from + (edge - from) * mine;
    const stub = 1.7, L = (v, edge, way) => { const full = reach(v, edge); return full + (v + stub * way - full) * rubbed; };
    pen.strokeStyle = `rgba(${LINE}, ${0.3 - 0.06 * rubbed})`;
    for (const x of [a, b]) { line(pen, at(x, L(c, y0, -1)), at(x, L(d, y1, 1))); }
    for (const y of [c, d]) { line(pen, at(L(a, x0, -1), y), at(L(b, x1, 1), y)); }
  });

  // Hatching inside the walls.
  const shaded = part(t, 0.5, 0.92);
  if (shaded > 0) {
    pen.beginPath();
    for (const [a, b] of plan.hatch) {
      const mine = clamp(shaded * 1.6 - ((a[0] + a[1]) / (map.width + map.height)) * 0.6);
      if (mine > 0) { pen.moveTo(...at(...a)); pen.lineTo(...at(a[0] + (b[0] - a[0]) * mine, a[1] + (b[1] - a[1]) * mine)); }
    }
    pen.strokeStyle = `rgba(${LINE}, .5)`;
    pen.lineWidth = 0.7;
    pen.stroke();
  }

  // Corners that were cut out of a room: the lines that it would have had, dashed.
  const extra = part(t, 0.7, 1);
  if (extra > 0) {
    pen.setLineDash([4, 3]);
    pen.lineWidth = 0.8;
    pen.strokeStyle = `rgba(${LINE}, ${0.55 * extra})`;
    for (const room of map.rooms) for (const cut of room.cuts) {
      const [left, top] = [cut.x === room.x, cut.y === room.y];
      const [x, y] = [left ? cut.x : cut.x + cut.width, top ? cut.y : cut.y + cut.height];
      line(pen, at(x, cut.y), at(x, cut.y + cut.height));
      line(pen, at(cut.x, y), at(cut.x + cut.width, y));
    }
    pen.setLineDash([]);
  }

  // Walls. The pen runs a little past each corner, as a drafter's does.
  pen.lineCap = "round";
  for (const { a, b, inner, first } of plan.edges) {
    const mine = out(clamp(part(t, 0.16, 0.72) * 1.9 - first * 0.9));
    if (mine <= 0) continue;
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]), over = inner ? 0.16 : 0.1;
    const [dx, dy] = [((b[0] - a[0]) / long) * over, ((b[1] - a[1]) / long) * over];
    const [p, q] = [[a[0] - dx, a[1] - dy], [b[0] + dx, b[1] + dy]];
    pen.strokeStyle = `rgba(${LINE}, ${inner ? 1 : 0.8})`;
    pen.lineWidth = inner ? Math.min(2, Math.max(1.35, s * 0.1)) : 0.9;
    line(pen, at(...p), at(p[0] + (q[0] - p[0]) * mine, p[1] + (q[1] - p[1]) * mine));
  }

  // Sizes, with slashes for ends.
  const sized = out(part(t, 0.72, 1));
  if (sized > 0 && seen > 0) for (const { a, b, from, away, text } of plan.sizes) {
    const flat = a[1] === b[1], to = [a[0] + (b[0] - a[0]) * sized, a[1] + (b[1] - a[1]) * sized];
    const size = Math.max(10.5 / s, 0.62), gap = text.length * size * 0.31;
    const middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    pen.strokeStyle = `rgba(${LINE}, ${0.62 * seen})`;
    pen.lineWidth = 0.9;
    pen.beginPath();
    for (const [i, end] of [a, b].entries()) {
      const [fx, fy] = from[i], [ux, uy] = flat ? [0, away] : [away, 0];
      pen.moveTo(...at(fx + ux * 0.4, fy + uy * 0.4));
      pen.lineTo(...at(end[0] + ux * 0.45, end[1] + uy * 0.45));
      if (i === 0 || sized === 1) { pen.moveTo(...at(end[0] - 0.34, end[1] + 0.34)); pen.lineTo(...at(end[0] + 0.34, end[1] - 0.34)); }
    }
    const [e, f] = flat ? [[middle[0] - gap, a[1]], [middle[0] + gap, a[1]]] : [[a[0], middle[1] + gap], [a[0], middle[1] - gap]];
    const past = (p, q) => (flat ? p[0] > q[0] : p[1] < q[1]);
    pen.moveTo(...at(...a));
    pen.lineTo(...at(...(past(to, e) ? e : to)));
    if (past(to, f)) { pen.moveTo(...at(...f)); pen.lineTo(...at(...to)); }
    pen.stroke();
    if (sized > 0.5) lettering(pen, ratio, view, text, ...middle, size, { align: "center", up: !flat, alpha: 0.9 * seen * part(sized, 0.5, 1) });
  }

  // A tag in each room: its job, or the order in which one comes to it.
  const tagged = part(t, 0.62, 1);
  if (tagged > 0) for (const { room, n, word, at: spot } of plan.tags) {
    const mine = clamp(tagged * 2 - n / plan.tags.length);
    if (mine <= 0) continue;
    if (spot.over < 0.6) lettering(pen, ratio, view, word, spot.x, spot.y, spot.high, { alpha: 0.95 * mine });
  }
}

/** A line as a hand draws it: bent, and a little off. `t` is how much of it is drawn. */
function handLine(pen, points, t, width, cased = true) {
  const total = points.length - 1, last = total * t;
  const trace = () => {
    pen.beginPath();
    pen.moveTo(...points[0]);
    for (let i = 1; i <= Math.ceil(last); i++) {
      const [a, b] = [points[i - 1], points[i]], k = Math.min(1, last - i + 1);
      pen.lineTo(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k);
    }
    pen.stroke();
  };
  pen.lineCap = pen.lineJoin = "round";
  if (cased) { pen.strokeStyle = NAVY; pen.lineWidth = width + casing; trace(); }
  pen.strokeStyle = `rgb(${ink})`;
  pen.lineWidth = width;
  trace();
}

/**
 * front: how far along the way the line has come. tipped: 0 flat, 1 tipped. art: how much of the map is filled.
 * pointers: { from, to, bend, t, ring } for each note, in pixels but for `ring`, a box of the map to draw round.
 */
export function drawInk(pen, ratio, width, height, view, route, plan, { front, hidden, art, pale }, pointers) {
  ink = `255, ${194 + 47 * pale}, ${77 + 124 * pale}`;
  casing = 3 + 1.5 * pale;
  clear(pen, ratio, width, height);
  const { at, place: { s } } = view;
  pen.lineCap = pen.lineJoin = "round";

  // The way. Where the map is tipped, the 3D scene draws the parts in sight, and this draws the hidden ones, dashed.
  const wide = Math.max(2, s * 0.17);
  const runs = () => {
    pen.beginPath();
    for (const { from, to, at: begin } of route.runs) {
      const long = Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]), k = clamp((front - begin) / long);
      if (k > 0) { pen.moveTo(...at(...from)); pen.lineTo(...at(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k)); }
    }
    pen.stroke();
  };
  if (hidden < 1) {
    pen.globalAlpha = 1 - hidden;
    if (art > 0) { pen.strokeStyle = NAVY; pen.lineWidth = wide + casing; runs(); }
    pen.strokeStyle = `rgb(${ink})`;
    pen.lineWidth = wide;
    runs();
  }
  if (hidden > 0) {
    pen.globalAlpha = hidden * 0.75;
    pen.setLineDash([wide * 1.4, wide * 2]);
    pen.strokeStyle = `rgb(${ink})`;
    pen.lineWidth = Math.max(1.4, wide * 0.6);
    runs();
    pen.setLineDash([]);
  }
  pen.globalAlpha = 1;

  // The point of the pencil, wherever a way is still being drawn.
  if (front < route.length) for (const { from, to, at: begin } of route.runs) {
    const long = Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]), k = (front - begin) / long;
    if (k <= 0 || k >= 1) continue;
    const [x, y] = at(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k);
    pen.fillStyle = "rgba(255, 194, 77, .25)";
    pen.beginPath(); pen.arc(x, y, wide * 3.2, 0, 7); pen.fill();
    pen.fillStyle = "#fff3d6";
    pen.beginPath(); pen.arc(x, y, wide * 1.15, 0, 7); pen.fill();
  }

  // The start, and a tick for each room once the way has come to it.
  const first = route.ends.get(plan.order[0].room.id);
  const [sx, sy] = at(...first.point);
  pen.fillStyle = NAVY;
  if (front > 0) {
    // Once there is art, a ring, so that the hero who stands there shows.
    const wideRing = wide * (1.9 + 1.3 * art);
    if (art > 0) for (const [color, width] of [[NAVY, wide + casing], [`rgb(${ink})`, wide * 0.9]]) {
      pen.strokeStyle = color;
      pen.lineWidth = width;
      pen.beginPath(); pen.arc(sx, sy, wideRing, 0, 7); pen.stroke();
    } else {
    pen.beginPath(); pen.arc(sx, sy, wide * 1.9 + 1.5, 0, 7); pen.fill();
    pen.fillStyle = `rgb(${ink})`;
    pen.beginPath(); pen.arc(sx, sy, wide * 1.9, 0, 7); pen.fill();
    }
  }
  const unit = tickSize(plan.small, s);
  for (const [n, { room }] of plan.order.entries()) {
    const end = route.ends.get(room.id), late = clamp((front - end.at) / 3.2 + (front >= route.length ? 1 : 0));
    if (n === 0 || late <= 0) continue;
    const [x, y] = at(end.point[0], end.point[1]), a = shake(room.id) * 0.14, z = unit * (1 + shake(room.id + 9) * 0.12);
    const spin = ([u, v]) => [x + unit * TICK.over + (u * Math.cos(a) - v * Math.sin(a)) * z, y - unit * TICK.up + (u * Math.sin(a) + v * Math.cos(a)) * z];
    handLine(pen, [[-0.55, -0.05], [-0.32, 0.22], [-0.1, 0.55], [0.12, 0.05], [0.5, -0.62], [0.98, -1.25]].map(spin), smooth(late), Math.max(2, unit * 0.24));
  }

  // From each note to the thing it names.
  for (const { from, to, bend, t, ring, n, ink } of pointers) {
    if (t <= 0) continue;
    pen.globalAlpha = ink;
    const drawn = clamp(ring ? t * 2 - 1 : t * 1.25), points = [];
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]], long = Math.hypot(dx, dy), [nx, ny] = [-dy / long, dx / long];
    for (let i = 0; i <= 18; i++) {
      const k = i / 18, off = bend * long * 4 * k * (1 - k) + shake(n * 31 + i) * 0.45;
      points.push([from[0] + dx * k + nx * off, from[1] + dy * k + ny * off]);
    }
    handLine(pen, points, drawn, 1.7);
    if (!ring && t > 0.8) {
      const [p, q] = [points[15], points[18]], way = Math.atan2(q[1] - p[1], q[0] - p[0]), k = (t - 0.8) * 5;
      for (const turn of [2.6, -2.75]) handLine(pen, [q, [q[0] + Math.cos(way + turn) * 11 * k, q[1] + Math.sin(way + turn) * 11 * k]], 1, 1.7, false);
    }
    pen.globalAlpha = 1;
    if (ring) {
      const [cx, cy, rx, ry] = [ring.x + ring.width / 2, ring.y + ring.height / 2, ring.width / 2 + 0.85, ring.height / 2 + 0.75], loop = [];
      for (let i = 0; i <= 46; i++) {
        const turn = ring.turn + (i / 46) * Math.PI * 2.28, grow = 0.94 + (i / 46) * 0.13 + shake(n * 7 + i) * 0.012;
        loop.push(at(cx + Math.cos(turn) * rx * grow, cy + Math.sin(turn) * ry * grow));
      }
      handLine(pen, loop, smooth(clamp(t * 2)), 1.7);
    }
  }
}
