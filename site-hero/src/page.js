// The page below the first screen. It is the same sheet: one grid runs behind it, and each map is drawn on that grid by
// the same pen. One amber way comes down the margin as one reads, and goes in at the door of each map it comes to.
// A drawing is drawn once, when it comes into view. A film loads as it comes near, and plays only in sight.
import { clamp, drawInk, drawSheet, drawingOf, placeTags, smooth, wobble } from "./draw.js";
import { hallControls } from "./halls.ts";
import { factsOf, routeOf } from "./plan.js";
import { FLAT, viewOf } from "./view.js";

const $ = (id) => document.getElementById(id);
const page = $("page"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isPhone = () => innerWidth < 860;
const grid = () => parseFloat(getComputedStyle(page).getPropertyValue("--g"));
const jsonOf = async (url) => { const answer = await fetch(url); if (!answer.ok) throw new Error(`${url}: ${answer.status}`); return answer.json(); };
const make = (name, attributes, inside = "") => { const e = document.createElementNS("http://www.w3.org/2000/svg", name); for (const [key, value] of Object.entries(attributes)) e.setAttribute(key, value); e.innerHTML = inside; return e; };

/** Calls `then` once, when `element` is near enough. */
const once = (element, rootMargin, then, threshold = 0) => {
  const watch = new IntersectionObserver((seen) => { if (seen.some((each) => each.isIntersecting)) { watch.disconnect(); then(); } }, { rootMargin, threshold });
  watch.observe(element);
};

// --- The maps ---

/** The same map without its last hallway, as the planted bug leaves it. */
function withoutLast(json) {
  const gone = json.hallways.at(-1), own = new Set(gone.parts.flatMap(({ x, y, width, height }) => Array.from({ length: width * height }, (_, i) => `${x + (i % width)},${y + Math.floor(i / width)}`)));
  return { gone, json: { ...json, hallways: json.hallways.slice(0, -1), floor: json.floor.map((row, y) => [...row].map((c, x) => (own.has(`${x},${y}`) ? "#" : c)).join("")) } };
}

const roundRoom = ({ x, y, width, height }) => ({ cx: x + width / 2, cy: y + height / 2, rx: width * 0.66, ry: height * 0.68 });
const PLANS = {
  // A room that lost its only hallway.
  lost: { map: "mine-1", cut: true, marks: ({ map }) => [{ loop: roundRoom(map.rooms.find((room) => room.id === 7)), n: 3 }], points: [{ from: [11.2, 25.6], to: [14.8, 28.4], bend: -0.2, n: 8 }] },
  // The start that lost its only hallway.
  stuck: { map: "mine-4", cut: true, marks: (_, gone) => gone.parts.map(({ x, y, width, height }) => ({ loop: { cx: x + width / 2, cy: y + height / 2, rx: 3, ry: height / 2 + 0.2 }, n: 5 })) },
  made: { map: "dungeon-1" },
  walked: { map: "dungeon-1", plain: true },
};
const DRAW = 2.2, WALKED = 2.4, MARK = 0.9;

async function planOf(figure) {
  const { map, cut, marks, plain, points = [] } = PLANS[figure.dataset.plan], canvas = figure.querySelector("canvas"), pen = canvas.getContext("2d");
  const made = cut ? withoutLast(await jsonOf(`maps/${map}.json`)) : { json: await jsonOf(`maps/${map}.json`) };
  const facts = factsOf(made.json), route = routeOf(facts), door = facts.map.doors.find((each) => each.leads_to === null && each.room === facts.map.start);
  const loops = marks?.(facts, made.gone) ?? [], hands = [...figure.querySelectorAll(".hand")];
  // The way comes in at the start's own door.
  const first = route.ends.get(facts.map.start).point, sill = [door.x + door.width / 2, door.y + door.height + 1];
  const enter = [sill, [sill[0], first[1]], first].slice(1).map((to, i) => ({ from: i ? [sill[0], first[1]] : sill, to, at: 0 }));
  let size, view, plan, t = still ? Infinity : 0, began, raf = 0;

  const halls = figure.dataset.plan === "made" && hallControls(figure, figure.querySelector(".verdict"), facts, () => {
    cancelAnimationFrame(raf);
    raf = 0;
    began = t = Infinity;
    draw();
  });
  function layout() {
    const g = grid(), wide = figure.clientWidth, { map: { width: w, height: h } } = facts;
    const s = Math.min(g * (figure.dataset.scale ?? 1), wide / w), left = figure.getBoundingClientRect().left + scrollX, top = figure.getBoundingClientRect().top + scrollY - page.offsetTop;
    // The map's squares are the sheet's own, wherever it is drawn at the sheet's size.
    const snap = (v, at) => (s === g ? Math.ceil((v + at) / g) * g - at : v);
    const x = snap(Math.max(0, (wide - w * s) / 2 - g), left), y = snap(0, top), height = Math.ceil(y + (h + (plain ? 0 : 2)) * s);
    const ratio = Math.min(devicePixelRatio || 1, 2);
    // A loop round a room at the map's edge goes past it, so the canvas does too.
    const past = plain ? 0 : 3 * s, over = wide + 2 * past;
    size = { width: over, height, ratio, s, x, y };
    canvas.width = Math.round(over * ratio);
    canvas.height = Math.round(height * ratio);
    Object.assign(canvas.style, { width: `${over}px`, height: `${height}px`, marginLeft: `${-past}px` });
    view = viewOf(facts.map, FLAT, { s, x: past + x + (w * s) / 2, y: y + (h * s) / 2 });
    plan = { ...drawingOf(facts, { ...route, runs: [...route.runs, ...enter] }, isPhone()), clear: true, sizes: [] };
    placeTags(plan, s);
    if (halls) halls.place(view, -past);
    for (const lit of figure.querySelectorAll(".lit")) { lit.setAttribute("viewBox", `0 0 ${w} ${h}`); Object.assign(lit.style, { left: `${x}px`, top: `${y}px`, width: `${w * s}px`, height: `${h * s}px` }); }
    for (const hand of hands) { const [a, b] = ((grid() <= 10 && hand.dataset.small) || hand.dataset.at).split(",").map(Number); Object.assign(hand.style, { left: `${x + a * s}px`, top: `${y + b * s}px` }); }
  }

  function draw() {
    const cut = halls && halls.cut;
    const { ratio, width, height, s } = size, walk = clamp((t - DRAW) / WALKED), front = walk * route.length, marked = clamp((t - DRAW - (route.length ? WALKED : 0.5)) / MARK);
    drawSheet(pen, ratio, width, height, view, plan, clamp(t / DRAW), plain ? 0 : 1, 1);
    if (made.gone && t > DRAW * 0.8) {
      pen.setLineDash([4, 4]);
      pen.lineWidth = 1.2;
      pen.strokeStyle = `rgba(234, 243, 255, ${0.8 * clamp((t - DRAW * 0.8) * 3)})`;
      for (const { x, y, width: w, height: h } of made.gone.parts) { const [a, b] = view.at(x, y); pen.strokeRect(a, b, w * s, h * s); }
      pen.setLineDash([]);
    }
    // On one canvas, the ink goes over the plan and must not wipe it.
    pen.save();
    if (!plain) {
      const into = clamp((t - DRAW + 0.35) / 0.35);
      if (into > 0) {
        const bend = [sill[0], first[1]], legs = [[sill, bend], [bend, first]], long = legs.map(([a, b]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]));
        let left = into * (long[0] + long[1]);
        pen.strokeStyle = "#ffc24d"; pen.lineWidth = Math.max(2, s * 0.17); pen.lineCap = pen.lineJoin = "round";
        pen.beginPath(); pen.moveTo(...view.at(...sill));
        legs.forEach(([a, b], i) => { const k = long[i] ? clamp(left / long[i]) : 1; if (left > 0) pen.lineTo(...view.at(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)); left -= long[i]; });
        pen.stroke();
      }
      drawInk(pen, ratio, width, height, view, cut?.route ?? route, { ...plan, order: cut?.order ?? plan.order, clear: true }, { front: cut ? Infinity : walk > 0 ? Math.max(0.01, front) : 0, ticked: (at) => cut ? 1 : clamp((front - at) / 3 + (walk === 1 ? 1 : 0)), hidden: 0, art: 0, pale: 0, way: 1, asking: { ink: 0 } },
        [...loops.map(({ loop, n }) => ({ loop: { ...loop, turn: -2.4 }, looped: marked, held: 1, ink: 0, n, marks: [], drawn: 0 })),
          ...points.map(({ from, to, bend, n }) => ({ from: view.at(...from), to: view.at(...to), bend, n, ink: 1, held: 0, marks: [], drawn: clamp((t - DRAW - WALKED - 1.1) / 0.6) }))]);
    }
    pen.restore();
    if (cut) halls.paint(pen, view);
    for (const [i, hand] of hands.entries()) hand.style.opacity = clamp((t - DRAW - (route.length ? WALKED : 0.5) - 0.5 - i * 0.4) * 3);
  }

  const DONE = DRAW + WALKED + MARK + 2;
  function tick(now) {
    began ??= now;
    t = (now - began) / 1000;
    draw();
    if (t < DONE) raf = requestAnimationFrame(tick); else { t = Infinity; raf = 0; }
  }
  layout();
  if (still) draw();
  return { figure, facts, layout() { layout(); if (!raf && (still || t === Infinity)) draw(); }, start() { if (!still && !began) raf = requestAnimationFrame(tick); },
    /** Where the page's way goes in, in pixels from the figure's corner. */
    sill: () => [size.x + sill[0] * size.s, size.y + sill[1] * size.s], get size() { return size; } };
}

