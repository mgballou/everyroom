import { cameraFor, type Pose, type Rect, type Visit } from "./camera.ts";
import { guide } from "./guide.ts";
import { lesson } from "./lesson.ts";
import { Walker } from "./travel.ts";
import css from "./walk.css";

/** The walk's view of a map, drawn small for the page. */
export function glimpses(visit: Visit) {
  const walker = new Walker(visit.facts), camera = cameraFor(visit, walker, 0);
  let kit = -1, clean = true;
  return {
    draw(look: number, pose: Pose, picture: HTMLCanvasElement, box: Rect, ratio: number, lens: number) {
      const width = Math.min(picture.clientWidth, box.width), height = Math.min(picture.clientHeight, box.height);
      if (!width || !height) return false;
      Object.assign(walker, pose);
      camera.glimpse(look, width, height, box, ratio, clean || kit !== look, lens);
      kit = look;
      picture.dataset.kit = String(look);
      clean = false;
      const [w, h] = [Math.round(width*ratio), Math.round(height*ratio)], source = document.querySelector<HTMLCanvasElement>("#model")!;
      if (picture.width !== w || picture.height !== h) Object.assign(picture, { width: w, height: h });
      const pen = picture.getContext("2d")!;
      pen.clearRect(0,0,w,h);
      pen.drawImage(source, 0,0,w,h, 0,0,w,h);
      return true;
    },
    /** Puts back what the walk hides, before the map is drawn again. */
    restore() { if (!clean) { camera.restore(); clean = true; } },
  };
}

