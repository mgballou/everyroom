// The first screen. A real map draws itself, a line walks from the start to every room, and then the same map changes
// from one kit to the next on an even beat. Everything is a function of the time, so any moment can be drawn again.
//
// For pictures: ?mine=8 picks the map, and ?at=7.2 stops the clock at 7.2 seconds.
import { clamp, drawInk, drawSheet, drawingOf, placeTags, smooth } from "./draw.js";
import { factsOf, routeOf, wayTo } from "./plan.js";
import { FLAT, TIPPED, between, fit, isSolid, stagesOf, viewOf } from "./view.js";

const $ = (id) => document.getElementById(id);
const sheet = $("sheet"), stage = $("stage"), notes = $("notes"), canvases = { paper: $("paper"), model: $("model"), ink: $("ink") };
const pens = { paper: canvases.paper.getContext("2d"), ink: canvases.ink.getContext("2d") };
const asked = new URLSearchParams(location.search), calm = matchMedia("(prefers-reduced-motion: reduce)");

// Seconds. The plan is drawn, the way is walked to every room, and the finished drawing rests. Then comes one kit each
// beat, and then the plan again, where the way is walked once more.
const DRAWN = 3.3, WALK = [2.9, 5.1], TICK = 0.32, FIRST = 7.7, BEAT = 3.4, AGAIN = 6.4;
// The plan stands up into 3D first. Then the same map is 2D, then 3D again, so that both are seen early.
const ROUND = [2, 0, 3, 4, 1], CYCLE = ROUND.length * BEAT + AGAIN;
/** How long a change takes. The plan standing up is the longest. */
const lengthOf = (from, to) => (isSolid(from) === isSolid(to) ? 1.4 : isSolid(to) ? (from < 0 ? 2.7 : 2.1) : 1.6);
const SHELF = [7, 4, 8, 1, 3, 11, 12, 10, 2, 9, 5, 6];

const isPhone = () => innerWidth < 860;
const boxOf = (element, pad = 0) => {
  const a = element.getBoundingClientRect(), b = sheet.getBoundingClientRect();
  return { left: a.left - b.left - pad, top: a.top - b.top - pad, right: a.right - b.left + pad, bottom: a.bottom - b.top + pad };
};

let seed = +(asked.get("mine") ?? (isPhone() ? 4 : 7));
let plan, facts, route, model, mapFile, size, places, told = [];
let clock = 0, last, playing = !calm.matches, pick, raf = 0, stale = true, peek = 0, peekTo = 0, undo, viewNow;
// The line that a finger or a mouse asks for: its points, how much of it is drawn, and how strong it is.
const asking = { way: undefined, drawn: 0, long: 0, ink: 0, wanted: 0 };

// --- The map ---

const jsonOf = async (url) => { const answer = await fetch(url); if (!answer.ok) throw new Error(`${url}: ${answer.status}`); return answer.json(); };

async function load(next) {
  mapFile = await jsonOf(`maps/mine-${next}.json`);
  seed = next;
  facts = factsOf(mapFile);
  route = routeOf(facts);
  $("title").textContent = `Mine, seed ${seed}`;
  $("size").textContent = `${facts.map.width} × ${facts.map.height} squares`;
  $("rooms").textContent = $("tallied").textContent = facts.map.rooms.length;
  canvases.ink.setAttribute("aria-label", `A map of ${facts.map.rooms.length} rooms, with a line from the start to every one of them.`);
  Object.assign(asking, { way: undefined, ink: 0, wanted: 0 });
  tellNotes();
  layout();
}

async function fill() {
  if (!model) return;
  const mine = seed, scenes = await jsonOf(`maps/mine-${mine}-scenes.json`);
  if (mine !== seed) return;
  // One look at a time, between frames, while the plan is still being drawn.
  const rest = () => new Promise((done) => setTimeout(done, 50));
  await model.setMap(facts, route, scenes, Math.max(0.17, 2 / places.flat.s), isPhone(), rest, () => mine !== seed);
  if (mine !== seed) return;
  // The first drawing of a 3D look can stall a phone, so it is done while the finished plan rests and nothing moves.
  while (mine === seed && playing && !pick && !undo && !asked.has("at") && clock < quietAt() && clock < FIRST) await rest();
  if (mine !== seed) return;
  await model.warm(viewOf(facts.map, places.look, places.tipped), size.model, Math.min(size.ratio, 2), rest);
  if (mine !== seed) return;
  filled = mine;
  wake();
}
let filled, laidIn;

// --- What the notes say, and where they stand ---