const plans = new Map();
for (const figure of page.querySelectorAll(".plan")) once(figure, "900px", async () => {
  const plan = await planOf(figure);
  plans.set(figure.dataset.plan, plan);
  figure.classList.add("ready");
  layWay();
  if (figure.dataset.plan === "made") tellOrder(plan);
  if (figure.dataset.plan === "stuck") cutOff(plan);
  once(figure, "0px", () => { plan.start(); figure.classList.add("on"); }, isPhone() ? 0.3 : 0.4);
});

/** Hatches each room that the bug cut off, one after another. */
function cutOff({ facts: { map } }) {
  const lost = map.rooms.filter((room) => room.id !== map.start).sort((a, b) => b.y - a.y);
  const floor = ({ x, y, width, height }) => Array.from({ length: width * height }, (_, i) => [x + (i % width), y + Math.floor(i / width)]).filter(([a, b]) => map.floor[b][a] !== "#").map(([a, b]) => `M${a} ${b}h1v1h-1z`).join("");
  $("cutoff").innerHTML = `<defs><pattern id="hatch" width="1.1" height="1.1" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V1.1"/></pattern></defs>` + lost.map((room, i) => `<path class="off" style="--i:${i}" fill="url(#hatch)" d="${floor(room)}"/>`).join("");
}

