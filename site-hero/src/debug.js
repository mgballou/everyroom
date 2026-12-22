// ?debug=1: what the page did in the last 30 seconds, small enough to screenshot. It watches, and changes nothing.
const KEEP = 30, COLORS = { plan: "#9fc2ef", change: "#ffc24d", rest: "#4f78ad", asked: "#ffffff" };

/**
 * `state` gives `phase` in words, `kind` as one of COLORS, { clock, ratio, pen, built, kits, lost, flat }, and what tells
 * why a drawing stands still: { running, inSight, playing, calm, wrong }.
 */
export function watch(state) {
  const panel = document.body.appendChild(document.createElement("div"));
  panel.style.cssText = "position:fixed;left:0;right:0;top:0;z-index:99;padding:max(4px,env(safe-area-inset-top)) 8px 5px;font:11px/1.35 ui-monospace,Menlo,monospace;color:#fff;background:rgba(4,12,28,.84);pointer-events:none;white-space:pre-wrap";
  const chart = panel.appendChild(document.createElement("canvas")), text = panel.appendChild(document.createElement("div")), pen = chart.getContext("2d");
  chart.style.cssText = "position:static;display:block;width:100%;height:34px";
  let frames = [], events = [], drawing = 0, last, told = 0, losses = 0, block = [0, 0], beat = performance.now();
  const now = () => performance.now() / 1000;
  const say = (what) => { events = [...events, { at: now(), what }].slice(-7); };
  const seconds = (at) => at.toFixed(1).padStart(5);
  addEventListener("resize", () => say(`size ${innerWidth}x${innerHeight}`));
  addEventListener("error", (event) => say(`error: ${event.message}`));
  addEventListener("unhandledrejection", (event) => say(`error: ${event.reason?.message ?? event.reason}`));
  document.addEventListener("visibilitychange", () => { say(document.visibilityState === "visible" ? "came back" : "left the tab"); last = undefined; });
  // How long the page's own thread was busy at a stretch. The panel has frames of its own, so it runs on when the page's stop.
  setInterval(() => { const n = performance.now(); if (document.visibilityState === "visible" && n - beat - 50 > block[0]) block = [n - beat - 50, n / 1000]; beat = n; }, 50);
  const yes = (v) => (v ? "yes" : "NO");
  function frame(time) {
    requestAnimationFrame(frame);
    const at = now(), gap = last === undefined ? 0 : time - last, page = state(), { phase, kind, clock, ratio } = page;
    last = time;
    if (gap) frames.push({ at, gap, kind, drawing });
    if (gap > 120) say(`${Math.round(gap)} ms frame, ${phase}`);
    drawing = 0;
    if (at - told < 0.25) return;
    told = at;
    frames = frames.filter((each) => at - each.at < KEEP);
    const sorted = frames.map((each) => each.gap).sort((a, b) => a - b), slow = Math.max(0, ...frames.map((each) => each.drawing));
    const w = chart.width = Math.round(chart.clientWidth * 2), h = chart.height = 68;
    pen.fillStyle = "rgba(255,255,255,.25)";
    for (const line of [16.7, 33.3]) pen.fillRect(0, h - line, w, 1);
    for (const each of frames) {
      const tall = Math.min(h, each.gap);
      pen.fillStyle = tall >= h ? "#ff5a4d" : COLORS[each.kind];
      pen.fillRect(w * (1 - (at - each.at) / KEEP), h - tall, 2, tall);
    }
    text.textContent = [
      `${seconds(at)}s  ${phase}  clock ${clock.toFixed(1)}`,
      `frame ${(sorted[sorted.length >> 1] ?? 0).toFixed(0)} ms, worst ${(sorted.at(-1) ?? 0).toFixed(0)}, our part at most ${slow.toFixed(0)}`,
      `loop running ${yes(page.running)}, in sight ${yes(page.inSight)}, playing ${yes(page.playing)}, Reduce Motion ${page.calm ? "ON" : "off"}`,
      `last error: ${page.wrong ?? "none"}`,
      `longest block ${block[0].toFixed(0)} ms, at ${block[1].toFixed(1)} s`,
      `3D ${page.flat ? "OFF" : page.lost ? "LOST" : `${page.built} of ${page.kits} kits`}, lost ${losses}x, sharpness ${ratio.toFixed(2)}, pen ${page.pen.toFixed(2)}, page ${innerWidth}x${innerHeight} at ${devicePixelRatio}`,
      ...events.map((each) => `${seconds(each.at)}  ${each.what}`),
    ].join("\n");
  }
  say("opened");
  requestAnimationFrame(frame);
  return { say, spent(ms) { drawing += ms; }, lost() { losses += 1; } };
}
