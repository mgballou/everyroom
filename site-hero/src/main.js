// The first screen. A real map draws itself, a line walks from the start to every room, and then the same map changes
// from one kit to the next on an even beat. Everything is a function of the time, so any moment can be drawn again.
//
// For pictures: ?mine=8 picks the map, and ?at=7.2 stops the clock at 7.2 seconds. ?debug=1 shows how the last 30
// seconds went. ?in=a, ?in=b and ?in=c try other ways into the walk.
import { STRAY, clamp, drawGrid, drawInk, drawSheet, drawingOf, placeTags, sidesOf, smooth, wobble } from "./draw.js";
import { liveOrder } from "./order.ts";
import { entrance } from "./entrance.ts";
import { hallControls } from "./halls.ts";
import { factsOf, routeOf, wayTo } from "./plan.js";
import { FLAT, TIPPED, between, fit, isSolid, stagesOf, viewOf } from "./view.js";

const $ = (id) => document.getElementById(id);
const sheet = $("sheet"), stage = $("stage"), notes = $("notes"), canvases = { grid: $("grid"), paper: $("paper"), model: $("model"), ink: $("ink") };
const pens = Object.fromEntries(["grid", "paper", "ink"].map((name) => [name, canvases[name].getContext("2d")]));
const asked = new URLSearchParams(location.search), calm = matchMedia("(prefers-reduced-motion: reduce)");

// Degrees that a standing map turns: a little toward a mouse, and more when dragged.
const LEAN = 4.5, SWING = 20;
// The most that the clock moves in one frame, in seconds.
const LEAP = 0.25;
// Seconds. The plan is drawn, the way is walked to every room, and the finished drawing rests. Then comes one kit each
// beat, and then the plan again, where the way is walked once more.
const DRAWN = 3.3, WALK = [2.9, 5.1], TICK = 0.32, FIRST = 7.7, BEAT = 3.4, AGAIN = 6.4;
// The plan stands up into 3D first. Then the same map is 2D, then 3D again, so that both are seen early.
const ROUND = [2, 0, 5, 6, 4, 3, 1], CYCLE = ROUND.length * BEAT + AGAIN;
/** How long a change takes. The plan standing up is the longest. */
const lengthOf = (from, to) => (isSolid(from) === isSolid(to) ? 1.4 : isSolid(to) ? (from < 0 ? 2.7 : 2.1) : 1.6);
const mine = asked.has("mine");
// One of the other ways in, if the page was asked for one, and the small picture of the walk that the first of them shows.
const wayKind = document.querySelector(".way") && asked.get("in");
let ways, small, kept;

// A finger taps and a mouse clicks.
const press = matchMedia("(pointer: coarse)").matches ? "tap" : "click";
for (const each of document.querySelectorAll(".press")) each.textContent = press === "tap" ? "Tap" : "Click";
const isPhone = () => innerWidth < 860;
const boxOf = (element, pad = 0, a = element.getBoundingClientRect()) => {
  const b = sheet.getBoundingClientRect();
  return { left: a.left - b.left - pad, top: a.top - b.top - pad, right: a.right - b.left + pad, bottom: a.bottom - b.top + pad };
};

let seed = Number(asked.get("mine"));
let halls, plan, facts, route, model, size, places, told = [], noted = true;
let clock = 0, last, playing = !calm.matches, pick, raf = 0, stale = true, peek = 0, peekTo = 0, redraw, viewNow;
// What went wrong last, for ?debug=1. The page goes on.
let wrong;
const slip = (error) => { const words = `${error?.message ?? error} ${String(error?.stack).match(/[\w-]+\.js:\d+:\d+/)?.[0] ?? ""}`; if (wrong !== words) console.warn("The page goes on after:", error); wrong = words; };
addEventListener("error", (event) => { wrong = `${event.message} ${event.filename?.split("/").pop()}:${event.lineno}:${event.colno}`; });
addEventListener("unhandledrejection", (event) => { wrong = String(event.reason?.message ?? event.reason); });
// The line that a finger or a mouse asks for: its points, how much of it is drawn, and how strong it is.
const asking = { way: undefined, drawn: 0, long: 0, ink: 0, wanted: 0 };

// --- The map ---

const jsonOf = async (url) => { const answer = await fetch(url); if (!answer.ok) throw new Error(`${url}: ${answer.status}`); return answer.json(); };

function load(json, opening) {
  seed = json.seed;
  built.clear();
  facts = factsOf(json);
  halls?.remove();
  halls = hallControls(sheet, $("verdict"), facts, () => {
    setPlaying(false);
    pick = { from: -1, to: -1, t: 9 };
    clock = FIRST - 0.01;
    Object.assign(asking, { way: undefined, ink: 0, wanted: 0 });
    wake();
  });
  route = routeOf(facts);
  $("title").textContent = `${mine ? "Mine" : "Map"}, seed ${seed}`;
  $("size").textContent = `${facts.map.width} × ${facts.map.height} squares`;
  $("rooms").textContent = $("tallied").textContent = facts.map.rooms.length;
  canvases.ink.setAttribute("aria-label", `A map of ${facts.map.rooms.length} rooms, with a line from the start to every one of them.`);
  Object.assign(asking, { way: undefined, ink: 0, wanted: 0 });
  if (opening) tellNotes();
  else {
    told = [];
    notes.replaceChildren();
  }
  layout(true);
}

// The kits that are built for this map. Each is built while nothing moves, the next one to be shown first, so the pen
// never waits for one.
const built = new Set(), isBuilt = (look) => look < 0 || built.has(look), KITS = ROUND.length;
let files, making, laidIn, lost = false, watcher;

/** The kit that the page waits for: one that was asked for, or the next in the round once the clock has come to it. */
function awaited() {
  if (pick) return isBuilt(pick.to) ? undefined : pick.to;
  return playing && clock >= limitAt(clock) - 0.001 ? nextAt(clock) : undefined;
}
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
/** Rests until nothing moves, or until the page waits for a kit. */
async function still(current = facts) {
  await pause(20);
  while (current === facts && !frozen && awaited() === undefined && (!inSight || moves() || redraw || (clock < FIRST && clock < quietAt()))) await pause(60);
}

/** Loads the 3D and builds every kit for this map. The files come while the pen draws. All work waits until it is done. */
async function fill() {
  const current = facts, gone = () => current !== facts || flat, rest = () => still(current);
  files ??= { parts: jsonOf("kit/pieces.json"), bytes: fetch("kit/pieces.bin", { priority: "low" }).then((answer) => { if (!answer.ok) throw new Error(`kit/pieces.bin: ${answer.status}`); return answer.arrayBuffer(); }) };
  const scenes = files.catalog ??= jsonOf("kit/catalog.json");
  for (const each of [files.parts, files.bytes, scenes]) each.catch(() => {});
  await rest();
  if (gone()) return;
  tellWait(0.05);
  making ??= import("./model.js").then(({ createModel }) => createModel(canvases.model, files, still));
  model = await making;
  const places3D = await scenes;
  if (gone()) return;
  tellWait(0.3);
  model.begin(facts, route, Math.max(0.21, 2.6 / places.flat.s), isPhone());
  while (built.size < KITS) {
    await rest();
    if (gone()) return;
    const look = awaited() ?? ROUND.find((each) => !isBuilt(each));
    await model.add(look, places3D, rest, gone, (part) => tellWait(0.3 + 0.5 * part));
    // A phone that has taken the 3D away gives it back, or the page goes flat.
    while (lost && !gone()) await pause(100);
    if (gone()) return;
    // The first drawing of a kit is the slow one, so it is made where nobody sees it.
    await model.warm(look, viewOf(facts.map, places.look, places.tipped), size.model, Math.min(size.ratio, 2), rest, gone);
    if (gone()) return;
    if (lost) continue;
    built.add(look);
    tellWait(1);
    if (model.inside) canvases.model.dispatchEvent(new Event("kitready"));
    else if (up3D) draw();
    wake();
  }
  watcher?.say("all kits built");
}