export function enter(visit: Visit, done: (kit: number) => void) {
  const { model, facts, built, way } = visit;
  const canvas = document.querySelector<HTMLCanvasElement>("#model")!;
  const sheet = document.getElementById("sheet")!, page = document.getElementById("page")!;
  const take = document.getElementById("take")!;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const walker = new Walker(facts);
  if (way?.pose) Object.assign(walker, way.pose);
  const camera = cameraFor(visit, walker, sheet.getBoundingClientRect().top);
  const root = document.createElement("section");
  root.className = "walk";
  root.setAttribute("aria-label", "Walk through the map");
  root.innerHTML = `<style>${css}</style>
    <button class="above">↑ Back to map</button>
    <button class="chart" aria-expanded="false" aria-label="Pick a room to walk to"><span class="total" role="status"></span><span class="pick">Pick a room</span></button>
    <div class="choose" hidden><div class="detail"></div><p>Pick a room to walk to</p></div>
    <div class="foot"><button class="through" aria-pressed="false" aria-label="Walk me through"><svg viewBox="0 0 14 14" aria-hidden="true"><path class="play" d="M3 1.5v11L12.500 7z"/><path class="pause" d="M3 1.500h3v11H3zm5 0h3v11H8z"/></svg><span></span></button><div class="swatches"></div></div>
    <p class="finish" role="status" hidden></p>`;
  const above = root.querySelector<HTMLButtonElement>(".above")!;
  const through = root.querySelector<HTMLButtonElement>(".through")!;
  const teach = lesson(root, matchMedia("(pointer: coarse)").matches, calm);
  const keys = new Set<string>();
  const events = new AbortController(), options = { signal: events.signal };
  let drag: { id: number; x: number; y: number; start: number; moved: boolean } | undefined;
  let kit = visit.shown, frame = 0, last = 0, progress = calm ? 1 : 0, leaving = false, stopped = false;
  let thrust = 0, stride = 0;
  // Who walks: nobody but the visitor, or the page, which drifts to the next room at first and goes all the way if asked.
  let led: "drift" | "through" | undefined, handled = false, pause = 0;
  function lead(by?: "drift" | "through") {
    if (led && !by) walker.path = [];
    led = by;
    pause = 0;
    through.setAttribute("aria-pressed", String(by === "through"));
    through.querySelector("span")!.textContent = by === "through" ? "Walking you through" : "Walk me through";
  }
  /** A touch or a key takes over at once. */
  function takeOver() { handled = true; lead(); walker.path = []; stride = 0; }
  lead();
  through.onclick = () => {
    handled = true;
    if (led === "through") lead();
    else {
      // After the last room, it starts again from the first.
      walker.path = [];
      if (!walker.onward(facts.order)) { walker.seen.clear(); walker.onward(facts.order); }
      lead("through");
      teach.hide();
    }
    wake();
  };
  const plan = guide(root,facts,walker,wake);
  const buttons = [...document.querySelectorAll<HTMLButtonElement>("#rule [data-look]")].filter(b => Number(b.dataset.look)>=2).map(source => {
    const n = Number(source.dataset.look);
    const button = document.createElement("button");
    button.textContent = source.textContent;
    button.onclick = () => { kit = n; wake(); };
    root.querySelector(".swatches")!.append(button);
    return { button, n };
  });

  function stop() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    events.abort();
    teach.stop();
    camera.restore();
    model.inside = false;
    sheet.insertBefore(canvas, document.getElementById("ink"));
    sheet.inert = take.inert = page.inert = false;
    document.documentElement.classList.remove("walking");
    root.remove();
    done(kit);
  }

  /** The part of the screen that the walk fills while it grows out of its picture. */
  function grown(): Rect | undefined {
    if (!way?.rect || progress >= 1) return;
    const from = way.rect(), k = progress*progress*(3-2*progress);
    const mix = (a: number, b: number) => a+(b-a)*k;
    return { left: mix(from.left,0), top: mix(from.top,0), width: mix(from.width,innerWidth), height: mix(from.height,innerHeight) };
  }

  function leave() {
    if (calm || progress === 0) return stop();
    if (progress === 1) camera.turnBack();
    leaving = true;
    wake();
  }

  function reset() {
    drag = undefined;
    keys.clear();
    thrust = stride = last = 0;
    lead();
    walker.path = [];
    teach.thumb();
    teach.keys(keys);
  }

  function wake() { if (!stopped) frame ||= requestAnimationFrame(tick); }
  function tick(now: number) {
    frame = 0;
    const dt = last ? Math.max(0,Math.min(.15, (now-last)/1000)) : 0;
    last = now;
    const flying = leaving || progress < 1;
    if (flying) {
      progress = Math.min(1,progress + dt * (way?.rect ? leaving ? -2 : 1.5 : leaving ? -1.1 : .78));
      if (progress <= 0 && leaving) return stop();
      if (progress === 1 && !handled && !calm && walker.onward(facts.order)) lead("drift");
    } else if (plan.open) {
      if (led) lead();
      handled = true;
    } else {
      const held = (key: string) => Number(keys.has(key));
      walker.yaw += (held("arrowright")-held("arrowleft"))*dt*2.3;
      const forward = held("w")+held("arrowup")-held("s")-held("arrowdown")+thrust;
      walker.steer(forward || Number(stride>0),held("d")-held("a"),dt);
      stride = Math.max(0,stride-dt);
      if (forward) teach.walking(dt);
      walker.follow(dt, led === "drift" ? .4 : led ? .8 : 1);
      if (led && !walker.path.length) {
        // It rests a moment in each room.
        if (led === "drift") lead();
        else if ((pause += dt) > .7) { pause = 0; if (!walker.onward(facts.order)) lead(); }
      }
    }
    root.style.setProperty("--in", String(Math.max(0,Math.min(1,progress*4-1))));
    if (root.dataset.kit !== String(kit)) root.dataset.kit = String(kit);
    for (const {button,n} of buttons) {
      if (button.disabled === built.has(n)) button.disabled = !built.has(n);
      if (button.getAttribute("aria-pressed") !== String(n===kit)) button.setAttribute("aria-pressed",String(n===kit));
    }
    plan.draw();
    const rect = grown();
    if (way) {
      root.style.clipPath = rect ? `inset(${rect.top}px ${innerWidth-rect.left-rect.width}px ${innerHeight-rect.top-rect.height}px ${rect.left}px)` : "";
      // The camera may leave while the plan is still flat, so the walk comes in over it.
      if (!way.rect) root.style.opacity = String(leaving ? 1 : Math.min(1,progress*6));
    }
    try { camera.draw(kit,rect ? 1 : progress,dt,rect); } catch (error) { stop(); throw error; }
    if (flying || keys.size || thrust || stride || walker.path.length || led) wake();
    else { last = 0; teach.resting(); }
  }

  above.onclick = leave;
  window.addEventListener("keydown", event => {
    if (event.key === "Escape") { if (!plan.close()) leave(); return; }
    const key = event.key.toLowerCase();
    if (event.altKey || event.ctrlKey || event.metaKey || !/^(w|a|s|d|arrow(up|down|left|right))$/.test(key) || plan.open) return;
    event.preventDefault();
    takeOver();
    keys.add(key);
    teach.keys(keys);
    wake();
  },options);
  window.addEventListener("keyup", event => { keys.delete(event.key.toLowerCase()); teach.keys(keys); },options);
  canvas.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    takeOver();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: event.clientX, moved: false };
    canvas.setPointerCapture(event.pointerId);
  },options);
  canvas.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    const dy = drag.y-event.clientY;
    if (!drag.moved && Math.hypot(event.clientX-drag.start,dy) < 6) return;
    drag.moved = true;
    walker.yaw += (event.clientX-drag.x) * Math.PI/Math.min(540,innerWidth*.85);
    drag.x = event.clientX;
    thrust = Math.sign(dy)*Math.min(1,Math.max(0,Math.abs(dy)-14)/68);
    teach.thumb(event.clientX-drag.start,-dy);
    wake();
  },options);
  canvas.addEventListener("pointerup", event => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.moved) {
      walker.yaw += Math.atan((event.clientX-innerWidth/2) / Math.max(innerHeight*.64,innerWidth*.49));
      stride = .58;
    }
    drag = undefined;
    thrust = 0;
    teach.thumb();
    wake();
  },options);
  canvas.addEventListener("pointercancel",reset,options);
  window.addEventListener("blur",reset,options);
  document.addEventListener("visibilitychange",reset,options);
  window.addEventListener("resize",wake,options);
  canvas.addEventListener("kitready",wake,options);
  model.inside = true;
  sheet.inert = take.inert = page.inert = true;
  document.documentElement.classList.add("walking");
  document.body.append(root);
  root.prepend(canvas);
  through.focus({preventScroll:true});
  teach.show();
  // The thumb that pushed the page's stick goes on walking.
  const thumb = way?.thumb?.();
  if (thumb) try {
    handled = true;
    canvas.setPointerCapture(thumb.id);
    drag = { id: thumb.id, x: thumb.at, y: thumb.y, start: thumb.x, moved: true };
    thrust = Math.sign(thumb.y-thumb.to)*Math.min(1,Math.max(0,Math.abs(thumb.y-thumb.to)-14)/68);
  } catch { /* It has been lifted. */ }
  // Repaint in the same task that changes the canvas size. Otherwise the plan
  // can lose its model for a frame while the browser waits for the next tick.
  tick(performance.now());
  return stop;
}
