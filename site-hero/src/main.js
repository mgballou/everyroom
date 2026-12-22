// The first screen. A real map draws itself, a line walks from the start to every room, and then the same map changes
// from one kit to the next on an even beat. Everything is a function of the time, so any moment can be drawn again.
//
// For pictures: ?mine=8 picks the map, and ?at=7.2 stops the clock at 7.2 seconds.
import { clamp, drawInk, drawSheet, drawingOf, placeTags, smooth } from "./draw.js";
import { factsOf, routeOf } from "./plan.js";
import { FLAT, TIPPED, between, fit, viewOf } from "./view.js";

const $ = (id) => document.getElementById(id);
const sheet = $("sheet"), stage = $("stage"), notes = $("notes"), canvases = { paper: $("paper"), model: $("model"), ink: $("ink") };
const pens = { paper: canvases.paper.getContext("2d"), ink: canvases.ink.getContext("2d") };
const asked = new URLSearchParams(location.search), calm = matchMedia("(prefers-reduced-motion: reduce)");

// Seconds. The plan is drawn, then the way is walked, and then comes one kit each beat.
const DRAWN = 1.9, WALK = [1.4, 3.4], FIRST = 3.7, BEAT = 2.4, CHANGE = 1.2;
// The kits in the order that they come: 2D, then 3D at once, so that both are seen early.
const ROUND = [0, 2, 3, 1], LOOKS = ROUND.length;
const SHELF = [7, 4, 8, 1, 3, 11, 12, 10, 2, 9, 5, 6];

const isPhone = () => innerWidth < 860;
const boxOf = (element, pad = 0) => {
  const a = element.getBoundingClientRect(), b = sheet.getBoundingClientRect();
  return { left: a.left - b.left - pad, top: a.top - b.top - pad, right: a.right - b.left + pad, bottom: a.bottom - b.top + pad };
};

let seed = +(asked.get("mine") ?? (isPhone() ? 4 : 7));
let plan, facts, route, model, mapFile, size, places, told = [];
let clock = 0, last, playing = !calm.matches, pick, raf = 0, stale = true, peek = 0, peekTo = 0;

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
  tellNotes();
  layout();
}

async function fill() {
  if (!model) return;
  const mine = seed, scenes = await jsonOf(`maps/mine-${mine}-scenes.json`);
  if (mine !== seed) return;
  model.setMap(facts, route, scenes, Math.max(0.17, 2 / places.flat.s));
  filled = mine;
  wake();
}
let filled, laidIn;

// --- What the notes say, and where they stand ---

function tellNotes() {
  const { farthest, halls, order } = facts, rooms = facts.map.rooms, phone = isPhone();
  // Hallways that some of the rooms, but not most, hang on. The note takes one that it can stand near.
  const cuts = halls.filter(({ lost }) => lost.length < rooms.length - 2).sort((a, b) => b.lost.length - a.lost.length);
  const item = order.filter(({ room }) => room.jobs.includes("item") && room !== farthest.room).at(-1);
  told = [
    cuts.length > 0 && { when: 0.5, bend: 0.12, choices: cuts.flatMap(({ hall, lost }) => {
      const ring = hall.parts[Math.floor(hall.parts.length / 2)];
      // Walls hide the floor of a hall that runs across, once the map is tipped.
      const late = (cuts[0].lost.length - lost.length) * (phone ? 4 : 50) + (ring.width > ring.height ? (phone ? 80 : 90) : 0);
      return (lost.length === 1 ? ["wall up this hall and\na room is lost", "wall up this\nhall and a\nroom is lost"]
        : [`wall up this hall and\n${lost.length} rooms are lost`, `wall up this\nhall and ${lost.length}\nrooms are lost`]).map((text) => ({ text, ring, late }));
    }) },
    { when: 0.85, bend: -0.14, choices: phone
      ? [`farthest room:\n${farthest.steps} steps`, `farthest\nroom:\n${farthest.steps} steps`].map((text) => ({ text, room: farthest.room }))
      : [`the farthest room: ${farthest.steps} steps,\nand the line gets there`, `the farthest room:\n${farthest.steps} steps, and the\nline gets there`].map((text) => ({ text, room: farthest.room })) },
    !phone && item && { art: true, bend: 0.14, choices: [{ text: "same square,\nnew art each time", room: item.room }] },
  ].filter(Boolean);
  notes.textContent = "";
  told.forEach((note, n) => {
    note.n = n;
    note.tilt = [-2.5, 1.5, -1.5][n];
    note.element = notes.appendChild(Object.assign(document.createElement("p"), { className: "note", textContent: note.choices[0].text }));
  });
}