/** Says which kit the page waits for, and how much of the work on it is done. Nothing shows unless it does wait. */
let done = 0;
function tellWait(part = done) {
  done = part;
  const look = flat ? undefined : awaited(), wait = $("wait");
  if (wait.hidden === (look !== undefined)) { wait.hidden = look === undefined; $("offer").hidden = look !== undefined; }
  if (look === undefined) return;
  const words = `${part < 0.3 ? "Loading" : "Building"} the ${document.querySelector(`[data-look="${look}"]`).textContent} kit`;
  if (wait.textContent !== words) wait.textContent = words;
  wait.style.setProperty("--done", `${Math.round(part * 100)}%`);
}

// --- What the notes say, and where they stand ---

function tellNotes() {
  const { farthest, halls } = facts, { rooms, start } = facts.map, phone = isPhone();
  // Hallways that some of the rooms, but not most, hang on. The note takes one that it can stand near.
  const cuts = halls.filter(({ lost }) => lost.length > 0 && lost.length < rooms.length - 2).sort((a, b) => b.lost.length - a.lost.length);
  told = [
    cuts.length > 0 && { when: phone ? 3.2 : 3.8, takes: 1.5, bend: 0.13, tilt: 3, choices: cuts.flatMap(({ hall, lost }) => {
      const late = (cuts[0].lost.length - lost.length) * (phone ? 4 : 30);
      return [[`${press} to wall up`, ["under", "this hall"]], [`${press} this hall`, ["under", "to block it"]], [`${press} to`, "wall up", ["under", "this hall"]]]
        .map((lines, i) => ({ lines, loops: loopsRound(hall), late: late + i * 8 }));
    }) },
    { when: 3.1, takes: 1.6, bend: -0.16, tilt: -4, choices: (phone
      ? [["farthest room,", ["under", `${farthest.steps} squares`]], ["farthest,", ["under", `${farthest.steps} squares`]]]
      : [["the farthest room,", ["under", `${farthest.steps} squares on foot`]], ["farthest", "room,", ["under", `${farthest.steps} squares`]]]
    ).map((lines, i) => ({ lines, room: farthest.room, late: i * 8 })) },
    // This one is about the page. On a laptop it points at a room that no other note names.
    { when: 4.7, takes: 0.7, bend: 0.12, tilt: -5, hint: true, choices: (phone ? [["tap any square"], ["tap any", "square"]] : [["point at any square,", "see the way there"], ["point at", "any square"], ["point", "at any", "square"]])
      .map((lines, i) => ({ lines, late: i * (i > 1 ? 40 : 8), rooms: phone ? undefined : rooms.filter((room) => room !== farthest.room && room.id !== start) })) },
  ].filter(Boolean);
  // A phone has room for one loop at a time, so its two notes with loops take turns: one each time the plan is up.
  if (phone) told.filter((note) => !note.hint).forEach((note, i) => { note.turn = i; });
  noted = !calm.matches;
  notes.textContent = "";
  told.forEach((note, n) => {
    note.n = n;
    note.element = notes.appendChild(Object.assign(document.createElement("p"), { className: note.hint ? "note hint" : "note" }));
  });
}

/** Points on the inside and the outside of the track that a loop's line keeps to. */
const trackOf = ({ cx, cy, rx, ry }) => STRAY.flatMap((grow) => Array.from({ length: 40 }, (_, i) => [cx + Math.cos((i * Math.PI) / 20) * rx * grow, cy + Math.sin((i * Math.PI) / 20) * ry * grow]));
const inBox = ([x, y], { x: a, y: b, width, height }, pad = 0) => x > a - pad && x < a + width + pad && y > b - pad && y < b + height + pad;

/** The loops that go round a stretch of a hallway and stay out of every room, the best of each stretch. */
function loopsRound(hall) {
  const { rooms } = facts.map;
  return hall.parts.flatMap(({ x, y, width, height }) => {
    const long = Math.max(width, height), across = width > height;
    for (let along = long / 2 + 0.6; along >= 0.9; along -= 0.15) for (const wide of [1.95, 1.75, 1.6]) {
      const loop = { cx: x + width / 2, cy: y + height / 2, rx: across ? along : wide, ry: across ? wide : along };
      if (!trackOf(loop).some((at) => rooms.some((room) => inBox(at, room, 0.1)))) return [loop];
    }
    return [];
  });
}

/** The floor that a room's tag covers. */
const labelOf = ({ at: { x, y, wide, high, over } }) => (over < 0.6 ? [{ x, y: y - high / 2, width: wide, height: high }] : []);

/** A loop round a room that crosses no tag and no other room. The room's own tag moves if it must. */
function loopRound(room, fits) {
  const { rooms } = facts.map, tag = plan.tags.find((each) => each.room === room), { x, y, width, height } = room, first = tag.at;
  const others = [...rooms.filter((each) => each !== room), ...plan.tags.filter((each) => each !== tag).flatMap(labelOf)];
  const busy = route.runs.map(({ from: [a, b], to: [c, d] }) => ({ x: Math.min(a, c) - 0.2, y: Math.min(b, d) - 0.2, width: Math.abs(a - c) + 0.4, height: Math.abs(b - d) + 0.4 }));
  const [tx, ty] = route.ends.get(room.id).point, own = [...busy, ...room.cuts, { x: tx - 0.4, y: ty - 1.9, width: 2, height: 2.1 }];
  const spots = [first];
  for (let j = y + 0.3; j <= y + height - first.high - 0.3; j += 0.25) for (let i = x + 0.4; i <= x + width - first.wide - 0.4; i += 0.25) {
    const spot = { x: i, y: j, width: first.wide, height: first.high };
    if (!own.some((box) => i < box.x + box.width && i + first.wide > box.x && j < box.y + box.height && j + first.high > box.y)) spots.push({ ...first, over: 0, x: i, y: j + first.high / 2, far: Math.hypot(i - first.x, spot.y - first.y) });
  }
  spots.sort((a, b) => (a.far ?? 0) - (b.far ?? 0));
  for (const spot of spots) for (const part of [0.6, 0.64, 0.68, 0.56, 0.72, 0.52]) {
    const loop = { cx: x + width / 2, cy: y + height / 2, rx: width * part + 0.45, ry: height * part + 0.45, round: true };
    const track = trackOf(loop), [label] = labelOf({ at: spot });
    if (track.some((at) => others.some((box) => inBox(at, box, 0.1)) || (label && inBox(at, label, 0.15))) || !fits(loop)) continue;
    tag.at = spot;
    return loop;
  }
  return undefined;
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
    // A line under the words runs on past their end, as drawInk draws it.
    choice.past = Math.max(0, ...[...note.element.children].map((span, i) => (choice.lines[i][0] === "under" ? span.offsetLeft + span.offsetWidth + Math.min(0.24 * span.offsetWidth, 17) - w : 0)));
    choice.marks = [...note.element.children].map((span, i) => ({ span, mark: Array.isArray(choice.lines[i]) ? choice.lines[i][0] : "", x: span.offsetLeft - w / 2, y: span.offsetTop - h / 2, w: span.offsetWidth, h: span.offsetHeight }));
  }
}

/** Where on a loop a line from a point of the page ends. */
function targetOf({ cx, cy, rx, ry }, view, [x, y]) {
  const [gx, gy] = view.under(x, y), [dx, dy] = [gx - cx, gy - cy], k = Math.min(1, 1 / Math.max(0.001, Math.hypot(dx / rx, dy / ry)));
  return view.at(cx + dx * k, cy + dy * k);
}