// --- Thirty-six maps, small ---

once($("crowd"), "700px", async () => {
  const canvas = $("crowd"), pen = canvas.getContext("2d"), maps = await jsonOf("maps/crowd.json"), odd = maps.findIndex((map) => map.odd);
  let t = still ? Infinity : 0, began, cell, across;
  const layout = () => {
    const wide = canvas.parentElement.clientWidth, ratio = Math.min(devicePixelRatio || 1, 3);
    across = isPhone() ? 6 : 9;
    cell = wide / across;
    canvas.width = Math.round(wide * ratio);
    canvas.height = Math.round((maps.length / across) * cell * ratio);
    canvas.style.height = `${(maps.length / across) * cell}px`;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw();
  };
  const draw = () => {
    pen.clearRect(0, 0, 9999, 9999);
    pen.lineCap = pen.lineJoin = "round";
    maps.forEach(({ w, h, loops, runs, long }, n) => {
      const s = (cell * 0.84) / 60, x = (n % across) * cell + (cell - w * s) / 2, y = Math.floor(n / across) * cell + (cell - h * s) / 2, mine = clamp(t * 1.6 - n * 0.045);
      if (mine <= 0) return;
      pen.globalAlpha = mine;
      pen.strokeStyle = "#eaf3ff"; pen.lineWidth = 0.9;
      pen.beginPath();
      for (const loop of loops) { for (let i = 0; i < loop.length; i += 2) pen[i ? "lineTo" : "moveTo"](x + loop[i] * s, y + loop[i + 1] * s); pen.closePath(); }
      pen.stroke();
      const front = clamp((t - 1.2 - n * 0.03) / 1.6) * long;
      pen.globalAlpha = 1;
      pen.strokeStyle = "#ffc24d"; pen.lineWidth = isPhone() ? 1.1 : 1.3;
      pen.beginPath();
      for (let i = 0; i < runs.length; i += 5) {
        const [a, b, c, d, at] = runs.slice(i, i + 5), k = clamp((front - at) / (Math.abs(a - c) + Math.abs(b - d)));
        if (k > 0) { pen.moveTo(x + a * s, y + b * s); pen.lineTo(x + (a + (c - a) * k) * s, y + (b + (d - b) * k) * s); }
      }
      pen.stroke();
    });
    // Then the pen finds it.
    const looped = smooth(clamp((t - 4.4) / 0.9)), points = [], cx = ((odd % across) + 0.5) * cell, cy = (Math.floor(odd / across) + 0.5) * cell;
    if (looped > 0) {
      for (let i = 0; i <= 50 * looped; i++) { const k = i / 50, a = -2.2 + k * Math.PI * 3.9; points.push([cx + Math.cos(a) * cell * (0.47 + 0.06 * k), cy + Math.sin(a + 0.1) * cell * (0.43 + 0.06 * k)]); }
      for (const [color, width] of [["rgba(8, 28, 60, .8)", 5], ["#ffc24d", 2.2]]) { pen.strokeStyle = color; pen.lineWidth = width; pen.beginPath(); points.forEach((at, i) => pen[i ? "lineTo" : "moveTo"](...at)); pen.stroke(); }
    }
  };
  const tick = (now) => { began ??= now; t = (now - began) / 1000; draw(); if (t < 5.5) requestAnimationFrame(tick); else t = Infinity; };
  layout();
  layouts.push(layout);
  if (!still) once(canvas, "0px", () => requestAnimationFrame(tick), 0.4);
});

