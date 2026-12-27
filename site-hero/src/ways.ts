// Three unproved ways into the walk, for ?in=a, ?in=b and ?in=c: a view through the door, a figure on the map, and a
// thumb stick. The page loads this only when it is asked for one of them.
import { contains, type Facts } from "./floor.ts";
import { loopsOf } from "./plan.js";
import type { Drag, Pose, Rect, Way } from "./camera.ts";

type View = { at(x: number, y: number, h?: number): [number, number]; place: { s: number } };
type Box = { left: number; top: number; right: number; bottom: number };
type Page = {
  calm: boolean;
  facts(): Facts | undefined;
  /** Draws the walk's own picture into a small canvas. Says whether it could. */
  glimpse(picture: HTMLCanvasElement, pose: Pose, lens: number): boolean;
};
const words = `<span class="label">Step inside</span>`;

/** Just inside the door that leads out of the map, with the start room ahead. */
export function atDoor({ map }: Facts): Pose | undefined {
  const door = map.doors.find(d => d.leads_to === null && d.side === "south" &&
    contains(map.rooms.find(r => r.id === map.start)!, d.x, d.y-1));
  return door && { x: door.x+door.width/2, y: door.y-.35, yaw: 0 };
}

/** The room as the pen would draw it from there. It stands in until the 3D is up. */
function sketch(canvas: HTMLCanvasElement, { map }: Facts, { x, y, yaw }: Pose, focal: number) {
  const width = canvas.clientWidth, height = canvas.clientHeight, ratio = Math.min(2, devicePixelRatio);
  if (!width) return;
  canvas.width = Math.round(width*ratio);
  canvas.height = Math.round(height*ratio);
  const pen = canvas.getContext("2d")!, pitch = .19, near = .3, tall = 2;
  const [s, c, up, along] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
  type Spot = [number, number];
  const place = ([px, py]: Spot): Spot => [(px-x)*c + (py-y)*s, (px-x)*s - (py-y)*c]; // to the right, ahead
  const put = ([right, ahead]: Spot, h: number): Spot => {
    const deep = ahead*along - (h-.78)*up;
    return [width/2 + focal*right/deep, height/2 - focal*(ahead*up + (h-.78)*along)/deep];
  };
  /** The part of a line that lies ahead. */
  const cut = (a: Spot, b: Spot): [Spot, Spot] | undefined => {
    if (a[1] < near && b[1] < near) return;
    const at = (p: Spot, q: Spot): Spot => p[1] >= near ? p : [p[0]+(q[0]-p[0])*(near-p[1])/(q[1]-p[1]), near];
    return [at(a,b), at(b,a)];
  };
  pen.scale(ratio, ratio);
  pen.fillStyle = "#0b2850";
  pen.fillRect(0,0,width,height);
  pen.lineCap = pen.lineJoin = "round";
  pen.strokeStyle = "rgba(234,243,255,.26)";
  pen.lineWidth = 1;
  pen.beginPath();
  for (let j = 0; j < map.height; j++) for (let i = 0; i < map.width; i++) if (map.isFloor(i,j) && Math.hypot(i-x,j-y) < 18)
    for (const [a, b] of [[[i,j],[i+1,j]], [[i,j],[i,j+1]]] as [Spot, Spot][]) {
      const line = cut(place(a), place(b));
      if (line) { pen.moveTo(...put(line[0],0)); pen.lineTo(...put(line[1],0)); }
    }
  pen.stroke();
  // The far walls first, so that the near ones cover them.
  const walls: { line: [Spot, Spot]; ends: [boolean, boolean]; far: number }[] = [];
  for (const loop of loopsOf(map) as Spot[][]) loop.forEach((to, n) => {
    const from = loop.at(n-1)!, long = Math.ceil(Math.hypot(to[0]-from[0], to[1]-from[1]));
    // The door itself is open.
    if (from[1] === to[1] && Math.abs(from[1]-y) < .5 && Math.min(from[0],to[0]) <= x && Math.max(from[0],to[0]) >= x) return;
    for (let k = 0; k < long; k++) {
      const spot = (t: number): Spot => place([from[0]+(to[0]-from[0])*t/long, from[1]+(to[1]-from[1])*t/long]);
      const line = cut(spot(k), spot(k+1));
      if (line && Math.min(line[0][1],line[1][1]) < 24) walls.push({ line, ends: [k === 0, k === long-1], far: Math.hypot((line[0][0]+line[1][0])/2, (line[0][1]+line[1][1])/2) });
    }
  });
  pen.strokeStyle = "#eaf3ff";
  for (const { line: [a, b], ends, far } of walls.sort((p, q) => q.far-p.far)) {
    const [p, q, r, t] = [put(a,0), put(b,0), put(b,tall), put(a,tall)];
    pen.fillStyle = `hsl(214, 66%, ${Math.max(17, 31-far)}%)`;
    pen.beginPath(); pen.moveTo(...p); pen.lineTo(...q); pen.lineTo(...r); pen.lineTo(...t); pen.fill();
    pen.lineWidth = Math.max(.7, 2-far*.09);
    pen.beginPath(); pen.moveTo(...p); pen.lineTo(...q); pen.moveTo(...t); pen.lineTo(...r);
    if (ends[0]) { pen.moveTo(...p); pen.lineTo(...t); }
    if (ends[1]) { pen.moveTo(...q); pen.lineTo(...r); }
    pen.stroke();
  }
}

