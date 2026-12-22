// The camera, and where the map goes on the page. The sheet, the ink and the 3D scene all use this one projection, so
// a line and the wall that rises from it stay in the same place.

/** How the page looks at a map: `tip` in degrees above the ground (90 is straight down) and `turn` about the upright. */
export const FLAT = { tip: 90, turn: 0 }, TIPPED = { tip: 62, turn: -14 };

const RADIANS = Math.PI / 180;

/** place: { s, x, y } is the size of a square in pixels, and where the middle of the map lands. */
export function viewOf(map, { tip, turn }, place) {
  const [st, ct, sr, cr] = [Math.sin(tip * RADIANS), Math.cos(tip * RADIANS), Math.sin(turn * RADIANS), Math.cos(turn * RADIANS)];
  const [mx, my] = [map.width / 2, map.height / 2], far = 2.6 * Math.max(map.width, map.height);
  /** A point of the map, `h` squares above the ground, in pixels. */
  const at = (x, y, h = 0) => {
    const [a, b] = [x - mx, y - my], u = a * cr + b * sr, v = b * cr - a * sr;
    const k = far / (far - (v * ct + h * st));
    return [place.x + place.s * k * u, place.y - place.s * k * (h * ct - v * st)];
  };
  /** The point of the ground under a pixel. */
  const under = (px, py) => {
    const [p, q] = [(px - place.x) / place.s, (py - place.y) / place.s];
    const v = (q * far) / (far * st + q * ct), k = far / (far - v * ct), u = p / k;
    return [u * cr - v * sr + mx, u * sr + v * cr + my];
  };
  return { at, under, far, place, st, ct, sr, cr, mx, my };
}

const clamp = (t) => Math.min(1, Math.max(0, t));
const smooth = (t) => t * t * (3 - 2 * t);
/** Looks 0 and 1 are 2D tiles, and -1 is the bare plan. The rest are 3D. */
export const isSolid = (look) => look >= 2;

/**
 * How far each part of a change has come, from 0 to 1, at `p`. Between a flat look and a 3D one the plan's own walls
 * rise from the paper while the map tips (`tip`, `rise`), and then the pieces fill them from the floor up (`fill`).
 * The way back is the same, backward.
 */
export function stagesOf(from, to, p) {
  if (isSolid(from) === isSolid(to)) return { tip: isSolid(to) ? 1 : 0, rise: 0, fill: 1, turns: false };
  const u = isSolid(to) ? p : 1 - p;
  return { tip: smooth(clamp(u / 0.62)), rise: clamp((u - 0.04) / 0.5), fill: clamp((u - 0.42) / 0.58), turns: true };
}

const mix = (a, b, t) => a + (b - a) * t;
export const between = (a, b, t) => Object.fromEntries(Object.keys(a).map((key) => [key, mix(a[key], b[key], t)]));

/**
 * The largest size, and the place, at which the whole map with its walls stays inside `room` and off every box in
 * `keep`, in each of `looks`. Boxes are { left, top, right, bottom } in pixels. `lean` says where to put it if there is a choice, from 0 to 1.
 * `toward`, a point, says so instead: as near to it as can be. `most` is the largest size to try.
 */
export function fit(map, points, looks, room, keep, lean = [0.5, 0.5], toward, most = Infinity) {
  const own = [...new Map(points.map((point) => [point.join(), point])).values()];
  const dots = looks.flatMap((look) => { const { at } = viewOf(map, look, { s: 1, x: 0, y: 0 }); return own.map(([x, y, h]) => at(x, y, h)); });
  const [xs, ys] = [dots.map((d) => d[0]), dots.map((d) => d[1])];
  const edge = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  const placeAt = (s) => {
    const x0 = room.left - edge.left * s, x1 = room.right - edge.right * s;
    const y0 = room.top - edge.top * s, y1 = room.bottom - edge.bottom * s;
    if (x1 < x0 - 0.01 || y1 < y0 - 0.01) return undefined;
    const step = 5, across = Math.max(1, Math.ceil((x1 - x0) / step)), down = Math.max(1, Math.ceil((y1 - y0) / step));
    // Each dot rules out, for each box, the places that would put it there: a rectangle of the places to try. Marking
    // where each one begins and ends, and then summing, counts them all in one pass.
    const [dx, dy, row] = [Math.max(1e-6, (x1 - x0) / across), Math.max(1e-6, (y1 - y0) / down), across + 2], hits = new Int32Array(row * (down + 2));
    for (const box of keep) for (const [p, q] of dots) {
      const i0 = Math.max(0, Math.floor((box.left - p * s - x0) / dx) + 1), i1 = Math.min(across + 1, Math.ceil((box.right - p * s - x0) / dx));
      const j0 = Math.max(0, Math.floor((box.top - q * s - y0) / dy) + 1), j1 = Math.min(down + 1, Math.ceil((box.bottom - q * s - y0) / dy));
      if (i0 >= i1 || j0 >= j1) continue;
      hits[j0 * row + i0]++; hits[j0 * row + i1]--; hits[j1 * row + i0]--; hits[j1 * row + i1]++;
    }
    let best;
    for (let j = 0; j <= down; j++) for (let i = 0; i <= across; i++) {
      const at = j * row + i;
      hits[at] += (i ? hits[at - 1] : 0) + (j ? hits[at - row] : 0) - (i && j ? hits[at - row - 1] : 0);
      if (hits[at]) continue;
      const x = mix(x0, x1, i / across), y = mix(y0, y1, j / down);
      const off = toward ? Math.hypot(x - toward.x, y - toward.y) : Math.hypot(i / across - lean[0], j / down - lean[1]);
      if (!best || off < best.off) best = { s, x, y, off };
    }
    return best;
  };
  // A bigger map may fit where a smaller one just misses, so try each size on the way down, and then look between two.
  const high = Math.min(most, (room.right - room.left) / (edge.right - edge.left), (room.bottom - room.top) / (edge.bottom - edge.top));
  let best, size = high;
  while (!best && size > high / 5) { best = placeAt(size); if (!best) size *= 0.95; }
  if (best && size < high) for (let more = 1.048; more > 1.002; more -= 0.005) { const larger = placeAt(size * more); if (larger) { best = larger; break; } }
  const { s, x, y } = best ?? { s: high, x: (room.left + room.right) / 2, y: (room.top + room.bottom) / 2 };
  return { s, x, y };
}