function tellNotes() {
  const { farthest, halls, order, from } = facts, rooms = facts.map.rooms, phone = isPhone();
  // Hallways that some of the rooms, but not most, hang on. The note takes one that it can stand near.
  const cuts = halls.filter(({ lost }) => lost.length < rooms.length - 2).sort((a, b) => b.lost.length - a.lost.length);
  // The first thought, crossed out: how far it is as the ruler lies, through the rock.
  const ruler = Math.round(Math.hypot(farthest.spot.x - from.x, farthest.spot.y - from.y));
  const begin = route.ends.get(order[0].room.id).point, start = { x: begin[0] - 0.4, y: begin[1] - 0.4, width: 0.8, height: 0.8 };
  told = [
    { when: 3.1, takes: 1.6, bend: -0.16, tilt: -4, choices: (phone
      ? [["farthest!", ["cross", `${ruler} by ruler`], ["under", `${farthest.steps} on foot`]], [["cross", `${ruler} by ruler`], ["under", `${farthest.steps} on foot`]]]
      : [["the farthest room!", ["cross", `${ruler} squares by ruler`], ["under", `${farthest.steps} on foot`]], ["farthest", "room!", ["cross", `${ruler} by ruler`], ["under", `${farthest.steps} on foot`]]]
    ).map((lines) => ({ lines, ring: farthest.room, round: true })) },
    cuts.length > 0 && { when: phone ? 3.2 : 3.8, takes: 1.5, bend: 0.13, tilt: 3, choices: cuts.flatMap(({ hall, lost }) => {
      const ring = hall.parts[Math.floor(hall.parts.length / 2)], gone = lost.length === 1 ? "a room" : `${lost.length} rooms`;
      // Walls hide the floor of a hall that runs across, once the map is tipped.
      const late = (cuts[0].lost.length - lost.length) * (phone ? 4 : 50) + (ring.width > ring.height ? (phone ? 80 : 90) : 0);
      const lose = `${lost.length === 1 ? "is" : "are"} lost`;
      return (phone ? [["wall this up:", ["cross", "no harm"], ["under", `${gone} ${lose}`]], ["wall this:", ["cross", "no harm"], gone, ["under", lose]], ["wall this:", gone, ["under", lose]]]
        : [["wall this up and", ["under", `${gone} ${lose}`]], ["wall this", "up and", gone, ["under", lose]]]).map((lines, i) => ({ lines, ring, late: late + (phone && i === 2 ? 90 : i * 8) }));
    }) },
    // This one points at nothing, so it may stand wherever the sheet is clear.
    { when: 4.7, takes: 0.7, tilt: -5, choices: (phone ? [["tap any square"], ["tap any", "square"]] : [["point at any square,", "see the way there"], ["point at", "any square"]]).map((lines) => ({ lines, spot: start })) },
  ].filter(Boolean);
  if (phone && cuts.length) told.unshift(...told.splice(1, 1));
  notes.textContent = "";
  told.forEach((note, n) => {
    note.n = n;
    note.element = notes.appendChild(Object.assign(document.createElement("p"), { className: note.choices[0].spot ? "note hint" : "note" }));
  });
}

/** Writes one of a note's choices into the page, and measures it as it stands, tilted, with room for its marks. */
function word(note, choice) {
  if (note.said !== choice) {
    note.said = choice;
    note.element.replaceChildren(...choice.lines.map((line) => Object.assign(document.createElement("span"), { textContent: Array.isArray(line) ? line[1] : line })));
    const { offsetWidth: w, offsetHeight: h } = note.element, a = Math.abs(note.tilt * Math.PI) / 180, isPlan = isPhone();
    choice.own = [w, h];
    choice.wide = w * Math.cos(a) + h * Math.sin(a) + (isPlan ? 4 : 14);
    choice.high = h * Math.cos(a) + w * Math.sin(a) + (isPlan ? 3 : 10);
    choice.marks = [...note.element.children].map((span, i) => ({ span, mark: Array.isArray(choice.lines[i]) ? choice.lines[i][0] : "", x: span.offsetLeft - w / 2, y: span.offsetTop - h / 2, w: span.offsetWidth, h: span.offsetHeight }));
  }
  Object.assign(note, { ring: undefined, round: undefined, spot: undefined }, choice);
}

/** The loop that a note draws round a hallway or a room. */
const loopOf = ({ ring: { x, y, width, height }, round }) => ({
  cx: x + width / 2, cy: y + height / 2, rx: width * (round ? 0.6 : 0.5) + (round ? 0.5 : 1), ry: height * (round ? 0.6 : 0.5) + (round ? 0.5 : 0.9),
});

/** Where a note's line ends: on the loop round what it names, or beside the start. */
function targetOf(note, view, [x, y]) {
  const [gx, gy] = view.under(x, y);
  const { cx, cy, rx, ry } = loopOf(note.ring ? note : { ring: note.spot });
  const [dx, dy] = [gx - cx, gy - cy], k = Math.min(1, 1 / Math.max(0.001, Math.hypot(dx / rx, dy / ry)));
  return view.at(cx + dx * k, cy + dy * k);
}