// --- The order: a line of it lights up what it asks for ---

/** For each line: what it means, and whether it is proved (true), tested (false) or neither (""). */
const MEANS = {
  path: ["five rooms from the start to the boss", "Proved: 9 rooms in all"], sides: ["four more rooms off that path, with the items", "Proved: 9 rooms in all"],
  room_width: ["each room is 7 to 11 squares wide", false], room_height: ["each room is 7 to 9 squares high", false],
  hallway: ["hallways are 1 square wide", false], gap: ["3 to 5 squares from one room to the next", ""],
  wall: ["no wall thinner than 2 squares across, 3 down", true], loops: ["two more hallways, so that there is a way round", false],
  corners: ["15 rooms of 100 lose a corner. Here, none did", ""], heading: ["the path goes north", ""],
  join: ["hallways join the rooms, not doors", true], ending: ["the last room holds the boss", true],
  most_product: ["how large the map may be", true], seed: ["another number gives another map", ""],
};

function tellOrder({ facts: { map } }) {
  const lit = $("lit"), means = $("means"), lines = [...$("order").querySelectorAll("button")];
  const box = ({ x, y, width, height }, name = "") => `<rect class="${name}" x="${x}" y="${y}" width="${width}" height="${height}"/>`, halls = (list) => list.flatMap((hall) => hall.parts).map((part) => box(part)).join("");
  const main = map.rooms.filter((room) => room.id < 5), side = map.rooms.filter((room) => room.id > 4), all = (list) => list.map((room) => box(room)).join("");
  const wide = ({ x, y, width, height }) => `<path d="M${x + 0.4} ${y + height / 2}h${width - 0.8}m-.8 -.6l.8 .6-.8 .6M${x + 1.2} ${y + height / 2 - 0.6}l-.8 .6 .8 .6"/>`;
  const high = ({ x, y, width, height }) => `<path d="M${x + width / 2} ${y + 0.4}v${height - 0.8}m-.6 -.8l.6 .8 .6-.8M${x + width / 2 - 0.6} ${y + 1.2}l.6-.8 .6 .8"/>`;
  const from = map.rooms.find((room) => room.id === map.start), to = map.rooms.find((room) => room.id === map.end);
  const PARTS = {
    path: all(main), sides: all(side), room_width: map.rooms.map(wide).join(""), room_height: map.rooms.map(high).join(""), hallway: halls(map.hallways), gap: halls(map.hallways.slice(0, 8)),
    wall: map.rooms.map(({ x, y, width, height }) => box({ x: x - 0.5, y: y - 0.5, width: width + 1, height: height + 1 }, "line")).join(""), loops: halls(map.hallways.slice(8)), corners: "",
    heading: `<path d="M${from.x + from.width + 1.6} ${from.y + from.height}V${to.y}m-1 1.4l1-1.4 1 1.4"/>`, join: halls(map.hallways), ending: all([to]), most_product: box({ x: 0, y: 0, width: map.width, height: map.height }, "line"), seed: "",
  };
  const show = (button) => {
    const key = button.dataset.key, [say, proved] = MEANS[key];
    for (const line of lines) line.setAttribute("aria-pressed", String(line === button));
    lit.innerHTML = PARTS[key];
    const how = proved === true ? "proved" : proved === false ? "tested" : proved;
    means.innerHTML = how ? `${say} <span>${how}</span>` : say;
  };
  for (const line of lines) for (const name of ["click", "pointerenter", "focus"]) line.addEventListener(name, () => show(line));
  show(lines[0]);
}