export function wayIn(kind: string, button: HTMLButtonElement, page: Page) {
  const at = (selector: string) => button.querySelector<HTMLElement>(selector)!;
  let thumb: Drag | undefined, flat = false;
  let facts: Facts | undefined, spot: { x: number; y: number; left: number; top: number } | undefined;

  // --- A: the view through the door ---
  // It is one picture, a little wider than the door. The browser slides it to and fro, which looks like a slow turn of the
  // head and costs no 3D drawing.
  let fresh = false, waiting = 0, drafting = 0, key = "", seen = false;
  const lens = () => { const { clientWidth: w, clientHeight: h } = at(".view"); return Math.max(h*.64, w*.49); };
  /** Where one stands, turned as far as the picture has slid. */
  const pose = () => {
    const from = facts && atDoor(facts);
    return from && { ...from, yaw: from.yaw - Math.atan(new DOMMatrix(getComputedStyle(at(".slide")).transform).e / lens()) };
  };
  /** The first one waits until the pen has begun on the map. */
  const draft = () => { if (facts) sketch(at(".lines") as HTMLCanvasElement, facts, atDoor(facts)!, lens()); };
  /** Takes the picture as soon as the 3D is up and the map rests. */
  const look = () => {
    clearTimeout(waiting);
    if (kind !== "a" || flat || fresh || !seen) return;
    const live = at(".live") as HTMLCanvasElement, from = facts && atDoor(facts);
    if (from && document.visibilityState === "visible" && page.glimpse(live, from, lens())) { live.classList.add("on"); fresh = true; }
    else waiting = window.setTimeout(look, 250);
  };
  if (kind === "a") {
    button.innerHTML = `<span class="view"><span class="slide"><canvas class="lines"></canvas><canvas class="live"></canvas></span></span>
      ${["", " right"].map(side => `<svg class="leaf${side}" viewBox="0 0 26 100" preserveAspectRatio="none" aria-hidden="true"><path d="M26 6 0 0v100l26-6"/><path class="planks" d="M8 2v96M16 4v92"/></svg>`).join("")}${words}`;
    new IntersectionObserver(entries => { seen = entries.at(-1)!.isIntersecting; button.classList.toggle("away", !seen); look(); }).observe(button);
    addEventListener("resize", () => { fresh = false; if (!flat) { draft(); look(); } });
  }

  // --- B: the figure at the door on the map ---
  if (kind === "b") button.innerHTML = `<svg class="figure" viewBox="0 0 40 52" aria-hidden="true">
      <ellipse class="ring" cx="20" cy="47" rx="15" ry="4"/>
      <g class="body"><g class="dark"><path id="who" d="M20 5a5.500 5.500 0 1 1 0 11 5.500 5.500 0 0 1 0-11M20 17c-6 0-9 6-10 19h20c-1-13-4-19-10-19M16 36v10M24 36v10"/></g>
      <use href="#who"/><path d="m26 22 6 4"/><g class="lamp"><circle class="glow" cx="33" cy="33" r="7"/><path d="M33 26v3m-3 0h6v7h-6z"/></g></g>
    </svg>${words}`;

  /** Where the figure stands, and the place for its words that covers least of the rooms and halls. */
  function settle(view: View, room: Box): Box[] {
    if (kind !== "b" || !facts || flat) return [];
    const door = atDoor(facts);
    if (!door) return [];
    const { map } = facts, label = at(".label"), wide = label.offsetWidth, high = label.offsetHeight;
    const foot = { x: door.x, y: door.y+.35 }, [x, y] = view.at(foot.x, foot.y);
    const on = (parts: typeof map.rooms | typeof map.doors) => parts.map(part => [...view.at(part.x, part.y), ...view.at(part.x+part.width, part.y+part.height)]);
    const rooms = on(map.rooms), halls = on(map.hallways.flatMap(h => h.parts) as typeof map.doors);
    const over = (b: Box, [l, t, r, u]: number[]) => Math.max(0, Math.min(r+6,b.right)-Math.max(l-6,b.left)) * Math.max(0, Math.min(u+6,b.bottom)-Math.max(t-6,b.top));
    // Beside the figure, or under its feet and as far to one side as it takes.
    const places = [[23, 12], [-23-wide, 12], ...[52, 68, 84].flatMap(low => Array.from({ length: 13 }, (_, i) => [-wide/2 + (i % 2 ? -1 : 1)*Math.ceil(i/2)*wide/12, low]))];
    let best: { cost: number; dx: number; dy: number; box: Box } | undefined;
    places.forEach(([dx, dy], i) => {
      const words = { left: x+dx, right: x+dx+wide, top: y+2+dy, bottom: y+2+dy+high };
      const box = { left: Math.min(x-20, words.left), right: Math.max(x+20, words.right), top: y+2, bottom: Math.max(y+52, words.bottom) };
      const cost = i + Math.max(0, room.left-box.left, box.right-room.right, box.bottom-room.bottom)*1e4 +
        rooms.reduce((sum, r) => sum+over(words,r), 0) + halls.reduce((sum, h) => sum+over(box,h)*40, 0);
      if (!best || cost < best.cost) best = { cost, dx, dy, box };
    });
    const { dx, dy, box } = best!;
    spot = { ...foot, left: box.left-x, top: 2 };
    Object.assign(button.style, { width: `${box.right-box.left}px`, height: `${box.bottom-box.top}px` });
    at(".figure").style.left = `${x-20-box.left}px`;
    Object.assign(label.style, { left: `${x+dx-box.left}px`, top: `${dy}px` });
    return [box];
  }

  // --- C: the thumb stick ---
  if (kind === "c") {
    button.innerHTML = `<span class="stick"><svg viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="50"/><circle class="inner" cx="52" cy="52" r="42"/><path class="ways" d="m46 16 6-6 6 6M46 88l6 6 6-6M16 46l-6 6 6 6M88 46l6 6-6 6"/></svg>
      <span class="knob"><svg viewBox="-13 -13 26 26" aria-hidden="true"><path d="M0-9 7 8 0 4-7 8z"/></svg></span></span>${words}<small>Push up to walk</small>`;
    const knob = at(".knob");
    let pushed = false;
    const move = (event: PointerEvent) => {
      if (thumb?.id !== event.pointerId || button.disabled) return;
      thumb.at = event.clientX; thumb.to = event.clientY;
      const dx = event.clientX-thumb.x, dy = event.clientY-thumb.y, long = Math.hypot(dx,dy), k = Math.min(1, 27/(long || 1));
      knob.style.transform = `translate(${dx*k}px, ${dy*k}px)`;
      if (dy < -16 && !pushed) { pushed = true; if (!button.hasAttribute("aria-busy")) button.click(); }
    };
    const drop = (event: PointerEvent) => {
      if (thumb?.id !== event.pointerId) return;
      thumb = undefined;
      knob.style.transform = "";
      button.classList.remove("held");
    };
    button.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0 || flat) return;
      pushed = false;
      thumb = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.clientX, to: event.clientY };
      button.classList.add("held");
    });
    // The push has already opened the walk. The click that ends it must not close it again.
    button.addEventListener("click", event => {
      if (pushed && event.detail > 0) { event.stopImmediatePropagation(); pushed = false; }
    }, true);
    button.addEventListener("keydown", event => {
      if (flat || !/^(arrowup|w)$/i.test(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      if (!event.repeat && !button.hasAttribute("aria-busy")) button.click();
    });
    addEventListener("pointermove", move);
    addEventListener("pointerup", drop);
    addEventListener("pointercancel", drop);
  }

  return {
    /** A new map is on the paper. Gives the boxes that the notes must keep off. */
    map(view: View, room: Box): Box[] {
      const now = page.facts();
      if (now !== facts) { facts = now; fresh = false; }
      if (kind === "a" && facts && !flat) {
        const lines = at(".lines") as HTMLCanvasElement, wanted = `${facts.map.width} ${lines.clientWidth}`;
        if (!fresh || key !== wanted) { key = wanted; at(".live").classList.remove("on"); fresh = false; clearTimeout(drafting); drafting = window.setTimeout(draft, drafting ? 0 : 900); }
        look();
      }
      return settle(view, room);
    },
    /** The map has moved, or another kit is up. */
    draw(view: View) {
      if (!spot || flat || kind !== "b") return;
      const [x, y] = view.at(spot.x, spot.y);
      button.style.transform = `translate(${x+spot.left}px, ${y+spot.top}px)`;
    },
    changed() { fresh = false; look(); },
    /** How the walk opens from here. */
    way(): Way {
      const from = facts && atDoor(facts);
      if (kind === "a" && !page.calm) return { rect: (): Rect => at(".view").getBoundingClientRect(), pose: pose() };
      return { pose: kind === "c" ? undefined : from, thumb: () => thumb };
    },
    /** Without 3D there is no view, no figure and no stick: a plain button says so. */
    plain() {
      flat = true;
      button.innerHTML = words;
      button.removeAttribute("style");
      button.classList.remove("held");
    },
  };
}