/** Where on its edge a note's line leaves it, facing `to`. */
function edgeOf({ left, top, right, bottom }, [x, y]) {
  const [cx, cy] = [(left + right) / 2, (top + bottom) / 2], [dx, dy] = [x - cx, y - cy];
  const k = Math.min((right - left) / 2 + 7, 1e9) / Math.max(0.001, Math.abs(dx)), j = ((bottom - top) / 2 + 5) / Math.max(0.001, Math.abs(dy));
  return [cx + dx * Math.min(k, j, 1), cy + dy * Math.min(k, j, 1)];
}

/**
 * Finds each note a clear place on the plan near what it names. Its words keep off the walls, and its line and its loop
 * cross no room's tag, no other note and no room that it doesn't name. It is long work, so it stops for breath: run it
 * to its end, or a little in each frame.
 */
function* placeNotes(view, keep, room) {
  const phone = plan.small, { map } = facts, pixels = (box) => {
    const [[a, b], [c, d]] = [view.at(box.x, box.y), view.at(box.x + box.width, box.y + box.height)];
    return { left: a, top: b, right: c, bottom: d };
  };
  const dots = [
    ...plan.solid.filter(([, , h]) => !h).map(([x, y]) => view.at(x, y)),
    ...(phone ? plan.sizes.flatMap(({ a, b }) => Array.from({ length: 60 }, (_, k) => view.at(a[0] + ((b[0] - a[0]) * k) / 59, a[1] + ((b[1] - a[1]) * k) / 59))) : []),
  ];
  // How many of the dots lie above and left of each 4-pixel cell, so that counting those in a box takes four looks.
  const CELL = 4, across = Math.ceil(size.width / CELL) + 2, down = Math.ceil(size.height / CELL) + 2, sum = new Uint32Array(across * down);
  for (const [x, y] of dots) {
    const i = Math.floor(x / CELL) + 1, j = Math.floor(y / CELL) + 1;
    if (i > 0 && j > 0 && i < across && j < down) sum[j * across + i]++;
  }
  for (let j = 1; j < down; j++) for (let i = 1; i < across; i++) sum[j * across + i] += sum[(j - 1) * across + i] + sum[j * across + i - 1] - sum[(j - 1) * across + i - 1];
  const cell = (v, most) => Math.max(0, Math.min(most - 1, Math.round(v / CELL)));
  const holds = ({ left, top, right, bottom }) => {
    const [l, t, r, b] = [cell(left, across), cell(top, down) * across, cell(right, across), cell(bottom, down) * across];
    return sum[b + r] - sum[t + r] - sum[b + l] + sum[t + l] > 0;
  };
  const step = phone ? 5 : size.width > 1600 ? 16 : 12, pad = phone ? 6 : 10, meets = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const within = ([x, y], box, more = 0) => x > box.left - more && x < box.right + more && y > box.top - more && y < box.bottom + more;
  // A loop stays on the page as well. A line is short, so that it is plain what its words are about.
  const LONGEST = 112, edge = phone ? 8 : 20, fits = (loop) => trackOf(loop).every(([a, b]) => { const [x] = view.at(a, b); return x > edge && x < size.width - edge; });
  // On a phone, words with rooms on three sides of them read as part of the plan, so they don't go there.
  const homes = map.rooms.map(pixels), shut = ({ left, top, right, bottom }) => phone && [
    { left: 0, top, right: left, bottom }, { left: right, top, right: size.width, bottom }, { left, top: 0, right, bottom: top }, { left, top: bottom, right, bottom: size.height },
  ].filter((side) => homes.some((each) => meets(side, each))).length > 2;
  const labels = () => plan.tags.flatMap(labelOf).map(pixels);
  /** The best place for the words of `note`, whose line ends at one of `aims`: { loop } or { room, at }. */
  const find = function* (note, aims, taken, tags) {
    const { wide: w, high: h, past } = note.said;
    let best;
    for (let x = room.left; x <= room.right - w - past; x += step, yield) for (let y = room.top; y <= room.bottom - h; y += step) {
      const box = { left: x - pad, top: y - pad, right: x + w + past + pad, bottom: y + h + pad };
      if (holds(box) || taken.some((each) => meets(box, each)) || shut(box)) continue;
      const middle = [x + w / 2, y + h / 2];
      if (!aims) {
        const cost = Math.hypot(middle[0] - view.place.x, middle[1] - view.place.y) / 8;
        if (!best || cost < best.cost) best = { cost, x, y, w, h, past };
        continue;
      }
      for (const aim of aims) {
        if (aim.loop && meets(box, aim.box)) continue;
        const to = aim.at ?? targetOf(aim.loop, view, middle), from = edgeOf({ left: x, top: y, right: x + w, bottom: y + h }, to);
        const long = Math.hypot(to[0] - from[0], to[1] - from[1]), cost = Math.abs(long - (phone ? 30 : 62)) + (long < (phone ? 13 : 24) ? 300 : 0);
        if (long > LONGEST || (best && cost >= best.cost)) continue;
        for (const bend of [note.bend, -note.bend, 0]) {
          const clear = wobble(from, to, { bend, rough: 0, n: 28 }).every((at) => {
            const [gx, gy] = view.under(...at), own = aim.room && inBox([gx, gy], aim.room, 0.6);
            return (own || (!map.isFloor(Math.floor(gx), Math.floor(gy)) && !map.rooms.some((each) => inBox([gx, gy], each, 0.5)))) && !tags.some((tag) => within(at, tag, 4)) && !taken.some((each) => within(at, each));
          });
          if (!clear) continue;
          best = { cost, x, y, w, h, past, bend, to, loop: aim.loop };
          break;
        }
      }
    }
    return best;
  };
  const aimsOf = ({ loops, room: one, rooms }) => {
    if (one) loops = [loopRound(one, fits)].filter(Boolean);
    if (loops) return loops.filter(fits).map((loop) => ({ loop, box: pixels({ x: loop.cx - loop.rx * STRAY[1], y: loop.cy - loop.ry * STRAY[1], width: loop.rx * 2 * STRAY[1], height: loop.ry * 2 * STRAY[1] }) }));
    // Any square of a room will do, so take those along its sides, one square in, but none by a tick or on the way.
    const near = (x, y) => route.runs.some(({ from: [a, b], to: [c, d] }) => x > Math.min(a, c) - 1 && x < Math.max(a, c) + 1 && y > Math.min(b, d) - 1 && y < Math.max(b, d) + 1)
      || [...route.ends.values()].some(({ point: [a, b] }) => x > a - 1 && x < a + 2.4 && y > b - 2.4 && y < b + 1);
    return rooms?.flatMap((each) => {
      const list = [];
      for (let y = each.y + 1; y < each.y + each.height - 1; y++) for (let x = each.x + 1; x < each.x + each.width - 1; x++)
        if ((x === each.x + 1 || y === each.y + 1 || x === each.x + each.width - 2 || y === each.y + each.height - 2) && map.isFloor(x, y) && !near(x + 0.5, y + 0.5)) list.push({ room: each, at: view.at(x + 0.5, y + 0.5) });
      return list;
    });
  };
  /** What a note that has its place takes up: its words, its line and its loop. */
  const takes = (note) => {
    const { x, y, w, h, past, loop, to, bend } = note.at, apart = phone ? 6 : 26, list = [{ left: x - apart, top: y - apart, right: x + w + past + apart, bottom: y + h + apart }];
    if (to) for (const [px, py] of wobble(edgeOf({ left: x, top: y, right: x + w, bottom: y + h }, to), to, { bend, rough: 0, n: 12 })) list.push({ left: px - 9, top: py - 9, right: px + 9, bottom: py + 9 });
    if (loop) list.push(...trackOf(loop).map(([a, b]) => view.at(a, b)).map(([px, py]) => ({ left: px - 7, top: py - 7, right: px + 7, bottom: py + 7 })), aimsOf({ loops: [loop] })[0].box);
    return list;
  };
  /** Places the notes one after the other. Each keeps off those before it, so the order matters. */
  const tagsAt = plan.tags.map((tag) => tag.at);
  const place = function* (order) {
    plan.tags.forEach((tag, i) => { tag.at = tagsAt[i]; });
    const done = [];
    let sum = 0;
    for (const note of order) {
      note.at = undefined;
      const others = done.filter((other) => note.turn === undefined || other.turn === undefined), taken = [...keep, ...others.flatMap(takes)];
      const words = others.map(({ at: { x, y, w, h, past } }) => ({ left: x, top: y, right: x + w + past, bottom: y + h })), rings = others.filter((other) => other.at.loop).map((other) => aimsOf({ loops: [other.at.loop] })[0].box);
      let least = Infinity, chosen;
      for (const choice of note.choices) {
        word(note, choice);
        yield;
        const aims = aimsOf(choice)?.filter(({ loop, box }) => !loop || (!rings.some((ring) => meets(box, ring)) && !trackOf(loop).some(([a, b]) => words.some((each) => within(view.at(a, b), each, 5)))));
        const spot = yield* find(note, aims, taken, labels());
        if (spot && spot.cost + choice.late < least) [least, note.at, chosen] = [spot.cost + choice.late, spot, choice];
      }
      if (!chosen) continue;
      word(note, chosen);
      done.push(note);
      sum += least;
    }
    return { done, sum, spots: told.map((note) => [note.at, note.at && note.said]), tags: plan.tags.map((tag) => tag.at) };
  };
  for (const note of told) note.element.hidden = false;
  let best = yield* place(told);
  if (best.done.length < told.length) {
    // Another order may leave room for all. A note that finds no place even by itself is left out.
    const able = [];
    for (const note of told) if (best.done.includes(note) || (yield* place([note])).done.length) able.push(note);
    const [a, b, c] = able, most = [a, b, c].filter(Boolean).length;
    for (const order of [[b, a, c], [c, a, b], [c, b, a], [a, c, b], [b, c, a]]) {
      if (best.done.length === most) break;
      const tried = yield* place(order.filter(Boolean));
      if (tried.done.length > best.done.length) best = tried;
    }
  }
  plan.tags.forEach((tag, i) => { tag.at = best.tags[i]; });
  told.forEach((note, i) => {
    let said;
    [note.at, said] = best.spots[i];
    if (said) word(note, said);
    note.element.hidden = !note.at;
    if (note.at?.loop && !note.at.loop.round) halls.invite(note.element, note.at.loop.cx, note.at.loop.cy);
    if (note.at?.loop) note.at.spin = Math.atan2(note.at.y - note.at.to[1], note.at.x - note.at.to[0]);
  });
  const { done } = best;
  // Where a note stands, or its line goes, the plan leaves the size out.
  const noted = done.flatMap(takes);
  plan.sizes = plan.sizes.filter(({ a, b }) => !Array.from({ length: 25 }, (_, k) => view.at(a[0] + ((b[0] - a[0]) * k) / 24, a[1] + ((b[1] - a[1]) * k) / 24)).some((at) => noted.some((box) => within(at, box, phone ? 1 : 6))));
}