/** Where on its edge a note's line leaves it, facing `to`. */
function edgeOf({ left, top, right, bottom }, [x, y]) {
  const [cx, cy] = [(left + right) / 2, (top + bottom) / 2], [dx, dy] = [x - cx, y - cy];
  const k = Math.min((right - left) / 2 + 7, 1e9) / Math.max(0.001, Math.abs(dx)), j = ((bottom - top) / 2 + 5) / Math.max(0.001, Math.abs(dy));
  return [cx + dx * Math.min(k, j, 1), cy + dy * Math.min(k, j, 1)];
}

/** Finds each note a clear place near what it names: one for both views if there is a good one, or else one for each. */
function placeNotes(views, keep, room) {
  const dots = views.map((view, i) => [
    ...[...plan.solid, ...(i === 0 && !plan.small ? plan.rim : [])].map(([x, y, h]) => view.at(x, y, h)),
    ...(i === 1 || !plan.small ? [] : plan.sizes.flatMap(({ a, b }) => Array.from({ length: 60 }, (_, k) => view.at(a[0] + ((b[0] - a[0]) * k) / 59, a[1] + ((b[1] - a[1]) * k) / 59)))),
  ]);
  // How many of the dots lie above and left of each 4-pixel cell, so that counting those in a box takes four looks.
  const CELL = 4, across = Math.ceil(size.width / CELL) + 2, down = Math.ceil(size.height / CELL) + 2;
  const sums = dots.map((list) => {
    const sum = new Uint32Array(across * down);
    for (const [x, y] of list) {
      const i = Math.floor(x / CELL) + 1, j = Math.floor(y / CELL) + 1;
      if (i > 0 && j > 0 && i < across && j < down) sum[j * across + i]++;
    }
    for (let j = 1; j < down; j++) for (let i = 1; i < across; i++) sum[j * across + i] += sum[(j - 1) * across + i] + sum[j * across + i - 1] - sum[(j - 1) * across + i - 1];
    return sum;
  });
  const cell = (v, most) => Math.max(0, Math.min(most - 1, Math.round(v / CELL)));
  const holds = (sum, { left, top, right, bottom }) => {
    const [l, t, r, b] = [cell(left, across), cell(top, down) * across, cell(right, across), cell(bottom, down) * across];
    return sum[b + r] - sum[t + r] - sum[b + l] + sum[t + l] > 0;
  };
  const taken = [[...keep], [...keep]], phone = plan.small, step = phone ? 5 : 12, pad = phone ? 2 : 10;
  const find = (note, which) => {
    const { wide: w, high: h } = note, own = note.ring ?? note.spot;
    let best;
    for (let x = room.left; x <= room.right - w; x += step) for (let y = room.top; y <= room.bottom - h; y += step) {
      const box = { left: x - pad, top: y - pad, right: x + w + pad, bottom: y + h + pad };
      if (which.some((i) => holds(sums[i], box))) continue;
      if (which.some((i) => taken[i].some((b) => box.left < b.right && box.right > b.left && box.top < b.bottom && box.bottom > b.top))) continue;
      let cost = 0;
      for (const i of which) {
        if (note.spot) { cost += Math.hypot(x + w / 2 - views[i].place.x, y + h / 2 - views[i].place.y) / 8; continue; }
        const view = views[i], to = targetOf(note, view, [x + w / 2, y + h / 2]), from = edgeOf({ left: x, top: y, right: x + w, bottom: y + h }, to);
        const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
        cost += Math.abs(long - (phone ? 30 : 62)) + (long < (phone ? 13 : 24) ? 300 : 0);
        for (let k = 1; k < 12; k++) {
          const [px, py] = [from[0] + ((to[0] - from[0]) * k) / 12, from[1] + ((to[1] - from[1]) * k) / 12], [gx, gy] = view.under(px, py);
          if (taken[i].some((b) => px > b.left && px < b.right && py > b.top && py < b.bottom)) cost += 150;
          const inOwn = gx > own.x - 1 && gx < own.x + own.width + 1 && gy > own.y - 1 && gy < own.y + own.height + 1;
          if (!inOwn && facts.map.isFloor(Math.floor(gx), Math.floor(gy))) cost += phone ? 45 : 140;
        }
        if (best && cost >= best.cost) break;
      }
      if (best && cost >= best.cost) continue;
      best = { cost, x, y, w, h };
    }
    return best;
  };
  for (const note of told) {
    note.element.hidden = false;
    // Try each thing that it may say, and keep the one that lands nearest. Earlier ones are worth a little more.
    let least = phone ? (note.n === 0 ? 260 : 170) : note.n === 0 ? 520 : 330, chosen;
    note.at = undefined;
    note.only = undefined;
    note.choices.forEach((choice, i) => {
      word(note, choice);
      const both = find(note, [0, 1]), each = [find(note, [0]), find(note, [1])], late = choice.late ?? i * 8;
      // So is staying put.
      if (both && both.cost - 150 + late < least) [least, note.at, chosen] = [both.cost - 150 + late, [both, both], choice];
      if (each[0] && each[1] && each[0].cost + each[1].cost + late < least) [least, note.at, chosen] = [each[0].cost + each[1].cost + late, each, choice];
    });
    // With no good place in one of the two views, a note may still stand in the other.
    if (!chosen) for (const only of [0, 1]) note.choices.forEach((choice, i) => {
      word(note, choice);
      const spot = find(note, [only]), cost = spot && spot.cost + (choice.late ?? i * 8);
      if (spot && cost < least / 2) [least, note.at, chosen, note.only] = [cost * 2, [spot, spot], choice, only];
    });
    if (chosen) word(note, chosen);
    note.element.hidden = !note.at;
    // Later notes keep off this one, its line, and the ring that it draws.
    note.at?.forEach((spot, i) => {
      if (note.only === 1 - i) return;
      const { x, y, w, h } = spot, apart = phone ? 6 : 26;
      taken[i].push({ left: x - apart, top: y - apart, right: x + w + apart, bottom: y + h + apart });
      if (note.spot) return;
      const to = targetOf(note, views[i], [x + w / 2, y + h / 2]), from = edgeOf({ left: x, top: y, right: x + w, bottom: y + h }, to);
      for (let k = 0; k <= 6; k++) {
        const [px, py] = [from[0] + ((to[0] - from[0]) * k) / 6, from[1] + ((to[1] - from[1]) * k) / 6];
        taken[i].push({ left: px - 9, top: py - 9, right: px + 9, bottom: py + 9 });
      }
      if (!note.ring) return;
      const { cx, cy, rx, ry } = loopOf(note), rim = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => views[i].at(cx + rx * a, cy + ry * b));
      const [xs, ys] = [rim.map((p) => p[0]), rim.map((p) => p[1])];
      taken[i].push({ left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) });
    });
  }
  // Where a note stands, the plan leaves the size out.
  const noted = taken[0].slice(keep.length);
  if (!phone) plan.sizes = plan.sizes.filter(({ a, b }) => !Array.from({ length: 13 }, (_, k) => views[0].at(a[0] + ((b[0] - a[0]) * k) / 12, a[1] + ((b[1] - a[1]) * k) / 12))
    .some(([x, y]) => noted.some((box) => x > box.left - 8 && x < box.right + 8 && y > box.top - 8 && y < box.bottom + 8)));
}