// --- The films ---

/** One plain name for each kit, on the whole page. The makers' own names are in the credits. */
const NAMES = { "kaykit-dungeon": "Dungeon", "kenney-town": "Town", "kenney-nature": "Nature", "kenney-holiday": "Holiday", "kaykit-restaurant": "Restaurant", "kenney-space": "Space station", "tiny-dungeon": "Tiny Dungeon", "tiny-town": "Tiny Town" };

const PLAY = { "one-walk": { wide: "one-walk-wide", tall: "one-walk-tall" }, "2d-and-3d": { wide: "2d-and-3d-wide", tall: "2d-and-3d-tall" } };
for (const film of page.querySelectorAll(".film")) {
  const video = film.querySelector("video"), hold = film.querySelector(".hold"), name = film.dataset.film;
  let wanted = !still, seen = false, opened = name !== "one-walk", opening;
  film.stop = () => { wanted = false; go(); };
  const shape = () => PLAY[name][isPhone() ? "tall" : "wide"], button = () => { hold.classList.toggle("off", video.paused); hold.setAttribute("aria-label", video.paused ? "Play the film" : "Pause the film"); };
  const go = () => {
    clearTimeout(opening);
    // The walk opens on one good picture. A moment later the film takes over.
    if (!opened && wanted && seen) { opening = setTimeout(() => { opened = true; go(); }, 1900); return; }
    if (wanted && seen) video.play().catch(() => {}); else video.pause();
  };
  button();
  for (const event of ["play", "pause"]) video.addEventListener(event, button);
  hold.addEventListener("click", () => { opened = true; wanted = video.paused; seen = true; go(); });
  once(film, "1200px", () => { video.poster = name === "one-walk" ? "media/spot-kaykit-dungeon.jpg" : `media/${shape()}.jpg`; });
  once(film, "500px", () => { video.src = `media/${shape()}.mp4`; video.preload = still ? "metadata" : "auto"; });
  new IntersectionObserver(([{ isIntersecting }]) => { seen = isIntersecting; go(); }, { threshold: 0.25 }).observe(film);
  if (name === "one-walk") once(film, "900px", () => walkAlong(video, film));
  else once(film, "900px", () => pairNames(video));
}

/** Names the kits of both halves in step with the film. */
async function pairNames(video) {
  const { two_and_three_d: { kits } } = await jsonOf("media/kits.json"), each = ({ id, maker }) => `${NAMES[id]}<small>${maker}</small>`;
  $("pair").innerHTML = ["flat", "solid"].map((half) => `<p>${half === "flat" ? "2D" : "3D"} ${kits.map((kit) => `<span>${each(kit[half])}</span>`).join("")}</p>`).join("");
  let up = -1;
  const show = () => {
    const at = Math.max(0, kits.findIndex(({ fade_out_middle: middle }) => video.currentTime < middle));
    if (at !== up) { up = at; for (const half of $("pair").children) [...half.querySelectorAll("span")].forEach((name, i) => name.classList.toggle("on", i === at)); }
    if (!video.paused) requestAnimationFrame(show);
  };
  for (const event of ["play", "seeked"]) video.addEventListener(event, show);
  show();
}