// --- Where everything goes ---

/** early: the pen has yet to start, so the notes, which come last, can find their places while it draws. */
let placing;
function placeOn(budget) {
  const until = performance.now() + budget;
  while (!placing.next().done) if (performance.now() > until) return;
  placing = onPaper = undefined;
}

function layout(early) {
  if (!facts) return;
  const began = performance.now();
  const phone = isPhone(), width = sheet.clientWidth, height = sheet.clientHeight;
  plan = drawingOf(facts, route, phone);
  const box = !mine || phone ? boxOf(stage) : { left: 30, top: 34, right: width - 27, bottom: height - 30 };
  const room = phone ? { left: 16, right: width - 16, top: box.top + 4, bottom: box.bottom - 2 } : box;
  // The figure stands below the map, at the door that leads in.
  if (wayKind === "b" && !flat) room.bottom -= phone ? 44 : 50;
  const keep = !mine || phone ? [] : [...[...document.querySelectorAll(".words .pen, .acts, #example")].map((element) => boxOf(element, 26)), boxOf($("rule"), 24), boxOf($("block"), 41), boxOf(document.querySelector(".name"), 4)];
  const points = [...plan.solid, ...plan.rim, ...plan.ends], leans = phone ? [0] : [-LEAN, 0, LEAN];
  // Turn the tipped map to whichever side lets it be larger. It leans to a mouse, and has room for that.
  const turns = [TIPPED.turn, -TIPPED.turn].map((turn) => ({ turn, ...fit(facts.map, plan.stands, leans.map((lean) => ({ ...TIPPED, turn: turn + lean })), room, keep, [0.55, 0.5]) }));
  const { turn, ...tipped } = turns[0].s >= turns[1].s * 0.97 ? turns[0] : turns[1];
  places = { flat: fit(facts.map, points, [FLAT], room, keep, undefined, tipped), tipped, look: { ...TIPPED, turn }, room, keep };
  // On its way from one to the other the map keeps clear as well, so it stops by places of its own.
  places.path = [places.flat, ...[0.25, 0.5, 0.75].map((tip) => {
    const straight = between(places.flat, tipped, tip);
    return fit(facts.map, plan.stands, [between(FLAT, places.look, tip)], room, keep, undefined, straight, straight.s);
  }), tipped];
  placeTags(plan, places.flat.s);
  halls.place(viewOf(facts.map, FLAT, places.flat));
  const ratio = Math.min(devicePixelRatio || 1, phone ? 2.5 : 2);
  // The 3D canvas starts on a whole pixel, as the ink over it does, so that the two are never drawn a pixel apart.
  size = { width, height, ratio, model: phone ? { left: 0, top: Math.floor(box.top - 20), width, height: Math.ceil(box.bottom - box.top + 40) } : { left: 0, top: 0, width, height } };
  // What moves is drawn only where the map is. On a phone that is a third of the sheet. The grid lies still under it all.
  for (const name of ["paper", "model", "ink"]) Object.assign(canvases[name].style, { left: `${size.model.left}px`, top: `${size.model.top}px`, width: `${size.model.width}px`, height: `${size.model.height}px` });
  Object.assign(canvases.grid.style, { width: `${width}px`, height: `${height}px` });
  onGrid = onPaper = undefined;
  const apart = ways?.map(viewOf(facts.map, FLAT, places.flat), { left: 8, right: width - 8, top: 0, bottom: box.bottom + (phone ? 6 : 0) }) ?? [];
  placing = told.length ? placeNotes(viewOf(facts.map, FLAT, places.flat), [...keep, ...apart], phone ? { ...room, left: 20, right: width - 20 } : room) : undefined;
  if (placing && (!early || calm.matches || asked.has("at"))) placeOn(Infinity);
  moveMark(true);
  wake();
  laidIn = Math.round(performance.now() - began);
}

/** Where the map is when it is tipped so far, from 0 to 1: a smooth line through the places on its path. */
function placeAt(tip) {
  const path = [...places.path.slice(0, -1), swungTo(peek)], n = path.length - 1, i = Math.min(n - 1, Math.floor(tip * n)), t = tip * n - i;
  const [a, b, c, d] = [path[Math.max(0, i - 1)], path[i], path[i + 1], path[Math.min(n, i + 2)]];
  const through = (key) => b[key] + 0.5 * t * (c[key] - a[key] + t * (2 * a[key] - 5 * b[key] + 4 * c[key] - d[key] + t * (3 * (b[key] - c[key]) + d[key] - a[key])));
  return n === 1 ? between(path[0], path[1], tip) : { s: through("s"), x: through("x"), y: through("y") };
}