// --- Where everything goes ---

function layout() {
  if (!facts) return;
  const began = performance.now();
  const phone = isPhone(), width = sheet.clientWidth, height = sheet.clientHeight;
  plan = drawingOf(facts, route, phone);
  const box = phone ? boxOf(stage) : { left: 30, top: 34, right: width - 34, bottom: height - 30 };
  const room = phone ? { left: 12, right: width - 12, top: box.top + 4, bottom: box.bottom - 2 } : box;
  const keep = phone ? [] : [boxOf(document.querySelector(".words"), 30), boxOf(document.querySelector(".say p"), 18), boxOf(document.querySelector(".acts"), 20), boxOf($("rule"), 22), boxOf($("block"), 18), boxOf(document.querySelector(".name"), 4)];
  const points = [...plan.solid, ...plan.rim, ...plan.ends], onTip = plan.solid;
  // Turn the tipped map to whichever side lets it be larger.
  const turns = [TIPPED.turn, -TIPPED.turn].map((turn) => ({ turn, ...fit(facts.map, onTip, { ...TIPPED, turn }, room, keep, [0.55, 0.5]) }));
  const { turn, ...tipped } = turns[0].s >= turns[1].s * 0.97 ? turns[0] : turns[1];
  places = { flat: fit(facts.map, points, FLAT, room, keep, undefined, tipped), tipped, look: { ...TIPPED, turn } };
  placeTags(plan, places.flat.s);
  const ratio = Math.min(devicePixelRatio || 1, phone ? 2.5 : 2);
  size = { width, height, ratio, model: phone ? { left: 0, top: box.top - 20, width, height: Math.ceil(box.bottom - box.top + 40) } : { left: 0, top: 0, width, height } };
  for (const canvas of [canvases.paper, canvases.ink]) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  }
  Object.assign(canvases.model.style, { left: `${size.model.left}px`, top: `${size.model.top}px`, width: `${size.model.width}px`, height: `${size.model.height}px` });
  placeNotes([viewOf(facts.map, FLAT, places.flat), viewOf(facts.map, places.look, places.tipped)], keep, phone ? { ...room, left: 18, right: width - 14 } : room);
  moveMark(true);
  wake();
  laidIn = Math.round(performance.now() - began);
}