/** Sets each kit's name in step with the film, and moves a dot along the plan. A name stops the film and shows one spot in that kit. */
async function walkAlong(video, film) {
  const [{ one_walk: { kits, fade_seconds: fade, seconds, stills_at: spot } }, { step, at }] = await Promise.all([jsonOf("media/kits.json"), jsonOf("media/walk.json")]);
  const now = $("now"), list = $("kitlist"), walker = $("walker");
  now.innerHTML = kits.map(({ id, maker }) => `<span>${NAMES[id]}<small>${maker}</small></span>`).join("");
  list.innerHTML = kits.map(({ id }) => `<button>${NAMES[id]}</button>`).join("") + `<i class="mark"></i>`;
  walker.innerHTML = `<path class="past" d="M${at.map((spot) => spot.join(" ")).join("L")}Z"/><path class="came" pathLength="1" d="M${at.map((spot) => spot.join(" ")).join("L")}Z"/><circle r="1.5"/>`;
  const names = [...now.children], buttons = [...list.querySelectorAll("button")], [, came, dot] = walker.children, mark = list.querySelector(".mark");
  let up = -1, picked = -1, asked = 0;
  const pick = async (i) => {
    const turn = ++asked, picture = new Image();
    film.stop();
    picked = i;
    show();
    picture.alt = `The spot marked on the plan, in the ${NAMES[kits[i].id]} kit.`;
    picture.src = `media/spot-${kits[i].id}.jpg`;
    await picture.decode().catch(() => {});
    if (turn !== asked) return;
    $("spot").append(picture);
    if (!still) picture.animate([{ opacity: 0 }, { opacity: 1 }], 220);
    setTimeout(() => { while ($("spot").children.length > 1 && $("spot").lastChild !== $("spot").firstChild) $("spot").firstChild.remove(); }, 260);
  };
  // The picture fades out over the film, once the film moves.
  video.addEventListener("playing", () => {
    asked++; picked = -1;
    for (const old of $("spot").children) (still ? Promise.resolve() : old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, fill: "forwards" }).finished).then(() => old.remove());
    run();
  });
  if (video.paused && video.currentTime === 0) { const first = new Image(); first.alt = ""; first.src = "media/spot-kaykit-dungeon.jpg"; $("spot").append(first); picked = 0; }
  const show = () => {
    const t = picked < 0 ? video.currentTime % seconds : spot, n = Math.min(at.length - 1, Math.floor(t / step)), k = clamp(t / step - n), [a, b] = [at[n], at[(n + 1) % at.length]];
    dot.setAttribute("transform", `translate(${a[0] + (b[0] - a[0]) * k} ${a[1] + (b[1] - a[1]) * k})`);
    came.style.strokeDashoffset = 1 - t / seconds;
    // Each name fades with its kit: the old one is gone before the next comes.
    const which = kits.findIndex(({ fade_out_middle: middle }) => t < middle), one = picked >= 0 ? picked : which < 0 ? 0 : which;
    const half = fade / 2, last = clamp((t - seconds + half) / half);
    kits.forEach(({ start, end }, i) => { names[i].style.opacity = picked >= 0 ? +(i === picked) : Math.max(i ? 0 : last, Math.min(i ? clamp((t - start - half) / half) : 1, clamp((end - half - t) / half))); });
    if (one === up) return;
    up = one;
    buttons.forEach((each, i) => each.setAttribute("aria-pressed", String(i === one)));
    const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = buttons[one];
    mark.style.transform = isPhone() ? `translate(${x + w / 2}px, 0)` : `translate(0, ${y + h / 2}px)`;
    if (list.scrollWidth > list.clientWidth) list.scrollTo({ left: x + w / 2 - list.clientWidth / 2, behavior: still ? "instant" : "smooth" });
  };
  buttons.forEach((each, i) => each.addEventListener("click", () => pick(i)));
  const run = () => { show(); if (!video.paused) requestAnimationFrame(run); };
  for (const event of ["play", "seeked", "loadedmetadata"]) video.addEventListener(event, run);
  layouts.push(() => { up = -1; show(); });
  show();
}

$("again").addEventListener("click", () => { scrollTo({ top: 0, behavior: still ? "instant" : "smooth" }); $("next").focus({ preventScroll: true }); $("next").click(); });

$("copy").addEventListener("click", async () => {
  const text = [...page.querySelectorAll(".steps-list code")].map((line) => line.textContent).join("\n");
  // Away from https, a browser has no clipboard to give, so the commands are marked instead.
  try { await navigator.clipboard.writeText(text); $("copy").textContent = "Copied"; } catch { getSelection().selectAllChildren(page.querySelector(".steps-list")); $("copy").textContent = "Marked. Copy them now."; }
  setTimeout(() => { $("copy").textContent = "Copy the commands"; }, 2500);
});