/** Where the tipped map goes while it is dragged round by `lean` degrees: smaller, if it would leave its room. */
function swungTo(lean) {
  const side = lean < 0 ? "left" : "right";
  if (Math.abs(lean) <= LEAN) return places.tipped;
  places[side] ??= fit(facts.map, plan.stands, [{ ...places.look, turn: places.look.turn + Math.sign(lean) * SWING }], places.room, places.keep, undefined, places.tipped);
  return between(places.tipped, places[side], Math.min(1, (Math.abs(lean) - LEAN) / (SWING - LEAN)));
}

// --- The clock ---

/** Which look is coming in over which, at a time. A look of -1 is the bare plan. `into` counts from the change's start. */
function changeAt(t) {
  if (lost) return { from: -1, to: -1, p: 1, into: Infinity };
  if (pick) return { from: pick.from, to: pick.to, p: isBuilt(pick.to) ? clamp(pick.t / lengthOf(pick.from, pick.to)) : 0, into: Infinity };
  if (t < FIRST) return { from: -1, to: -1, p: 1, into: Infinity };
  const round = (t - FIRST) % CYCLE, n = Math.min(ROUND.length, Math.floor(round / BEAT)), into = round - n * BEAT;
  const from = n === 0 ? -1 : ROUND[n - 1], to = ROUND[n] ?? -1;
  return { from, to, p: clamp(into / lengthOf(from, to)), into };
}

/** The kit that comes next in the round, if any does before the plan is back. */
const nextAt = (t) => ROUND[t < FIRST ? 0 : Math.min(ROUND.length, Math.floor(((t - FIRST) % CYCLE) / BEAT)) + 1];
/** How far the clock may run: to just before the next kit comes in, unless that kit is built. */
function limitAt(t) {
  const next = nextAt(t);
  if (next === undefined || isBuilt(next)) return Infinity;
  return (t < FIRST ? FIRST : t + BEAT - (((t - FIRST) % CYCLE) % BEAT)) - 0.01;
}

/** How the way stands: how long it has been walked for, in seconds, and how strong it is drawn. */
function walkAt(t, { from, to, p, into }) {
  if (pick) return { walked: Infinity, ink: 1 };
  if (t < FIRST) return { walked: t - WALK[0], ink: 1 };
  if (to >= 0) return { walked: Infinity, ink: 1 };
  // Back at the plan, the old way is rubbed out and walked again.
  return p < 1 ? { walked: Infinity, ink: 1 - p } : { walked: into - lengthOf(from, to) - 0.15, ink: 1 };
}

/** Whose turn it is of two notes that take turns, and how strong it is: the turn passes as the plan comes back. */
function turnAt(t, { from, to, p }) {
  if (t < FIRST) return { now: 0, ink: 1 };
  const round = Math.floor((t - FIRST) / CYCLE);
  if (pick || to >= 0) return { now: pick && to < 0 ? 0 : round % 2, ink: 1 };
  return { now: (round + (p < 0.5 ? 0 : 1)) % 2, ink: Math.abs(2 * p - 1) };
}

// The row of kits swipes on a phone. It brings the kit that is up into view, unless a finger has just moved it.
const row = $("row");
let swiped = -Infinity;
row.addEventListener("pointerdown", () => { swiped = performance.now(); });
function edges() {
  const rest = row.scrollWidth - row.clientWidth;
  row.classList.toggle("on", row.scrollLeft < rest - 4);
  row.classList.toggle("back", row.scrollLeft > 4);
}
row.addEventListener("scroll", edges, { passive: true });

/** Gives a canvas its pixels. That wipes it, so only when they change. */
function sharpen(canvas, width, height, ratio) {
  const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
}

// Where the construction lines run on past the map's canvas, up and down the sheet, each is a strip that only stretches.
const strips = sheet.insertBefore(Object.assign(document.createElement("div"), { className: "strips" }), canvases.paper);
function runOn(view, t) {
  const { top, height: high } = size.model, on = t > 0 && t < 1 && high < size.height, list = [];
  if (strips.hidden !== !on) strips.hidden = !on;
  if (!on) return;
  const { strong, rooms } = sidesOf(view, plan, t, size.width, size.height);
  for (const [from, to] of rooms.flatMap((sides) => sides.slice(0, 2))) {
    const [[x, a], [, b]] = [view.at(...from), view.at(...to)];
    list.push([x, a, top - a], [x, top + high, b - top - high]);
  }
  while (strips.children.length < list.length) strips.append(document.createElement("i"));
  [...strips.children].forEach((strip, i) => {
    const [x, y, long] = list[i] ?? [0, 0, 0];
    strip.style.transform = `translate(${x - 0.375}px, ${y}px) scaleY(${Math.max(0, long)})`;
    strip.style.opacity = strong;
  });
}

let shown = -1, drawnNotes = [], onGrid, onPaper, up3D = false, slips = 0;
function moveMark(now) {
  const button = document.querySelector(`[data-look="${shown}"]`), mark = $("mark");
  const b = mark.parentElement.getBoundingClientRect();
  if (now || mark.style.opacity === "0") mark.style.transition = "none";
  mark.style.opacity = 1;
  const a = button?.offsetWidth ? button.getBoundingClientRect() : { left: b.left, right: b.left };
  mark.style.transform = `translateX(${(a.left + a.right) / 2 - b.left}px)`;
  mark.offsetWidth;
  mark.style.transition = "";
  if (row.scrollWidth > row.clientWidth && (pick || performance.now() - swiped > 5000)) row.scrollTo({ left: b.left - row.getBoundingClientRect().left + row.scrollLeft + (a.left + a.right) / 2 - b.left - row.clientWidth / 2, behavior: now ? "instant" : "smooth" });
  edges();
}