// --- The clock ---

/** Which look is coming in over which, at a time. A look of -1 is the bare plan. `into` counts from the change's start. */
function changeAt(t) {
  if (pick) return { from: pick.from, to: pick.to, p: clamp(pick.t / lengthOf(pick.from, pick.to)), into: Infinity };
  if (t < FIRST) return { from: -1, to: -1, p: 1, into: Infinity };
  const round = (t - FIRST) % CYCLE, n = Math.min(ROUND.length, Math.floor(round / BEAT)), into = round - n * BEAT;
  const from = n === 0 ? -1 : ROUND[n - 1], to = ROUND[n] ?? -1;
  return { from, to, p: clamp(into / lengthOf(from, to)), into };
}

/** How the way stands: how long it has been walked for, in seconds, and how strong it is drawn. */
function walkAt(t, { from, to, p, into }) {
  if (pick) return { walked: Infinity, ink: 1 };
  if (t < FIRST) return { walked: t - WALK[0], ink: 1 };
  if (to >= 0) return { walked: Infinity, ink: 1 };
  // Back at the plan, the old way is rubbed out and walked again.
  return p < 1 ? { walked: Infinity, ink: 1 - p } : { walked: into - lengthOf(from, to) - 0.15, ink: 1 };
}

let shown = -1;
function moveMark(now) {
  const button = document.querySelector(`[data-look="${shown}"]`), mark = $("mark");
  const b = mark.parentElement.getBoundingClientRect();
  if (now || mark.style.opacity === "0") mark.style.transition = "none";
  mark.style.opacity = 1;
  const a = button?.offsetWidth ? button.getBoundingClientRect() : { left: b.left, right: b.left };
  mark.style.transform = `translateX(${(a.left + a.right) / 2 - b.left}px)`;
  mark.offsetWidth;
  mark.style.transition = "";
}