/** Where a note's line ends: inside the room, on the side of the note, or on the ring round a hallway. */
function targetOf(note, view, [x, y]) {
  const box = note.ring ?? note.room, [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2], [gx, gy] = view.under(x, y);
  const [hw, hh] = note.ring ? [box.width / 2 + 0.85, box.height / 2 + 0.75] : [box.width / 2 - 0.9, box.height / 2 - 0.9];
  const [dx, dy] = [gx - cx, gy - cy], k = Math.min(1, hw / Math.max(0.001, Math.abs(dx)), hh / Math.max(0.001, Math.abs(dy))) * (note.ring ? 1 : 0.8);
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
    ...[...plan.solid, ...(i === 0 ? plan.rim : [])].map(([x, y, h]) => view.at(x, y, h)),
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
    const { offsetWidth: w, offsetHeight: h } = note.element, own = note.ring ?? note.room;
    let best;
    for (let x = room.left; x <= room.right - w; x += step) for (let y = room.top; y <= room.bottom - h; y += step) {
      const box = { left: x - pad, top: y - pad, right: x + w + pad, bottom: y + h + pad };
      if (which.some((i) => holds(sums[i], box))) continue;
      if (which.some((i) => taken[i].some((b) => box.left < b.right && box.right > b.left && box.top < b.bottom && box.bottom > b.top))) continue;
      let cost = 0;
      for (const i of which) {
        const view = views[i], to = targetOf(note, view, [x + w / 2, y + h / 2]), from = edgeOf({ left: x, top: y, right: x + w, bottom: y + h }, to);
        const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
        cost += Math.abs(long - (phone ? 30 : 62)) + (long < (phone ? 13 : 24) ? 300 : 0);
        // An arrow keeps off the tick in the room.
        if (note.room) {
          const [ex, ey] = view.at(...route.ends.get(note.room.id).point);
          if (Math.hypot(to[0] - ex - 5, to[1] - ey + 7) < (phone ? 16 : 28)) cost += 150;
        }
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
    let least = phone ? (note.n === 0 ? 200 : 130) : 330, chosen;
    note.at = undefined;
    note.only = undefined;
    note.choices.forEach((choice, i) => {
      Object.assign(note, { ring: undefined, room: undefined }, choice);
      note.element.textContent = choice.text;
      const both = find(note, [0, 1]), each = [find(note, [0]), find(note, [1])], late = i * 8 + (choice.late ?? 0);
      // So is staying put.
      if (both && both.cost - 60 + late < least) [least, note.at, chosen] = [both.cost - 60 + late, [both, both], choice];
      if (each[0] && each[1] && each[0].cost + each[1].cost + late < least) [least, note.at, chosen] = [each[0].cost + each[1].cost + late, each, choice];
    });
    // With no good place in one of the two views, a note may still stand in the other.
    if (!chosen) for (const only of [0, 1]) note.choices.forEach((choice, i) => {
      Object.assign(note, { ring: undefined, room: undefined }, choice);
      note.element.textContent = choice.text;
      const spot = find(note, [only]), cost = spot && spot.cost + i * 8 + (choice.late ?? 0);
      if (spot && cost < least / 2) [least, note.at, chosen, note.only] = [cost * 2, [spot, spot], choice, only];
    });
    if (chosen) note.element.textContent = Object.assign(note, { ring: undefined, room: undefined }, chosen).text;
    note.element.hidden = !note.at;
    // Later notes keep off this one, its line, and the ring that it draws.
    note.at?.forEach((spot, i) => {
      if (note.only === 1 - i) return;
      const { x, y, w, h } = spot, to = targetOf(note, views[i], [x + w / 2, y + h / 2]), from = edgeOf({ left: x, top: y, right: x + w, bottom: y + h }, to);
      const apart = phone ? 6 : 26;
      taken[i].push({ left: x - apart, top: y - apart, right: x + w + apart, bottom: y + h + apart });
      for (let k = 0; k <= 6; k++) {
        const [px, py] = [from[0] + ((to[0] - from[0]) * k) / 6, from[1] + ((to[1] - from[1]) * k) / 6];
        taken[i].push({ left: px - 9, top: py - 9, right: px + 9, bottom: py + 9 });
      }
      if (!note.ring) return;
      const { x: a, y: b, width: c, height: d } = note.ring, rim = [[a - 1, b - 1], [a + c + 1, b - 1], [a - 1, b + d + 1], [a + c + 1, b + d + 1]].map((p) => views[i].at(...p));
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

const isTipped = (look) => (look >= 2 ? 1 : 0);

/** Which look is coming in over which, at a time. A look of -1 is the bare plan. */
function changeAt(t) {
  if (pick) return { from: pick.from, to: pick.to, p: clamp(pick.t / CHANGE) };
  if (t < FIRST) return { from: -1, to: -1, p: 1 };
  const beat = Math.floor((t - FIRST) / BEAT), into = t - FIRST - beat * BEAT;
  return { from: beat === 0 ? -1 : ROUND[(beat - 1) % LOOKS], to: ROUND[beat % LOOKS], p: clamp(into / CHANGE) };
}

let shown = -1;
function moveMark(now) {
  const button = document.querySelector(`[data-look="${shown}"]`), mark = $("mark");
  // The phone has no stop for the plan, so there the mark waits at the start of the rule.
  const b = mark.parentElement.getBoundingClientRect();
  if (now || mark.style.opacity === "0") mark.style.transition = "none";
  mark.style.opacity = 1;
  const a = button?.offsetWidth ? button.getBoundingClientRect() : { left: b.left, right: b.left };
  mark.style.transform = `translateX(${(a.left + a.right) / 2 - b.left}px)`;
  mark.offsetWidth;
  mark.style.transition = "";
}

function draw() {
  const { from, to, p } = changeAt(clock), eased = smooth(p), map = facts.map;
  const tip = isTipped(from) + (isTipped(to) - isTipped(from)) * eased;
  const look = between(FLAT, places.look, tip);
  look.turn += peek * tip;
  const view = viewOf(map, look, between(places.flat, places.tipped, tip)), { ratio, width, height } = size;
  const walked = clamp((clock - WALK[0]) / (WALK[1] - WALK[0]));
  const front = (walked < 0.5 ? walked * 0.8 + walked * walked * 0.4 : walked) * route.length;
  const art = to >= 0 || (from >= 0 && p < 1) ? 1 : 0;
  const bare = (from < 0 ? 1 - clamp(p * 2.5) : 0) + (to < 0 ? clamp(p * 2.5 - 1.5) : 0);
  drawSheet(pens.paper, ratio, width, height, view, plan, clamp(clock / DRAWN), Math.min(1, bare), to < 0 || p < 1 ? Math.min(1, (to < 0 ? 1 : (1 - p) * 6), (from < 0 ? 1 : p * 6)) : 0);
  if (model && filled === seed) model.draw(view, size.model, Math.min(ratio, 2), from, to, p);
  // The map turns under the notes, so they lift off while it does.
  const calmly = 1 - smooth(clamp(Math.min(tip, 1 - tip) * 12));
  const pointers = told.filter((note) => note.at).map((note) => {
    const ink = note.only !== undefined && note.only !== Math.round(tip) ? 0 : calmly;
    const begun = note.art ? FIRST + 0.7 : WALK[0] + (WALK[1] - WALK[0]) * note.when, t = clamp((clock - begun) / 0.55);
    const [flat, tipped] = note.at, { w, h } = flat, x = flat.x + (tipped.x - flat.x) * tip, y = flat.y + (tipped.y - flat.y) * tip, box = { left: x, top: y, right: x + w, bottom: y + h };
    const target = targetOf(note, view, [x + w / 2, y + h / 2]);
    note.element.style.transform = `translate(${x}px, ${y}px) rotate(${note.tilt}deg)`;
    note.element.classList.toggle("on", t > (note.ring ? 0.5 : 0) && !(note.art && shown < 0));
    note.element.style.color = `rgba(255, 194, 77, ${ink})`;
    note.element.style.textShadow = ink < 1 ? "none" : "";
    return { from: edgeOf(box, target), to: target, bend: note.bend, ink, t: note.art && shown < 0 ? 0 : t, n: note.n + 1, ring: note.ring && { ...note.ring, turn: Math.atan2(y - target[1], x - target[0]) } };
  });
  const solid = Math.max(from >= 2 ? 1 - p : 0, to >= 2 ? p : 0);
  drawInk(pens.ink, ratio, width, height, view, route, plan, { front, hidden: filled === seed ? clamp(solid * 1.6) : 0, art: art * (from < 0 ? p : 1), pale: (from === 0 ? 1 - p : 0) + (to === 0 ? p : 0) }, pointers);
  const reached = facts.order.filter(({ room }) => front >= route.ends.get(room.id).at - 0.01 && front > 0).length;
  if ($("count").textContent !== String(reached)) $("count").textContent = $("tally").textContent = reached;
  // The mark moves when the art lands, or at once if one picked it.
  const up = pick || p > 0.3 ? to : from;
  if (shown !== up) {
    shown = up;
    for (const button of document.querySelectorAll("[data-look]")) button.setAttribute("aria-pressed", String(+button.dataset.look === up));
    moveMark(calm.matches);
  }
}

/** Whether anything on the page moves at this time. Between two changes nothing does, and nothing is drawn. */
function moves() {
  if (Math.abs(peekTo - peek) > 0.05) return true;
  if (pick) return pick.t < CHANGE;
  if (clock < FIRST) return clock < WALK[1] + 1;
  return (clock - FIRST) % BEAT < CHANGE + 0.1 || clock < FIRST + 2;
}

function tick(now) {
  raf = 0;
  const step = last === undefined ? 0 : Math.min(0.05, (now - last) / 1000);
  last = now;
  const before = moves();
  if (pick) pick.t += step;
  else if (playing) {
    // Hold at the drawn plan until the art is here.
    const ready = model && filled === seed;
    clock = clock < FIRST && !ready ? Math.min(FIRST - 0.01, clock + step) : clock + step;
  } else if (clock < FIRST - 0.01) clock = Math.min(FIRST - 0.01, clock + step);
  peek += (peekTo - peek) * Math.min(1, step * 9);
  if (stale || before || moves()) { stale = false; draw(); }
  const waiting = !playing && !pick && clock >= FIRST - 0.01;
  if (!frozen && document.visibilityState === "visible" && inSight && (moves() || (playing && !pick) || !waiting && !pick)) raf = requestAnimationFrame(tick);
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
  if (to !== now) pick = { from: p < 0.5 && older !== to ? older : now, to, t: calm.matches ? CHANGE : 0 };
  else if (!pick) pick = { from: older, to: now, t: p * CHANGE };
  wake();
});

$("hold").addEventListener("click", () => {
  if (playing) {
    const { from, to, p } = changeAt(clock);
    if (clock >= FIRST) pick = { from, to, t: p * CHANGE };
    setPlaying(false);
  } else {
    // Go on from the look that is up, at the start of its rest.
    if (pick) clock = FIRST + (pick.to < 0 ? 0 : (ROUND.indexOf(pick.to) + LOOKS) * BEAT + CHANGE);
    pick = undefined;
    setPlaying(true);
  }
  wake();
});

$("next").addEventListener("click", async () => {
  const next = SHELF[(SHELF.indexOf(seed) + 1) % SHELF.length];
  pick = undefined;
  shown = -2;
  filled = undefined;
  canvases.model.style.opacity = 0;
  await load(next);
  clock = calm.matches ? WALK[1] + 1 : 0;
  setPlaying(!calm.matches && Boolean(model));
  await fill();
  canvases.model.style.opacity = 1;
  if (calm.matches && model) { pick = { from: -1, to: 2, t: CHANGE }; clock = FIRST + 2; }
  wake();
});

// Drag the tipped map sideways to look round it. It swings back when let go.
let held;
sheet.addEventListener("pointerdown", (event) => { if (!event.target.closest("a, button")) held = event.clientX; });
addEventListener("pointermove", (event) => { if (held !== undefined) { peekTo = Math.max(-20, Math.min(20, (event.clientX - held) * 0.12)); if (isTipped(shown)) wake(); } });
for (const name of ["pointerup", "pointercancel"]) addEventListener(name, () => { if (held !== undefined) { held = undefined; peekTo = 0; wake(); } });

let resized;
addEventListener("resize", () => {
  // A phone's address bar changes the height alone as one scrolls. The sheet doesn't.
  if (size && size.width === sheet.clientWidth && size.height === sheet.clientHeight) return;
  cancelAnimationFrame(resized);
  resized = requestAnimationFrame(layout);
});

// --- Start ---

const fonts = Promise.race([
  Promise.all([document.fonts.load("20px 'Routed Gothic'"), document.fonts.load("20px 'Everyroom Hand'")]),
  new Promise((done) => setTimeout(done, 1200)),
]).catch(() => {});
await fonts;
if (calm.matches) { clock = WALK[1] + 1; setPlaying(false); }
await load(seed);
document.fonts.ready.then(layout);
try {
  const { createModel } = await import("./model.js");
  model = await createModel(canvases.model);
  await fill();
  if (calm.matches) { pick = { from: -1, to: 2, t: CHANGE }; clock = FIRST + 2; }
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
  /** Draws the page as it is `t` seconds after it opens, and stops the clock there. */
  at(t) { frozen = true; pick = undefined; clock = t; draw(); },
  get state() { return { seed, clock, shown, ready: filled === seed, laidIn, places, notes: told.map(({ element, at }) => [element.textContent, at]) }; },
};