/** alone: only the ink has changed, so the paper and the 3D scene can stay. */
function draw(alone = false) {
  if (!alone) putBack();
  const change = changeAt(clock), { from, to, p } = change, map = facts.map, back = redraw ? smooth(clamp(redraw.t)) : 1;
  const { tip, rise, turns } = stagesOf(from, to, p), look = between(FLAT, places.look, tip);
  look.turn += peek * tip;
  const view = viewNow = Object.assign(viewOf(map, look, placeAt(tip)), { top: size.model.top }), { width, height } = size, moving = moves();
  const ratio = moving ? Math.max(1, size.ratio * rough) : size.ratio, high = size.model.height;
  const cut = halls.cut, path = cut?.route ?? route;
  const open = !redraw && clock >= DRAWN && to < 0 && p === 1;
  halls.show(open);
  sheet.classList.toggle("open", open);
  sheet.classList.toggle("kitted", to >= 0);
  const walk = walkAt(clock, change), span = WALK[1] - WALK[0], front = clamp(walk.walked / span) * route.length * back;
  const ticked = (at) => (redraw ? clamp((front - at) / 2) : clamp((walk.walked - (at / route.length) * span) / TICK));
  const art = to >= 0 || (from >= 0 && p < 1) ? 1 : 0, art3D = Boolean(art && model && !lost && isBuilt(from) && isBuilt(to));
  if (!alone) {
    const lies = [view.place.s, view.place.x, view.place.y, view.st, view.sr], bare = (from < 0 ? 1 - clamp(p * 2.5) : 0) + (to < 0 ? clamp(p * 2.5 - 1.5) : 0);
    // The grid and the plan are drawn only when they change. While the map tips on a phone, the faint grid is drawn coarse.
    const grid = [...lies, plan.small && moving && tip > 0 && (tip < 1 || Math.abs(peekTo - peek) > 0.05) ? 1 : Math.min(size.ratio, 2)], t = Math.min(.58 + .42 * back, clamp(clock / DRAWN));
    if (onGrid !== grid.join()) {
      sharpen(canvases.grid, width, height, grid.at(-1));
      drawGrid(pens.grid, grid.at(-1), width, height, view);
      onGrid = grid.join();
    }
    const paper = [t, Math.min(1, bare), to < 0 || p < 1 ? Math.min(1, (to < 0 ? 1 : (1 - p) * 6), (from < 0 ? 1 : p * 6)) : 0], sheetNow = [...(paper[2] ? lies : []), ...paper, ratio].join();
    if (onPaper !== sheetNow) {
      sharpen(canvases.paper, width, high, ratio);
      drawSheet(pens.paper, ratio, width, height, view, plan, ...paper, high);
      onPaper = sheetNow;
    }
    runOn(view, t);
    if (art3D) {
      // One bad frame of 3D is let go. If it keeps failing, the drawing stands on its own.
      try { model.draw(view, size.model, Math.min(size.ratio, moving || playing ? finest : 2), from, to, p); slips = 0; } catch (error) { slip(error); if (++slips === 3) setTimeout(goFlat); }
    } else if (up3D && !lost) model.clear();
    up3D = art3D;
  }
  // The notes belong to the plan. What they circled stays circled on every kit.
  const kept = clamp(back * 2 - 1), plain = kept * (from < 0 && to < 0 ? 1 : from < 0 ? 1 - clamp(p * 10) : to < 0 ? clamp(p * 5 - 4) : 0);
  if (plain > 0 && clock >= FIRST - 0.01) noted = true;
  const loops = told.filter((note) => note.at && note.turn !== undefined).length, turned = turnAt(clock, change);
  drawnNotes = placing || cut ? [] : told.filter((note) => note.at).map((note) => {
    const here = note.turn === undefined || loops < 2 ? 1 : note.turn === turned.now ? turned.ink : 0;
    const ink = plain * here, t = clamp((clock - note.when) / note.takes), { x, y, bend, to: target, loop, spin } = note.at, { wide: w, high: h, own: [ow, oh] } = note.said, { element } = note;
    const box = { left: x, top: y, right: x + w, bottom: y + h }, middle = [x + w / 2, y + h / 2];
    element.style.transform = `translate(${middle[0] - ow / 2}px, ${middle[1] - oh / 2}px) rotate(${note.tilt}deg)`;
    element.style.opacity = t > 0 ? ink : 0;
    if (element.onclick) element.classList.toggle("invite", t === 1 && ink === 1);
    // First the loop, then its line, and then the words, one after the other, each with its mark.
    const a = (note.tilt * Math.PI) / 180, marks = [];
    let begin = loop ? 0.42 : 0;
    const unit = (loop ? 0.58 : 0.8) / note.said.marks.reduce((sum, { mark }) => sum + (mark ? 1.5 : 1), 0);
    for (const each of note.said.marks) {
      const written = clamp((t - begin) / unit), after = clamp((t - begin - unit) / (unit * 0.5));
      begin += unit * (each.mark ? 1.5 : 1);
      each.span.style.clipPath = written >= 1 ? "none" : `inset(-20% ${(1 - written) * 100}% -20% -5%)`;
      if (each.mark) {
        const turn = (u, v) => [middle[0] + u * Math.cos(a) - v * Math.sin(a), middle[1] + u * Math.sin(a) + v * Math.cos(a)];
        marks.push({ mark: each.mark, t: after, at: (u, v) => turn(each.x + each.w * u, each.y + each.h * v), wide: each.w });
      }
    }
    return { from: target && edgeOf(box, target), to: target, bend, ink, held: noted ? kept * here : 0, n: note.n + 1, marks, loop: loop && { ...loop, turn: spin },
      drawn: !target ? 0 : loop ? clamp((t - 0.26) / 0.16) : clamp((t - 0.6) / 0.4), looped: clamp(t / 0.3), box };
  });
  const hidden = !art3D ? 0 : turns ? clamp(rise * 4) : isSolid(to) ? 1 : 0;
  sharpen(canvases.ink, width, high, ratio);
  drawInk(pens.ink, ratio, width, high, view, path, cut ? { ...plan, order: cut.order } : plan, {
    front: cut ? Infinity : front, ticked: cut ? () => 1 : ticked, hidden, art: art * (from < 0 ? p : 1), pale: (from === 0 ? 1 - p : 0) + (to === 0 ? p : 0), way: walk.ink, asking,
  }, drawnNotes);
  if (cut) halls.paint(pens.ink, view);
  ways?.draw(view);
  showSteps(view);
  const reached = cut ? cut.order.length : facts.order.filter(({ room }) => walk.ink > 0.5 && front > 0 && front >= route.ends.get(room.id).at - 0.01).length;
  if ($("count").textContent !== String(reached)) $("count").textContent = $("tally").textContent = reached;
  // The mark moves when the art lands, or at once if one picked it.
  const up = pick || p > (turns ? 0.45 : 0.3) ? to : from;
  if (shown !== up) {
    shown = up;
    for (const button of document.querySelectorAll("[data-look]")) button.setAttribute("aria-pressed", String(+button.dataset.look === up));
    moveMark(calm.matches);
  }
  tellWait();
}

/** When the plan is finished: the last tick is made and the last note is written. */
const quietAt = () => Math.max(WALK[1] + TICK, ...told.map((note) => note.when + note.takes)) + 0.1;

/** Whether a pause holds what is up. Without 3D there is no button to go on with, so the drawing always runs to its end. */
const isHeld = () => !playing && !flat && !pick && !redraw;

/** Whether the page moves at this time. Between two changes nothing does, and nothing is drawn. */
function moves() {
  // The walk stops the clock, so a lean toward the mouse would never end. The kits that are still to come wait for rest.
  if (model?.inside) return false;
  if (Math.abs(peekTo - peek) > 0.05 || redraw) return true;
  if (pick) return isBuilt(pick.to) && pick.t < lengthOf(pick.from, pick.to);
  if (clock < FIRST) return clock < quietAt() && !isHeld();
  const { from, to, into } = changeAt(clock);
  return into < lengthOf(from, to) + (to < 0 ? 0.3 + WALK[1] - WALK[0] + TICK : 0.1);
}

// If the frames come late while the 3D scene moves, it is drawn coarser until the kits stop taking turns. Then it is
// drawn sharp again. To switch at each change would throw the canvas away twice every beat.
// Late means later than this screen's usual: a phone that saves power shows 30 frames a second whatever is drawn.
// The pen is drawn coarser too, but only below 25 frames a second, which no phone shows by choice.
let finest = 2, rough = 1, usual = Infinity, frames = [], solid = false;
function pace(gap, inSolid) {
  if (gap > 250) return;
  if (solid !== inSolid) [frames, solid] = [[], inSolid];
  frames.push(gap);
  if (frames.length < 12) return;
  const middle = frames.sort((a, b) => a - b)[6];
  if (inSolid && middle > Math.max(24, usual * 1.4)) finest = Math.max(1, finest * 0.8);
  if (!inSolid && middle > 40) rough = Math.max(0.5, rough * 0.8);
  usual = Math.min(usual, middle);
  frames = [];
}

/** One frame. Whatever goes wrong in it, the next one comes. */
function tick(now) {
  raf = 0;
  let more = true;
  try { more = advance(now); } catch (error) { stale = true; slip(error); }
  if (more && !frozen && inSight && document.visibilityState === "visible") raf ||= requestAnimationFrame(tick);
  else last = undefined;
}