/** alone: only the ink has changed, so the paper and the 3D scene can stay. */
function draw(alone = false) {
  const change = changeAt(clock), { from, to, p } = change, map = facts.map, back = undo ? 1 - smooth(clamp(undo.t)) : 1;
  const { tip, rise, turns } = stagesOf(from, to, p), look = between(FLAT, places.look, tip);
  look.turn += peek * tip;
  const view = viewNow = viewOf(map, look, between(places.flat, places.tipped, tip)), { ratio, width, height } = size;
  const walk = walkAt(clock, change), span = WALK[1] - WALK[0], front = clamp(walk.walked / span) * route.length * back;
  const ticked = (at) => (undo ? clamp((front - at) / 2) : clamp((walk.walked - (at / route.length) * span) / TICK));
  const art = to >= 0 || (from >= 0 && p < 1) ? 1 : 0;
  if (!alone) {
    const bare = (from < 0 ? 1 - clamp(p * 2.5) : 0) + (to < 0 ? clamp(p * 2.5 - 1.5) : 0);
    drawSheet(pens.paper, ratio, width, height, view, plan, Math.min(back, clamp(clock / DRAWN)), Math.min(1, bare), to < 0 || p < 1 ? Math.min(1, (to < 0 ? 1 : (1 - p) * 6), (from < 0 ? 1 : p * 6)) : 0);
    if (model && filled === seed) model.draw(view, size.model, moves() ? Math.min(ratio, finest) : Math.min(ratio, 2), from, to, p);
  }
  // The map turns under the notes, so they lift off while it does.
  const calmly = (1 - smooth(clamp(Math.min(tip, 1 - tip) * 12))) * clamp(back * 2 - 1);
  const pointers = told.filter((note) => note.at).map((note) => {
    const ink = note.only !== undefined && note.only !== Math.round(tip) ? 0 : calmly, t = clamp((clock - note.when) / note.takes);
    const [flat, tipped] = note.at, { wide: w, high: h, element, own: [ow, oh] } = note, x = flat.x + (tipped.x - flat.x) * tip, y = flat.y + (tipped.y - flat.y) * tip;
    const box = { left: x, top: y, right: x + w, bottom: y + h }, middle = [x + w / 2, y + h / 2], target = targetOf(note, view, middle);
    element.style.transform = `translate(${middle[0] - ow / 2}px, ${middle[1] - oh / 2}px) rotate(${note.tilt}deg)`;
    element.style.opacity = t > 0 ? ink : 0;
    // First the loop, then its line, and then the words, one after the other, each with its mark.
    const a = (note.tilt * Math.PI) / 180, marks = [];
    let begin = note.ring ? 0.42 : 0;
    const unit = (note.ring ? 0.58 : 0.8) / note.marks.reduce((sum, { mark }) => sum + (mark ? 1.5 : 1), 0);
    for (const each of note.marks) {
      const written = clamp((t - begin) / unit), after = clamp((t - begin - unit) / (unit * 0.5));
      begin += unit * (each.mark ? 1.5 : 1);
      each.span.style.clipPath = written >= 1 ? "none" : `inset(-20% ${(1 - written) * 100}% -20% -5%)`;
      if (each.mark) {
        const turn = (u, v) => [middle[0] + u * Math.cos(a) - v * Math.sin(a), middle[1] + u * Math.sin(a) + v * Math.cos(a)];
        marks.push({ mark: each.mark, t: after, at: (u, v) => turn(each.x + each.w * u, each.y + each.h * v), wide: each.w });
      }
    }
    return { from: edgeOf(box, target), to: target, bend: note.bend, ink, n: note.n + 1, marks, loop: note.ring && { ...loopOf(note), round: note.round, turn: Math.atan2(y - target[1], x - target[0]) },
      drawn: note.ring ? clamp((t - 0.26) / 0.16) : 0, looped: clamp(t / 0.3) };
  });
  const hidden = filled !== seed ? 0 : turns ? clamp(rise * 4) : isSolid(to) ? 1 : 0;
  drawInk(pens.ink, ratio, width, height, view, route, plan, {
    front, ticked, hidden, art: art * (from < 0 ? p : 1), pale: (from === 0 ? 1 - p : 0) + (to === 0 ? p : 0), way: walk.ink, asking,
  }, pointers);
  showSteps(view);
  const reached = facts.order.filter(({ room }) => walk.ink > 0.5 && front > 0 && front >= route.ends.get(room.id).at - 0.01).length;
  if ($("count").textContent !== String(reached)) $("count").textContent = $("tally").textContent = reached;
  // The mark moves when the art lands, or at once if one picked it.
  const up = pick || p > (turns ? 0.45 : 0.3) ? to : from;
  if (shown !== up) {
    shown = up;
    for (const button of document.querySelectorAll("[data-look]")) button.setAttribute("aria-pressed", String(+button.dataset.look === up));
    moveMark(calm.matches);
  }
}

/** When the plan is finished: the last tick is made and the last note is written. */
const quietAt = () => Math.max(WALK[1] + TICK, ...told.map((note) => note.when + note.takes)) + 0.1;

/** Whether the page moves at this time. Between two changes nothing does, and nothing is drawn. */
function moves() {
  if (Math.abs(peekTo - peek) > 0.05 || undo) return true;
  if (pick) return pick.t < lengthOf(pick.from, pick.to);
  if (clock < FIRST) return clock < quietAt();
  const { from, to, into } = changeAt(clock);
  return into < lengthOf(from, to) + (to < 0 ? 0.3 + WALK[1] - WALK[0] + TICK : 0.1);
}

// If the frames come late while the 3D scene moves, it is drawn coarser until it stops. Then it is drawn sharp again.
let finest = 2, frames = [];
function pace(gap) {
  if (gap > 250) return;
  frames.push(gap);
  if (frames.length < 12) return;
  if (frames.sort((a, b) => a - b)[6] > 24) finest = Math.max(1, finest * 0.8);
  frames = [];
}

function tick(now) {
  raf = 0;
  const step = last === undefined ? 0 : Math.min(0.05, (now - last) / 1000);
  const before = moves(), change = clock >= FIRST || pick ? changeAt(clock) : undefined;
  if (last !== undefined && before && change?.p < 1 && (isSolid(change.from) || isSolid(change.to))) pace(now - last);
  last = now;
  if (undo) { undo.t += step / 0.75; if (undo.t >= 1) undo.done(); }
  else if (pick) {
    pick.t += step * (pick.fast ?? 1);
    if (pick.done && pick.t >= lengthOf(pick.from, pick.to)) pick.done();
  } else if (playing) {
    // Hold at the drawn plan until the art is here.
    const ready = model && filled === seed;
    clock = clock < FIRST && !ready ? Math.min(FIRST - 0.01, clock + step) : clock + step;
  } else if (clock < FIRST - 0.01) clock = Math.min(FIRST - 0.01, clock + step);
  peek += (peekTo - peek) * Math.min(1, step * 9);
  const inking = askOn(step);
  if (stale || before || moves()) { stale = false; draw(); } else if (inking) draw(true);
  const waiting = !playing && !pick && !undo && clock >= FIRST - 0.01;
  if (!frozen && document.visibilityState === "visible" && inSight && (moves() || inking || (playing && !pick) || !waiting && !pick)) raf = requestAnimationFrame(tick);
  else last = undefined;
}

