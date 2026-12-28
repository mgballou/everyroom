// Checks where things land on the served page: every map, in every kit, at rest, in mid-change, leaning and dragged.
//   node site-hero/check.mjs --playwright <its index.mjs> [--url http://localhost:8788/] [--sizes phone,laptop,wide] [--mines 1,2,...]
// It reads the pixels of the 3D canvas for what the art covers, shadows too, and works the notes out from what was drawn.
import { parseArgs } from "node:util";

const { values: args } = parseArgs({ options: {
  playwright: { type: "string" }, url: { type: "string", default: "http://localhost:8788/" },
  sizes: { type: "string", default: "phone,laptop,wide" }, mines: { type: "string", default: "1,2,3,4,5,6,7,8,9,10,11,12" }, plan: { type: "boolean" },
} });
const SIZES = { phone: [390, 760], laptop: [1366, 850], wide: [1920, 1080], small: [360, 640], squat: [1280, 720], tablet: [1024, 768] };
const { chromium } = await import(args.playwright), browser = await chromium.launch();
let faults = 0;
const FIRST = 7.7, BEAT = 3.4, moments = [];
for (let n = 0; n < 7; n++) {
  const solid = [0, 2, 3, 4, 5].includes(n);
  moments.push([FIRST + n * BEAT + 3.2, 0]);
  for (const into of n === 0 ? [0.5, 0.9, 1.4] : n === 1 ? [1] : n === 3 ? [0.7] : []) moments.push([FIRST + n * BEAT + into, 0]);
  if (solid) for (const lean of n === 0 ? [-4.5, 4.5, -20, 20] : [-4.5, 4.5]) moments.push([FIRST + n * BEAT + 3.2, lean]);
}