/** Moves the clock on and draws what has changed. Says whether another frame is wanted. */
function advance(now) {
  if (!facts || model?.inside) return false;
  // The clock keeps real time, so a slow phone sees fewer frames and not a slower pen. After a long stall it goes on
  // from where it was.
  const step = last === undefined ? 0 : clamp((now - last) / 1000 / LEAP) * LEAP;
  const before = moves(), change = clock >= FIRST || pick ? changeAt(clock) : undefined;
  if (last !== undefined && before) pace(now - last, change?.p < 1 && (isSolid(change.from) || isSolid(change.to)));
  last = now;
  if (redraw) { redraw.t += step / 0.36; if (redraw.t >= 1) redraw = undefined; }
  else if (pick) {
    if (isBuilt(pick.to)) pick.t += step;
  } else if (playing) {
    // Hold at what is up until the next kit is built.
    clock = Math.min(limitAt(clock), clock + step);
    if (clock >= limitAt(clock) - 0.001) tellWait();
  } else if (!isHeld() && clock < FIRST - 0.01) clock = Math.min(FIRST - 0.01, clock + step);
  // The first tag is written at 2 seconds, and by then every note must have its place.
  if (placing) placeOn(clock > 1.7 || pick || redraw ? Infinity : 5);
  peek += (peekTo - peek) * Math.min(1, step * 9);
  const inking = askOn(step), began = performance.now();
  if (stale || before || moves()) { draw(); stale = false; } else if (inking) draw(true);
  watcher?.spent(performance.now() - began);
  const waiting = isHeld() || (!playing && !pick && !redraw && clock >= FIRST - 0.01);
  return moves() || inking || (playing && !pick) || (!waiting && !pick);
}

function wake() { stale = true; if (!raf && places) raf = requestAnimationFrame(tick); }

let frozen = false, inSight = true;
// Entries can come late, and several at once, so they only say when to look. The page itself says what is in sight.
new IntersectionObserver(() => { const { top, bottom } = sheet.getBoundingClientRect(); inSight = bottom > 0 && top < innerHeight; if (inSight) wake(); }).observe(sheet);
document.addEventListener("visibilitychange", () => { last = undefined; wake(); });
addEventListener("pageshow", (event) => { if (event.persisted) { last = undefined; wake(); } });

/** Without 3D the drawing stands on its own. */
let flat = false;
function goFlat() {
  visit.stop();
  flat = lost = true;
  model = pick = undefined;
  putBack();
  canvases.model.style.visibility = "hidden";
  if (wayKind) {
    sheet.classList.remove(`way-${wayKind}`);
    document.querySelector(".acts").prepend($("inside"));
    ways?.plain();
  }
  $("rule").hidden = true;
  sheet.classList.add("flat");
  setPlaying(false);
  layout();
}

// A phone that runs short of memory takes the 3D away from a page. The plan shows until it is given back.
canvases.model.addEventListener("webglcontextlost", () => {
  lost = true;
  visit.stop();
  putBack();
  small = undefined;
  up3D = false;
  watcher?.lost();
  watcher?.say("3D lost");
  canvases.model.style.visibility = "hidden";
  wake();
  setTimeout(() => { if (lost && !flat) goFlat(); }, 6000);
});
canvases.model.addEventListener("webglcontextrestored", () => {
  if (flat) return;
  lost = false;
  watcher?.say("3D is back");
  canvases.model.style.visibility = "";
  wake();
});

// --- What one can do ---

function setPlaying(on) {
  playing = on;
  $("hold").classList.toggle("off", !on);
  $("hold").setAttribute("aria-label", on ? "Pause" : "Play");
}

for (const button of document.querySelectorAll("[data-look]")) button.addEventListener("click", () => {
  if (!facts) return;
  visit.stop();
  halls.reset();
  const to = +button.dataset.look, { from: older, to: now, p } = changeAt(clock);
  setPlaying(false);
  if (clock < FIRST) clock = FIRST;
  redraw = undefined;
  address?.(to);
  if (to >= 0) prepare();
  if (to !== now) { const from = p < 0.5 && older !== to ? older : now; pick = { from, to, t: calm.matches ? lengthOf(from, to) : 0 }; }
  else if (!pick) pick = { from: older, to: now, t: p * lengthOf(older, now) };
  wake();
});

$("toplan").addEventListener("click", () => {
  document.querySelector('[data-look="-1"]').click();
  // On a phone the plan is above the box. A keyboard goes on from the plan, since this button goes away.
  if (stage.getBoundingClientRect().top < 0) sheet.scrollIntoView({ behavior: calm.matches ? "instant" : "smooth" });
  document.querySelector('[data-look="-1"]').focus({ preventScroll: true });
});

$("hold").addEventListener("click", () => {
  visit.stop();
  halls?.reset();
  redraw = undefined;
  if (playing) {
    const { from, to, p } = changeAt(clock);
    if (clock >= FIRST) pick = { from, to, t: p * lengthOf(from, to) };
    setPlaying(false);
  } else {
    // Go on from the look that is up, at the start of its rest.
    if (pick) clock = FIRST + (pick.to < 0 ? CYCLE - 0.6 : ROUND.indexOf(pick.to) * BEAT + 2.8);
    pick = undefined;
    setPlaying(true);
    prepare();
  }
  wake();
});

// Point at a square, or tap one, and the way there from the start draws itself, with its steps counted.

const steps = notes.parentElement.insertBefore(Object.assign(document.createElement("p"), { className: "note steps" }), notes);
const partOf = (points) => points.slice(1).map((to, i) => Math.hypot(to[0] - points[i][0], to[1] - points[i][1]));

function ask(event) {
  if (!viewNow || redraw || clock < DRAWN || (!event.target.closest(".halls") && event.target.closest("a, button, .words, .rule, .say, .block, header"))) { asking.wanted = 0; return wake(); }
  const box = sheet.getBoundingClientRect();
  askAt(event.clientX - box.left, event.clientY - box.top);
}

/** Asks for the way to the square under a point of the page. */
function askAt(px, py) {
  const [gx, gy] = viewNow.under(px, py), source = halls.cut ?? facts;
  let best;
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
    const [i, j] = [Math.floor(gx) + x, Math.floor(gy) + y], off = Math.hypot(i + 0.5 - gx, j + 0.5 - gy);
    if (source.steps.has(`${i},${j}`) && off < 1.5 && (!best || off < best.off)) best = { i, j, off };
  }
  if (!best) { asking.wanted = 0; return wake(); }
  const key = `${best.i},${best.j}`;
  if (asking.key !== key || !asking.way) {
    const way = wayTo(source, best.i, best.j), old = asking.ink > 0.05 && asking.way ? asking.way.points : [];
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
  if (!calm.matches && isSolid(shown)) peekTo = (0.5 - event.clientX / innerWidth) * 2 * LEAN;
  ask(event);
});
sheet.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse") { asking.wanted = peekTo = 0; wake(); } });
sheet.addEventListener("pointerdown", (event) => { tapped = [event.clientX, event.clientY]; });
sheet.addEventListener("pointerup", (event) => {
  if (event.target.closest(".halls") || event.pointerType === "mouse" || !tapped || Math.hypot(event.clientX - tapped[0], event.clientY - tapped[1]) > 9) return;
  ask(event);
  clearTimeout(rest);
  rest = setTimeout(() => { asking.wanted = 0; wake(); }, 4200);
});

// Drag the tipped map sideways to look round it. It swings back when let go.
let held;
sheet.addEventListener("pointerdown", (event) => { if (!event.target.closest("a, button, .rule")) held = event.clientX; });
addEventListener("pointermove", (event) => { if (held !== undefined) { peekTo = Math.max(-SWING, Math.min(SWING, (event.clientX - held) * 0.12)); if (isSolid(shown)) wake(); } });
for (const name of ["pointerup", "pointercancel"]) addEventListener(name, () => { if (held !== undefined) { held = undefined; peekTo = 0; wake(); } });

let resized;
addEventListener("resize", () => {
  // A phone's address bar changes the height alone as one scrolls. The sheet doesn't.
  if (size && size.width === sheet.clientWidth && size.height === sheet.clientHeight) return;
  cancelAnimationFrame(resized);
  resized = requestAnimationFrame(() => layout());
});

// --- The other ways in ---

/** The map's own picture is back on its canvas, or about to be drawn there. */
function putBack() {
  small?.view.restore();
  if (!kept?.on) return;
  kept.on = false;
  kept.canvas.hidden = true;
  canvases.model.style.visibility = lost ? "hidden" : "";
}