function wake() { stale = true; if (!raf && places) raf = requestAnimationFrame(tick); }

let frozen = false, inSight = true;
new IntersectionObserver(([entry]) => { inSight = entry.isIntersecting; if (inSight) wake(); }).observe(sheet);
document.addEventListener("visibilitychange", () => { last = undefined; wake(); });

// --- What one can do ---

function setPlaying(on) {
  playing = on;
  $("hold").classList.toggle("off", !on);
  $("hold").setAttribute("aria-label", on ? "Pause" : "Play");
}

for (const button of document.querySelectorAll("[data-look]")) button.addEventListener("click", () => {
  const to = +button.dataset.look, { from: older, to: now, p } = changeAt(clock);
  setPlaying(false);
  if (clock < FIRST) clock = FIRST;
  if (undo) return;
  if (to !== now) { const from = p < 0.5 && older !== to ? older : now; pick = { from, to, t: calm.matches ? lengthOf(from, to) : 0 }; }
  else if (!pick) pick = { from: older, to: now, t: p * lengthOf(older, now) };
  wake();
});

$("hold").addEventListener("click", () => {
  if (playing) {
    const { from, to, p } = changeAt(clock);
    if (clock >= FIRST) pick = { from, to, t: p * lengthOf(from, to) };
    setPlaying(false);
  } else {
    // Go on from the look that is up, at the start of its rest.
    if (pick) clock = FIRST + (pick.to < 0 ? CYCLE - 0.6 : ROUND.indexOf(pick.to) * BEAT + 2.8);
    pick = undefined;
    setPlaying(true);
  }
  wake();
});

$("next").addEventListener("click", async () => {
  if (undo || pick?.done) return;
  const next = SHELF[(SHELF.indexOf(seed) + 1) % SHELF.length];
  // The old map folds down to its plan, and the pen takes the plan back.
  if (!calm.matches) {
    setPlaying(false);
    asking.wanted = 0;
    if (shown >= 0) await new Promise((done) => { pick = { from: shown, to: -1, t: 0, fast: 1.9, done }; wake(); });
    pick = undefined;
    clock = Math.min(clock, FIRST - 0.01);
    await new Promise((done) => { undo = { t: 0, done }; wake(); });
  }
  undo = pick = undefined;
  shown = -2;
  filled = undefined;
  canvases.model.style.opacity = 0;
  await load(next);
  clock = calm.matches ? FIRST - 0.01 : 0;
  setPlaying(!calm.matches && Boolean(model));
  await fill();
  canvases.model.style.opacity = 1;
  if (calm.matches && model) { pick = { from: -1, to: 2, t: 9 }; clock = FIRST; }
  wake();
});

// Point at a square, or tap one, and the way there from the start draws itself, with its steps counted.

const steps = notes.parentElement.insertBefore(Object.assign(document.createElement("p"), { className: "note steps" }), notes);
const partOf = (points) => points.slice(1).map((to, i) => Math.hypot(to[0] - points[i][0], to[1] - points[i][1]));

function ask(event) {
  if (!viewNow || undo || clock < DRAWN || event.target.closest("a, button, .words, .rule, .say, .block, header")) { asking.wanted = 0; return wake(); }
  const box = sheet.getBoundingClientRect();
  askAt(event.clientX - box.left, event.clientY - box.top);
}

/** Asks for the way to the square under a point of the page. */
function askAt(px, py) {
  const [gx, gy] = viewNow.under(px, py);
  let best;
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
    const [i, j] = [Math.floor(gx) + x, Math.floor(gy) + y], off = Math.hypot(i + 0.5 - gx, j + 0.5 - gy);
    if (facts.steps.has(`${i},${j}`) && off < 1.5 && (!best || off < best.off)) best = { i, j, off };
  }
  if (!best) { asking.wanted = 0; return wake(); }
  const key = `${best.i},${best.j}`;
  if (asking.key !== key || !asking.way) {
    const way = wayTo(facts, best.i, best.j), old = asking.ink > 0.05 && asking.way ? asking.way.points : [];
    // Keep what the old way and the new one share, and draw on from there.
    const same = way.points.findIndex((at, i) => String(at) !== String(old[i])), parts = partOf(way.points);
    const kept = parts.slice(0, Math.max(0, (same < 0 ? way.points.length : same) - 1)).reduce((sum, long) => sum + long, 0);
    Object.assign(asking, { key, way, long: parts.reduce((sum, each) => sum + each, 0), drawn: Math.min(asking.drawn, kept) });
    steps.textContent = `${way.steps} ${way.steps === 1 ? "step" : "steps"}`;
  }
  asking.wanted = 1;
  wake();
}