// --- The way down the page ---

const trunk = $("trunk"), layouts = [];
let front = 0, branches = [], raf = 0, lastTime;

/** Where each line of words in a section stands. */
const linesOf = (part) => [...part.querySelectorAll("p, figcaption, li")].filter((each) => each.offsetWidth).flatMap((each) => {
  const range = document.createRange();
  range.selectNodeContents(each);
  return [...range.getClientRects()];
});

/** Works out where the way goes: down the margin, past each heading, and in at the door of each map. */
function layWay() {
  const top = page.getBoundingClientRect().top, x = trunk.offsetLeft + 1.5;
  const done = new Set(branches.filter((each) => each.on).map((each) => each.key));
  const list = [...page.querySelectorAll("h2")].map((head) => { const box = head.querySelector(".pen").getBoundingClientRect(); return { key: head, y: box.top - top + box.height * 0.5, head }; });
  for (const { figure, sill } of plans.values()) {
    if (figure.dataset.plan === "walked") continue;
    const box = figure.getBoundingClientRect(), [a, b] = sill(), words = linesOf(figure.closest(".part"));
    let y = box.top - top + b + grid();
    // It goes a little lower where it would run through a line of words.
    for (let n = 0; n < 12 && words.some((line) => line.left < box.left + a && line.right > x && Math.abs((line.top + line.bottom) / 2 - top - y) < line.height / 2 + 5); n++) y += grid() / 2;
    list.push({ key: figure, y, path: `M${x} ${y}H${box.left + a}V${box.top - top + b}`, long: box.left + a - x + grid() });
  }
  const end = $("end").getBoundingClientRect();
  list.push({ key: "end", y: end.top - top + 40, path: `M${x} ${end.top - top + 40}H${end.left}`, long: end.left - x });
  for (const { element } of branches) element?.remove();
  branches = list.sort((a, b) => a.y - b.y);
  for (const each of branches) {
    if (each.path) {
      each.element = make("svg", { class: "branch" }, `<path pathLength="1" d="${each.path}"/>`);
      each.element.style.setProperty("--long", `${Math.max(0.25, each.long / 1100)}s`);
      page.insertBefore(each.element, trunk);
    }
    if (done.has(each.key)) { each.on = true; each.element?.classList.add("on", "at-once"); }
  }
  trunk.style.height = `${branches.at(-1).y - trunk.offsetTop}px`;
  if (still) front = Infinity;
  move();
}

const reach = () => Math.min(branches.at(-1)?.y ?? 0, innerHeight * 0.66 - page.getBoundingClientRect().top);
function move(now) {
  raf = 0;
  const goal = still ? Infinity : Math.max(front, reach()), step = lastTime === undefined || now === undefined ? 0.016 : Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  front = still ? Infinity : front + Math.min(goal - front, Math.max(4, (goal - front) * step * 7));
  trunk.style.setProperty("--front", `${Math.max(0, Math.min(front, branches.at(-1)?.y ?? 0) - trunk.offsetTop)}px`);
  trunk.classList.toggle("moving", goal - front > 1);
  for (const each of branches) if (!each.on && front >= each.y - 1) { each.on = true; each.element?.classList.add("on"); each.head?.classList.add("reached"); }
  if (goal - front > 0.5) raf = requestAnimationFrame(move); else lastTime = undefined;
}
addEventListener("scroll", () => { raf ||= requestAnimationFrame(move); }, { passive: true });

for (const head of page.querySelectorAll("h2, .code.big")) once(head, "0px 0px -12% 0px", () => head.classList.add("on"), 0.2);

// WebKit does not say when a drawing on its own comes into sight, so the words under it do.
once(page.querySelector(".order .lead"), "0px", () => { for (const flow of page.querySelectorAll(".flow")) flow.classList.add("on"); }, 0.5);

let width = innerWidth;
new ResizeObserver(() => {
  if (width !== innerWidth) { width = innerWidth; for (const plan of plans.values()) plan.layout(); for (const layout of layouts) layout(); }
  layWay();
}).observe(page);
document.fonts.ready.then(layWay);
globalThis.lower = { plans, get front() { return front; } };