/**
 * Draws what a visitor would see from `pose` into a small canvas, with the same renderer. It works only while the map
 * rests. A 3D map on the page is copied first, and the copy stands in for it until the map is next drawn.
 */
function glimpse(picture, pose, lens) {
  if (!facts || !model || model.inside || lost || flat || frozen || redraw || moves() || (clock < FIRST - 0.02 && !pick)) return false;
  const kit = isSolid(shown) && isBuilt(shown) ? shown : ROUND.find((each) => isSolid(each) && isBuilt(each));
  if (kit === undefined) return false;
  if (small?.facts !== facts) {
    small = undefined;
    import("./walk.js").then(({ glimpses }) => { if (facts) small ??= { facts, view: glimpses({ facts, model, view: viewNow, built, shown: kit }) }; }).catch(slip);
    return false;
  }
  if (up3D && !kept?.on) {
    draw();
    kept ??= { canvas: sheet.insertBefore(document.createElement("canvas"), canvases.ink) };
    const { canvas } = kept, { width, height } = canvases.model;
    canvas.style.cssText = `${canvases.model.style.cssText};z-index:-2`;
    canvas.setAttribute("aria-hidden", "true");
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    const pen = canvas.getContext("2d");
    pen.clearRect(0, 0, width, height);
    pen.drawImage(canvases.model, 0, 0);
    kept.on = true;
    canvas.hidden = false;
    canvases.model.style.visibility = "hidden";
  }
  const ok = small.view.draw(kit, pose, picture, size.model, model.ratio, lens);
  if (!kept?.on) model.clear();
  return ok;
}

if (wayKind) import("./ways.js").then(({ wayIn }) => {
  ways = wayIn(wayKind, $("inside"), { calm: calm.matches, facts: () => facts, glimpse });
  if (flat) ways.plain();
  else if (facts) layout(clock < FIRST);
}).catch(slip);

const visit = entrance($("inside"), () => ({
  facts, model, view: viewNow, built, shown, lost, flat, busy: false,
  ready: isSolid(shown) && isBuilt(shown) && changeAt(clock).p === 1,
  ...(wayKind && places && { home: Object.assign(viewOf(facts.map, places.look, places.tipped), { top: size.model.top }) }),
}), (kit) => {
  address?.(kit);
  pick = { from: kit, to: kit, t: 9 };
  peek = peekTo = 0;
  if (!lost && !flat) draw();
  wake();
}, wayKind ? () => ({
  way: () => ways?.way() ?? {},
  open() { halls.reset(); setPlaying(false); putBack(); },
}) : undefined);

// --- Start ---

if (asked.has("debug")) {
  const NAMES = ["Tiny Dungeon", "Caves", "Dungeon", "Restaurant", "Holiday", "Town", "Nature"], name = (look) => NAMES[look] ?? "plan";
  watcher = (await import("./debug.js")).watch(() => {
    if (!facts) return { phase: "opening", kind: "rest", clock, ratio: finest, built: 0, kits: KITS, lost, flat, running: raf !== 0, inSight, playing, calm: calm.matches, wrong, pen: rough };
    const { from, to, p } = changeAt(clock), changing = p < 1;
    return {
      phase: changing ? `${name(from)} to ${name(to)}, ${Math.round(p * 100)}%` : clock < FIRST && !pick ? "drawing the plan" : `resting on ${name(to)}`,
      kind: asking.ink > 0 ? "asked" : changing ? "change" : moves() ? "plan" : "rest",
      clock, ratio: finest, built: built.size, kits: KITS, lost, flat,
      running: raf !== 0, inSight, playing, calm: calm.matches, wrong, pen: rough,
    };
  });
}
if (MEASURE && asked.has("measure")) (await import("./measure.js")).measure(() => {
  const { from, to, p } = facts ? changeAt(clock) : { from: -1, to: -1, p: 1 }, walking = Boolean(model?.inside);
  return { up: Boolean(model), walking, kit: walking ? Number(document.querySelector(".walk")?.dataset.kit ?? -1) : to, part: !facts ? "opening" : p < 1 ? "kit change on the map" : built.size < KITS ? "map, kits loading" : "map" };
});
let late = false;
const fonts = Promise.race([
  Promise.all([document.fonts.load("20px 'Routed Gothic'"), document.fonts.load("20px 'Everyroom Hand'")]),
  new Promise((done) => setTimeout(() => { late = true; done(); }, 1200)),
]).catch(() => {});
await fonts;
const inTime = !late;
/** Starts the drawing. With reduced motion the finished map shows at once, in its first kit as soon as that is built. */
function open() {
  clock = calm.matches ? (flat ? FIRST - 0.01 : FIRST) : 0;
  if (calm.matches && !flat) pick = { from: -1, to: ROUND[0], t: 9 };
  setPlaying(!calm.matches && !flat);
  wake();
}
function noModel(error) {
  console.warn("The page shows the drawing only.", error);
  slip(error);
  if (!flat) goFlat();
}
let address, preparing;
function prepare() {
  if (!facts || flat || preparing === facts) return;
  const current = preparing = facts;
  fill().catch(error => { if (current === facts) noModel(error); });
}
function clearOrder() {
  visit.stop();
  halls?.remove();
  facts = plan = route = places = viewNow = placing = pick = redraw = last = undefined;
  built.clear();
  if (up3D && !lost) model.clear();
  up3D = false;
  setPlaying(false);
  shown = -2;
  peek = peekTo = 0;
  steps.style.opacity = 0;
  putBack();
  sheet.classList.add("empty");
}

function showOrder(text, look, opening) {
  load(JSON.parse(text), opening);
  if (opening) open();
  else {
    clock = FIRST - 0.01;
    setPlaying(false);
    if (flat) look = -1;
    pick = { from: -1, to: look, t: calm.matches || look < 0 ? 9 : 0 };
    if (!calm.matches && look < 0) redraw = { t: .14 };
    wake();
  }
  if (asked.has("at")) { frozen = true; clock = +asked.get("at"); }
  if (opening || look >= 0) prepare();
  if (!opening) draw();
}
if (mine) {
  $("answer").textContent = "";
  document.querySelector(".art").hidden = true;
  sheet.classList.remove("ordering");
  sheet.setAttribute("aria-busy", "false");
  $("order").hidden = $("share").hidden = $("take").hidden = true;
  $("example").hidden = false;
  $("inside").disabled = false;
  $("next").onclick = () => location.assign("./");
  showOrder(JSON.stringify(await jsonOf(`maps/mine-${seed}.json`)), -1, true);
} else {
  try {
    address = await liveOrder({ clear: clearOrder, draw: showOrder, look: () => pick?.to ?? Math.max(-1, shown) });
  } catch (error) {
    slip(error);
    sheet.classList.add("empty");
    sheet.setAttribute("aria-busy", "false");
    $("answer").textContent = "The library didn’t load.";
    $("retry").hidden = false;
    $("retry").onclick = () => location.reload();
    $("next").disabled = $("share").disabled = true;
  }
}
if (!inTime) document.fonts.ready.then(() => layout());
globalThis.hero = {
  /** Draws the page as it is `t` seconds after it opens, and stops the clock there. asked: a point that one taps. lean: how far it is dragged round. */
  at(t, asked, lean = 0) {
    frozen = true;
    peek = peekTo = lean;
    pick = undefined;
    clock = t;
    asking.ink = 0;
    draw();
    if (!asked) return;
    askAt(...asked);
    Object.assign(asking, { ink: asking.wanted, drawn: asking.long });
    draw(true);
  },
  get state() { return { seed, clock, shown, ready: built.size === KITS && !flat, laidIn, finest, rough, places, notes: told.map(({ element, at }) => [[...element.children].map((span) => span.textContent).join(" / "), at]), asked: asking.way?.steps }; },
  /** What was drawn last, for site-hero/check.mjs. */
  get drawn() { return { facts, plan, size, view: viewNow, notes: drawnNotes, told }; },
};