/** Moves the asked way on by a frame. Says whether it changed. */
function askOn(step) {
  if (!asking.way || (asking.wanted === 0 && asking.ink === 0)) return false;
  const { drawn, ink, long, wanted } = asking;
  if (calm.matches) Object.assign(asking, { drawn: long, ink: wanted });
  else Object.assign(asking, { drawn: Math.min(long, drawn + step * Math.max(26, (long - drawn) * 7)), ink: clamp(ink + (wanted ? step * 9 : -step * 3)) });
  if (asking.ink === 0) Object.assign(asking, { drawn: 0, key: undefined });
  return asking.drawn !== drawn || asking.ink !== ink;
}

function showSteps(view) {
  const { way, ink, drawn, long } = asking;
  steps.style.opacity = way && drawn > long * 0.75 ? ink : 0;
  if (!way || ink === 0) return;
  const [x, y] = view.at(...way.points.at(-1)), w = steps.offsetWidth, h = steps.offsetHeight, left = x + w + 24 > size.width;
  steps.style.transform = `translate(${left ? x - w - 16 : x + 16}px, ${Math.max(4, y - h - 14)}px) rotate(-3deg)`;
}

let tapped, rest;
sheet.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse" || held !== undefined) return;
  // A standing map leans a little toward the mouse.
  if (!calm.matches && isSolid(shown)) peekTo = (0.5 - event.clientX / innerWidth) * 9;
  ask(event);
});
sheet.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse") { asking.wanted = peekTo = 0; wake(); } });
sheet.addEventListener("pointerdown", (event) => { tapped = [event.clientX, event.clientY]; });
sheet.addEventListener("pointerup", (event) => {
  if (event.pointerType === "mouse" || !tapped || Math.hypot(event.clientX - tapped[0], event.clientY - tapped[1]) > 9) return;
  ask(event);
  clearTimeout(rest);
  rest = setTimeout(() => { asking.wanted = 0; wake(); }, 4200);
});

// Drag the tipped map sideways to look round it. It swings back when let go.
let held;
sheet.addEventListener("pointerdown", (event) => { if (!event.target.closest("a, button")) held = event.clientX; });
addEventListener("pointermove", (event) => { if (held !== undefined) { peekTo = Math.max(-20, Math.min(20, (event.clientX - held) * 0.12)); if (isSolid(shown)) wake(); } });
for (const name of ["pointerup", "pointercancel"]) addEventListener(name, () => { if (held !== undefined) { held = undefined; peekTo = 0; wake(); } });

let resized;
addEventListener("resize", () => {
  // A phone's address bar changes the height alone as one scrolls. The sheet doesn't.
  if (size && size.width === sheet.clientWidth && size.height === sheet.clientHeight) return;
  cancelAnimationFrame(resized);
  resized = requestAnimationFrame(layout);
});

// --- Start ---

let late = false;
const fonts = Promise.race([
  Promise.all([document.fonts.load("20px 'Routed Gothic'"), document.fonts.load("20px 'Everyroom Hand'")]),
  new Promise((done) => setTimeout(() => { late = true; done(); }, 1200)),
]).catch(() => {});
await fonts;
const inTime = !late;
if (calm.matches) { clock = FIRST - 0.01; setPlaying(false); }
await load(seed);
if (!inTime) document.fonts.ready.then(layout);
try {
  const { createModel } = await import("./model.js");
  model = await createModel(canvases.model);
  await fill();
  if (calm.matches) { pick = { from: -1, to: 2, t: 9 }; clock = FIRST; }
} catch (error) {
  // Without 3D the drawing stands on its own.
  model = undefined;
  $("rule").hidden = true;
  sheet.classList.add("flat");
  setPlaying(false);
  console.warn("The page shows the drawing only.", error);
  layout();
}
if (asked.has("at")) { frozen = true; clock = +asked.get("at"); }
wake();
globalThis.hero = {
  /** Draws the page as it is `t` seconds after it opens, and stops the clock there. asked: a point that one taps. */
  at(t, asked) {
    frozen = true;
    pick = undefined;
    clock = t;
    asking.ink = 0;
    draw();
    if (!asked) return;
    askAt(...asked);
    Object.assign(asking, { ink: asking.wanted, drawn: asking.long });
    draw(true);
  },
  get state() { return { seed, clock, shown, ready: filled === seed, laidIn, finest, places, notes: told.map(({ element, at }) => [[...element.children].map((span) => span.textContent).join(" / "), at]), asked: asking.way?.steps }; },
};
