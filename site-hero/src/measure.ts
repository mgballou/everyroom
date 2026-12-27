// ?measure: how the 3D runs on this device, sent to serve.mjs. Only a build made with --measure holds it. It sends times,
// counts, the size of the screen and the graphics chip's name, and nothing that says who or where.
type Seen = { up: boolean; walking: boolean; kit: number; part: string };
type Part = { gaps: number[]; draws: number; shadows: number; triangles: number };

export function measure(look: () => Seen) {
  const run = Math.random().toString(36).slice(2,8).padEnd(6,"0"), began = performance.now();
  const parts = new Map<string, Part>(), stalls: object[] = [], pace: number[] = [];
  const now = { draws: 0, shadows: 0, triangles: 0, shaders: 0, pictures: 0, resizes: 0 };
  let target: unknown = null, textures = 0, resizes = 0, last = 0, since = 0, before: Seen | undefined, sent = 0, chip = "", stretch = "";

  const gl = WebGL2RenderingContext.prototype as unknown as Record<string, (...all: any[]) => unknown>;
  const listen = (name: string, hear: (all: any[]) => void) => {
    const own = gl[name];
    gl[name] = function (this: unknown, ...all) { hear(all); return own.apply(this,all); };
  };
  const drew = (corners: number, times: number) => { now.draws++; now.triangles += corners/3*times; if (target) now.shadows++; };
  listen("bindFramebuffer", ([,to]) => { target = to; });
  listen("drawElements", ([,n]) => drew(n,1));
  listen("drawArrays", ([,,n]) => drew(n,1));
  listen("drawElementsInstanced", ([,n,,,times]) => drew(n,times));
  listen("linkProgram", () => { now.shaders++; });
  listen("texStorage2D", ([,levels,,w,h]) => { now.pictures++; textures += w*h*4*(levels > 1 ? 4/3 : 1); });
  listen("texSubImage2D", () => { now.pictures++; });

  const chipOf = () => {
    const context = document.querySelector<HTMLCanvasElement>("#model")!.getContext("webgl2"), names = context?.getExtension("WEBGL_debug_renderer_info");
    return String((context && names && context.getParameter(names.UNMASKED_RENDERER_WEBGL)) || "not given");
  };
  const canvas = document.querySelector<HTMLCanvasElement>("#model")!;
  new MutationObserver(() => { now.resizes++; resizes++; }).observe(canvas, { attributes: true, attributeFilter: ["width"] });
  const sign = document.body.appendChild(document.createElement("div"));
  sign.style.cssText = "position:fixed;left:50%;top:max(4px,env(safe-area-inset-top));transform:translateX(-50%);z-index:99;padding:2px 8px;font:11px/1.4 ui-monospace,Menlo,monospace;color:#fff;background:rgba(4,12,28,.84);pointer-events:none";
  sign.textContent = "measuring";

  function frame(time: number) {
    requestAnimationFrame(frame);
    const gap = last ? time-last : 0, seen = look();
    last = time;
    // The flight into the walk and a change of kit in it each take about a second and a half.
    if (seen.walking && !before?.walking) [since, stretch] = [time, "into the walk"];
    else if (seen.walking && before?.kit !== seen.kit) [since, stretch] = [time, "kit change in the walk"];
    const name = !seen.walking ? seen.part : time-since < 1600 ? stretch : "walk";
    before = seen;
    if (gap > 0) {
      const part = parts.get(name) ?? parts.set(name,{ gaps: [], draws: 0, shadows: 0, triangles: 0 }).get(name)!;
      if (part.gaps.length < 20000) part.gaps.push(gap);
      part.draws += now.draws;
      part.shadows += now.shadows;
      part.triangles += now.triangles;
      const second = Math.floor((time-began)/1000);
      if (second >= 0 && second < 600) pace[second] = (pace[second] ?? 0)+1;
      if (gap > 45 && stalls.length < 80) stalls.push({ at: Math.round(time-began), ms: Math.round(gap), part: name, shaders: now.shaders, pictures: now.pictures, resizes: now.resizes });
    }
    Object.assign(now,{ draws: 0, shadows: 0, triangles: 0, shaders: 0, pictures: 0, resizes: 0 });
  }

  function report() {
    if (!chip && look().up) chip = chipOf();
    return {
      run, seconds: Math.round((performance.now()-began)/1000), screen: [innerWidth,innerHeight,devicePixelRatio], canvas: [canvas.width,canvas.height],
      chip, textures: Math.round(textures/1048576*10)/10, resizes,
      parts: [...parts].map(([name,{ gaps, draws, shadows, triangles }]) => {
        const sorted = [...gaps].sort((a,b) => a-b), at = (k: number) => Math.round(sorted[Math.min(sorted.length-1,Math.floor(sorted.length*k))]*10)/10, each = (n: number) => Math.round(n/gaps.length);
        return { name, frames: gaps.length, p50: at(.5), p95: at(.95), p99: at(.99), worst: at(1), late: gaps.filter(gap => gap > 25).length, draws: each(draws), shadows: each(shadows), triangles: each(triangles) };
      }),
      stalls, pace: Array.from(pace, n => n ?? 0),
    };
  }
  async function send() {
    if (!parts.size) return;
    try {
      const answer = await fetch("measure", { method: "POST", body: JSON.stringify(report()), keepalive: true });
      sign.textContent = answer.ok ? `measuring, sent ${++sent}x` : `not saved: ${answer.status}`;
    } catch { sign.textContent = "not sent"; }
  }
  document.addEventListener("visibilitychange", () => { last = 0; if (document.visibilityState === "hidden") void send(); });
  setInterval(() => { if (document.visibilityState === "visible") void send(); }, 5000);
  requestAnimationFrame(frame);
}
