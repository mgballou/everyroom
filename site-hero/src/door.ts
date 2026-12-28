// The unproved way into the walk: a door that stands open on the start room. It shows the walk's own picture from there.
import { contains, type Facts } from "./floor.ts";
import { loopsOf } from "./plan.js";
import type { Pose, Rect, Way } from "./camera.ts";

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

export function doorway(button: HTMLButtonElement, page: Page) {
  const at = (selector: string) => button.querySelector<HTMLElement>(selector)!;
  let facts: Facts | undefined, flat = false;
  // The view is one picture, a little wider than the door. The browser slides it to and fro, which looks like a slow turn of the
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
    if (flat || fresh || !seen) return;
    const live = at(".live") as HTMLCanvasElement, from = facts && atDoor(facts);
    if (from && document.visibilityState === "visible" && page.glimpse(live, from, lens())) { live.classList.add("on"); fresh = true; }
    else waiting = window.setTimeout(look, 250);
  };
  button.innerHTML = `<span class="view"><span class="slide"><canvas class="lines"></canvas><canvas class="live"></canvas></span></span>
    ${["", " right"].map(side => `<svg class="leaf${side}" viewBox="0 0 26 100" preserveAspectRatio="none" aria-hidden="true"><path d="M26 6 0 0v100l26-6"/><path class="planks" d="M8 2v96M16 4v92"/></svg>`).join("")}${words}`;
  new IntersectionObserver(entries => { seen = entries.at(-1)!.isIntersecting; button.classList.toggle("away", !seen); look(); }).observe(button);
  addEventListener("resize", () => { fresh = false; if (!flat) { draft(); look(); } });

  return {
    /** A new map is on the paper, or the page has another size. */
    map() {
      const now = page.facts();
      if (now !== facts) { facts = now; fresh = false; }
      if (!facts || flat) return;
      const lines = at(".lines") as HTMLCanvasElement, wanted = `${facts.map.width} ${lines.clientWidth}`;
      if (!fresh || key !== wanted) { key = wanted; at(".live").classList.remove("on"); fresh = false; clearTimeout(drafting); drafting = window.setTimeout(draft, drafting ? 0 : 900); }
      look();
    },
    /** How the walk opens from here. With reduced motion it is there at once. */
    way(): Way {
      if (page.calm) return { pose: facts && atDoor(facts) };
      return { rect: (): Rect => at(".view").getBoundingClientRect(), pose: pose() };
    },
    /** Without 3D there is no view: a plain button says so. */
    plain() {
      flat = true;
      clearTimeout(waiting);
      clearTimeout(drafting);
      button.innerHTML = words;
    },
  };
}