for (const name of args.sizes.split(",")) for (const mine of args.mines.split(",")) {
  const [width, height] = SIZES[name], page = await browser.newPage({ viewport: { width, height } });
  page.on("pageerror", (error) => { faults++; console.log(name, mine, "page error", error.message); });
  // A page that never gets its 3D may have lost a file on the way, so say which.
  page.on("requestfailed", (request) => { const why = request.failure()?.errorText; if (why !== "net::ERR_ABORTED") console.log(name, mine, "could not load", request.url(), why); });
  // --plan leaves the 3D out, which is quick, and checks the notes alone.
  if (args.plan) await page.route("**/model.js", (route) => route.fulfill({ contentType: "text/javascript", body: "export const createModel = async () => ({ setMap() {}, warm() {}, draw() {} });" }));
  await page.goto(`${args.url}?at=0&mine=${mine}`);
  await page.waitForFunction(() => globalThis.hero?.state.ready, null, { timeout: 60000 });
  const found = await page.evaluate(async (moments) => {
    const out = { block: 1e9, blockAt: "", over: [], notes: [], bad: [], loops: [], laidIn: hero.state.laidIn }, sheet = document.getElementById("sheet"), model = document.getElementById("model");
    const [sw, sh] = [sheet.clientWidth, sheet.clientHeight], phone = innerWidth < 860;
    const rect = (e) => { const { left, top, right, bottom } = e.getBoundingClientRect(); return { left, top, right, bottom }; };
    const block = rect(document.getElementById("block")), words = [...document.querySelectorAll(".words .pen, .say p, .acts, .rule-title, .stops, #inside")].map((e) => {
      if (e.id === "inside") return ["the door", rect(e)];
      if (e.tagName !== "P" || e.className) return [e.className?.baseVal ?? e.className, rect(e)];
      // The paragraph's lines end short of its box. What counts is its words, with a little air.
      const r = document.createRange(); r.selectNodeContents(e);
      const { left, top, right, bottom } = r.getBoundingClientRect();
      return ["the paragraph", { left, top, right: right + 8, bottom }];
    });
    const small = Object.assign(document.createElement("canvas"), { width: Math.ceil(sw / 2), height: Math.ceil(sh / 2) }), pen = small.getContext("2d", { willReadFrequently: true });
    const box = rect(model), stops = document.querySelector('.stops').getBoundingClientRect(), last = document.querySelector('.group:last-of-type button:last-child').getBoundingClientRect();
    const l1 = document.querySelector(".l1").getBoundingClientRect(), l2 = document.querySelector(".l2").getBoundingClientRect(), under = document.querySelector(".scrawl").getBoundingClientRect();
    if (under.top < l1.top + l1.height * 0.7) out.bad.push("the underline strikes through the headline");
    const names = [...document.querySelectorAll("[data-look]")].map((e) => { const r = document.createRange(); r.selectNodeContents(e); return { words: r.getBoundingClientRect(), box: e.getBoundingClientRect() }; });
    names.slice(1).forEach(({ words: b }, i) => { const gap = b.left - names[i].words.right; if (gap < (phone ? 20 : 10)) out.bad.push(`two kit names are ${gap.toFixed(0)}px apart`); });
    if (phone && names.some(({ box: b }, i) => b.height < 44 || (i && b.width < 44))) out.bad.push("a kit's button is too small to tap");
    const say = document.querySelector(".say p"), door = document.getElementById("inside").getBoundingClientRect(), under3 = say.getBoundingClientRect().top - Math.max(l2.bottom, door.bottom), tall = say.offsetHeight / parseFloat(getComputedStyle(say).lineHeight);
    if (innerWidth >= 1240 && (under3 > 40 || tall > 4.2)) out.bad.push(`the paragraph has ${tall.toFixed(1)} lines, ${under3.toFixed(0)}px under the door`);
    if (last.right > stops.right + 1) out.bad.push(`the kit names run ${(last.right - stops.right).toFixed(0)}px past the ruler`);
    for (const [t, lean] of moments) {
      hero.at(t, undefined, lean);
      pen.clearRect(0, 0, small.width, small.height);
      pen.drawImage(model, box.left / 2, box.top / 2, (box.right - box.left) / 2, (box.bottom - box.top) / 2);
      const { data } = pen.getImageData(0, 0, small.width, small.height), tiles = [0, 1].includes(hero.state.shown) && (t - 7.7) % 3.4 > 3, what = `${t.toFixed(1)}s${lean ? ` turned ${lean}` : ""}`, hit = {};
      let near = 1e9;
      for (let y = 0; y < small.height; y++) for (let x = 0; x < small.width; x++) if (data[(y * small.width + x) * 4 + 3] > 24) {
        const [px, py] = [x * 2 + 1, y * 2 + 1], dx = Math.max(block.left - px, px - block.right, 0), dy = Math.max(block.top - py, py - block.bottom, 0);
        near = Math.min(near, Math.hypot(dx, dy));
        for (const [n, b] of words) if (px > b.left && px < b.right && py > b.top && py < b.bottom) hit[n] = (hit[n] ?? 0) + 1;
        // A shadow may run off the sheet. A wall may not.
        if (data[(y * small.width + x) * 4 + 3] > 250 && (px < 4 || py < 4 || px > sw - 4 || (!phone && py > sh - 4))) hit.edge = (hit.edge ?? 0) + 1;
        if (phone && tiles && data[(y * small.width + x) * 4 + 3] > 250 && (px < 13 || px > sw - 13)) hit["12px side"] = (hit["12px side"] ?? 0) + 1;
      }
      if (!phone && near < out.block) [out.block, out.blockAt] = [near, what];
      for (const [n, count] of Object.entries(hit)) out.over.push(`${n} ${count}px at ${what}`);
      if (lean === 0) out.loops.push(hero.drawn.notes.filter((n) => n.loop && n.held > 0.05).length);
    }
    // The notes, on the finished plan. On a phone they take turns.
    for (const t of phone ? [7, 7.7 + 23.4 - 0.1] : [7]) {
      hero.at(t);
      const { facts, plan, view, notes, told } = hero.drawn, rooms = facts.map.rooms, up = notes.filter((n) => n.ink > 0.5);
      const labels = plan.tags.filter(({ at }) => at.over < 0.6).map((tag) => ({ room: tag.room, x: tag.at.x, y: tag.at.y - tag.at.high / 2, width: tag.at.wide, height: tag.at.high }));
      const isIn = ([x, y], b, pad = 0) => x > b.x - pad && x < b.x + b.width + pad && y > b.y - pad && y < b.y + b.height + pad;
      const mark = [], lines = up.map((n) => {
        const own = told[n.n - 1], line = [];
        if (n.to && n.drawn > 0) for (let i = 0; i <= 60; i++) {
          const k = i / 60, [dx, dy] = [n.to[0] - n.from[0], n.to[1] - n.from[1]], off = n.bend * 4 * k * (1 - k);
          line.push([n.from[0] + dx * k - dy * off, n.from[1] + dy * k + dx * off]);
        }
        const ring = !n.loop ? [] : Array.from({ length: 160 }, (_, i) => { const grow = i % 2 ? 0.88 : 1.15, a = (i * Math.PI) / 80; return [n.loop.cx + Math.cos(a) * n.loop.rx * grow, n.loop.cy + Math.sin(a) * n.loop.ry * grow]; });
        const named = own.said.room ?? (own.hint && n.to ? rooms.find((r) => isIn(view.under(...n.to), r)) : undefined);
        return { line, ring, named, text: own.element.textContent, words: rect(own.element) };
      });
      for (const [i, { line, ring, named, text, words: w }] of lines.entries()) {
        const all = [...line.map((p) => view.under(...p)), ...ring];
        for (const l of labels) if (all.some((p) => isIn(p, l))) mark.push(`"${text}" crosses the tag of room ${l.room.id}`);
        for (const r of rooms) if (r !== named && all.some((p) => isIn(p, r))) mark.push(`"${text}" runs over room ${r.id}`);
        for (let x = w.left; x <= w.right; x += 6) for (let y = w.top + 4; y <= w.bottom - 4; y += 6) { const [a, b] = view.under(x, y); if (facts.map.isFloor(Math.floor(a), Math.floor(b))) { mark.push(`"${text}" stands on the floor`); x = 1e9; break; } }
        for (const [j, other] of lines.entries()) if (i !== j) {
          const meets = (p) => p[0] > other.words.left && p[0] < other.words.right && p[1] > other.words.top && p[1] < other.words.bottom;
          if ([...line, ...ring.map((p) => view.at(...p))].some(meets)) mark.push(`"${text}" line or loop crosses "${other.text}"`);
        }
        for (const [n, b] of [...phone ? [] : words, ["block", block]]) if (w.left < b.right && w.right > b.left && w.top < b.bottom && w.bottom > b.top) mark.push(`"${text}" stands on ${n}`);
        const past = told.find((n) => n.element.textContent === text).said.past;
        if (w.left < 20 || w.right + past > sw - 20) mark.push(`"${text}" is ${Math.min(w.left, sw - w.right - past).toFixed(0)}px from the page's edge`);
        if (ring.some((p) => { const [x] = view.at(...p); return x < 4 || x > sw - 4; })) mark.push(`the loop of "${text}" leaves the page`);
        const run = line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0);
        if (run > 120) mark.push(`"${text}" has a line of ${run.toFixed(0)}px`);
        if (plan.solid.some(([a, b, h]) => { if (h) return false; const [x, y] = view.at(a, b); return x > w.left - 4 && x < w.right + 4 && y > w.top - 2 && y < w.bottom + 2; })) mark.push(`"${text}" touches a wall`);
      }
      out.bad.push(...mark);
      out.notes.push(up.map((n) => told[n.n - 1].said.lines.map((l) => (Array.isArray(l) ? l[1] : l)).join(" ")).join(" | "));
      out.loops.push(up.filter((n) => n.loop).length);
      const flat = [...plan.solid, ...plan.rim].map(([x, y]) => view.at(x, y));
      if (!phone) for (const [x, y] of flat) { const d = Math.hypot(Math.max(block.left - x, x - block.right, 0), Math.max(block.top - y, y - block.bottom, 0)); if (d < out.block) [out.block, out.blockAt] = [d, "the plan"]; }
      out.tags = `${labels.length} of ${plan.tags.length} tags`;
      out.square = view.place.s.toFixed(1);
    }
    return out;
  }, args.plan ? [] : moments);
  const wrong = [...found.bad, ...found.over, ...(found.block < 32 ? [`${found.block.toFixed(0)}px from the block at ${found.blockAt}`] : []), ...(name === "phone" && Math.max(...found.loops) > 1 ? ["two loops at once"] : [])];
  faults += wrong.length;
  console.log(name, "map", mine, `| ${found.square}px a square, ${found.tags}, laid in ${found.laidIn} ms`, found.block < 1e9 ? `| ${found.block.toFixed(0)}px clear of the block (${found.blockAt})` : "", `| loops ${Math.min(...found.loops)}-${Math.max(...found.loops)}`, `| ${found.notes.join(" || then: ")}`, wrong.length ? `\n   FAULTS: ${wrong.join("; ")}` : "| ok");
  await page.close();
}
console.log(faults, "faults");
await browser.close();
process.exitCode = faults ? 1 : 0;
