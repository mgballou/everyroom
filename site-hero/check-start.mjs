// Checks that the opening drawing keeps going, from a cold load on a real clock, whatever befalls it: a slow phone, late
// frames, a frame that fails, observer entries out of order, a pause, 3D that is late, broken or taken away, and reduced motion.
//   node site-hero/check-start.mjs --playwright <playwright-core/index.mjs> --url <page> [--size 393x852] [--only slow,late,...]
//     [--engine webkit --browser <its launcher>]
import { parseArgs } from "node:util";
const { values: args } = parseArgs({ options: { playwright: { type: "string" }, url: { type: "string" }, size: { type: "string", default: "393x852" }, only: { type: "string" }, engine: { type: "string", default: "chromium" }, browser: { type: "string" } } });
const [width, height] = args.size.split("x").map(Number), phone = width < 860, IDEAL = 5.1;
const browser = await (await import(args.playwright))[args.engine].launch(args.browser ? { executablePath: args.browser } : {});
let faults = 0;
const check = (good, what) => { if (!good) faults++; console.log(`${good ? "ok  " : "BAD "} ${what}`); };

/** Opens the page and notes when the pen first shows, each frame of the ink, and when every room has been reached. */
async function open({ calm, cpu, before, hold, broken, light = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 3 : 1, hasTouch: phone, isMobile: phone, reducedMotion: calm ? "reduce" : "no-preference" }), page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  await page.addInitScript(() => {
    const L = globalThis.seen = { frames: [], first: undefined, full: undefined, gl: undefined }, P = CanvasRenderingContext2D.prototype, { clearRect, stroke } = P, now = () => performance.now() / 1000;
    let lines = 0;
    P.clearRect = function (...a) { if (this.canvas.id === "ink") { L.frames.push(now()); globalThis.onInk?.(L.frames.length); } if (this.canvas.id === "paper") lines = 0; return clearRect.apply(this, a); };
    // Before the grid had a canvas of its own, it was the first two lines on the paper.
    P.stroke = function (...a) { if (this.canvas.id === "paper" && ++lines > (document.getElementById("grid") ? 0 : 2)) L.first ??= now(); return stroke.apply(this, a); };
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (kind, ...a) { if (/webgl/.test(kind)) { L.gl ??= now(); globalThis.gl = getContext.call(this, kind, ...a); return globalThis.gl; } return getContext.call(this, kind, ...a); };
    setInterval(() => { const [n, all] = ["tally", "tallied"].map((id) => document.getElementById(id)?.textContent); if (n && n !== "0" && n === all) L.full ??= now(); }, 20);
  });
  if (before) await page.addInitScript(before);
  await page.route("**/*.mp4", (route) => route.abort());
  if (light) await page.route("**/model.js", (route) => route.fulfill({ contentType: "text/javascript", body: "export const createModel = () => new Promise(() => {});" }));
  if (hold) await page.route("**/kit/pieces.bin", () => {});
  if (broken) await page.route("**/kit/pieces.bin", (route) => route.fulfill({ status: 404 }));
  if (cpu && args.engine === "chromium") await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: cpu });
  await page.goto(args.url, { waitUntil: "commit" });
  page.done = async (most) => { await page.waitForFunction(() => globalThis.seen?.full, null, { timeout: most * 1000, polling: 200 }).catch(() => {}); const { first, full, frames, gl } = await page.evaluate(() => seen); return { first, full, gl, took: full ? full - first : Infinity, frames: frames.filter((at) => at >= first && at <= (full ?? Infinity)) }; };
  page.shut = () => context.close();
  return page;
}
const time = (v) => (v === undefined || v === Infinity ? "never" : `${v.toFixed(1)} s`);

const CASES = {
  async slow() {
    const page = await open({ cpu: 4, light: false }), { first, took, frames, gl, full } = await page.done(20), gaps = frames.slice(1).map((at, i) => at - frames[i]);
    check(took < IDEAL * 1.25, `${args.engine === "chromium" ? "4 times slower" : "at this PC's own speed"}, the drawing takes ${time(took)} of ${IDEAL} (first ink at ${time(first)}, ${frames.length} frames, longest wait ${Math.round(Math.max(...gaps) * 1000)} ms)`);
    check(gl === undefined || gl > full, `no 3D starts while the pen moves (${gl === undefined ? "none yet" : `at ${time(gl)}`}, drawn at ${time(full)})`);
    await page.waitForFunction(() => document.querySelector('[data-look="2"]').getAttribute("aria-pressed") === "true", null, { timeout: 25000, polling: 200 }).catch(() => {});
    check(await page.locator('[data-look="2"][aria-pressed="true"]').count() === 1, `and the map then stands up in 3D (${time(await page.evaluate(() => performance.now() / 1000))})`);
    await page.shut();
  },
  async late() {
    const page = await open({ before: () => { const real = requestAnimationFrame.bind(window); globalThis.requestAnimationFrame = (then) => setTimeout(() => real(then), 230); } }), { took, frames } = await page.done(14);
    check(took < IDEAL * 1.35, `with 4 frames a second, the drawing takes ${time(took)} of ${IDEAL} (${frames.length} frames)`);
    await page.shut();
  },
  async bad() {
    const page = await open({ before: () => { globalThis.onInk = (n) => { if (n === 20 || n === 60) throw new Error("a frame that fails"); }; } }), { took } = await page.done(10);
    check(took < IDEAL * 1.35, `after two frames that fail, the drawing still ends (${time(took)})`);
    await page.shut();
  },
  async observer() {
    const spy = () => { const Real = IntersectionObserver; globalThis.IntersectionObserver = class extends Real { constructor(then, ...rest) { super(then, ...rest); this.then = then; } observe(e) { if (e.id === "sheet") globalThis.tell = (list) => this.then(list.map(([isIntersecting, time]) => ({ isIntersecting, time, target: e, intersectionRatio: +isIntersecting })), this); super.observe(e); } }; };
    for (const [list, what] of [[[[false, 900], [true, 950]], "two entries at once, the old one first"], [[[false, 1]], "a stale entry by itself"]]) {
      const page = await open({ before: spy });
      await page.waitForFunction(() => seen.frames.length > 30, null, { timeout: 8000, polling: 50 }).catch(() => {});
      await page.evaluate((list) => tell(list), list);
      const { took } = await page.done(9);
      check(took < IDEAL * 1.35, `after ${what}, the drawing still ends (${time(took)})`);
      await page.shut();
    }
  },
  async hold() {
    // Held twice: while the walls are drawn, and again while the way is walked.
    const page = await open(), button = page.locator("#hold"), press = () => (phone ? button.tap() : button.click());
    const look = () => page.evaluate(() => ({ picture: ["paper", "ink"].map((id) => document.getElementById(id).toDataURL()).join(), rooms: document.getElementById("tally").textContent, frames: seen.frames.length, at: performance.now() / 1000 }));
    let held = 0;
    for (const [until, what] of [[1.5, "while the walls are drawn"], [4, "while the way is walked"]]) {
      await page.waitForFunction((until) => seen.first && performance.now() / 1000 - seen.first > until, until + held, { timeout: 9000, polling: 20 });
      await press();
      const from = await page.evaluate(() => performance.now() / 1000);
      await page.waitForTimeout(250);
      const one = await look(), label = await button.getAttribute("aria-label");
      await page.waitForTimeout(2200);
      const two = await look();
      check(one.picture === two.picture && one.rooms === two.rooms && two.frames - one.frames < 2 && label === "Play", `Pause ${what} holds the drawing (${one.rooms} rooms, then ${two.rooms}, ${one.picture === two.picture ? "same picture" : "the picture changed"}, ${two.frames - one.frames} frames in 2 s, button says ${label})`);
      await press();
      held += (await page.evaluate(() => performance.now() / 1000)) - from;
      await page.waitForTimeout(250);
      const three = await look();
      check(three.picture !== two.picture && +three.rooms - +two.rooms < 3 && await button.getAttribute("aria-label") === "Pause", `Play goes on from there (${three.rooms} rooms, ${three.frames - two.frames} frames)`);
    }
    const { took } = await page.done(9);
    check(Math.abs(took - held - IDEAL) < 0.6, `less the ${time(held)} that it was held, the drawing takes ${time(took - held)} of ${IDEAL}`);
    await page.shut();
  },
  async waiting() {
    const page = await open({ light: false, hold: true }), { took } = await page.done(10);
    check(took < IDEAL * 1.35, `with 3D that never comes, the drawing ends (${time(took)})`);
    await page.waitForTimeout(3500);
    const words = await page.evaluate(() => [...document.querySelectorAll("#wait")].filter((each) => each.offsetHeight && getComputedStyle(each).visibility !== "hidden").map((each) => each.textContent.trim()).join());
    check(words.length > 0, `and the page says what it waits for ("${words}")`);
    await page.shut();
  },
  async broken() {
    const page = await open({ light: false, broken: true }), { took } = await page.done(10);
    await page.waitForFunction(() => document.querySelector(".sheet.flat"), null, { timeout: 8000, polling: 200 }).catch(() => {});
    check(took < IDEAL * 1.35 && await page.locator("#rule").isHidden(), `with 3D that fails to load, the drawing ends (${time(took)}) and offers no kits`);
    await page.shut();
  },
  async lost() {
    const page = await open({ light: false }), up = (look, most) => page.waitForFunction((look) => document.querySelector(`[data-look="${look}"]`).getAttribute("aria-pressed") === "true", look, { timeout: most, polling: 100 }).then(() => true, () => false);
    const stood = await up(2, 30000);
    const could = await page.evaluate(() => { globalThis.taker = gl.getExtension("WEBGL_lose_context"); taker?.loseContext(); return Boolean(taker); });
    const plan = await up(-1, 3000), { frames } = await page.evaluate(() => seen);
    await page.evaluate(() => taker.restoreContext());
    await page.waitForTimeout(500);
    const went = await page.waitForFunction(() => document.querySelector('[data-look]:not([data-look="-1"])[aria-pressed="true"]'), null, { timeout: 9000, polling: 100 }).then(() => true, () => false), more = await page.evaluate(() => seen.frames.length);
    check(stood && could && plan && went && more > frames.length, `3D is taken away and the plan shows (${plan}), then it is given back and the kits go on (${went})`);
    await page.evaluate(() => taker.loseContext());
    await page.waitForTimeout(6800);
    const held = await page.evaluate(() => { const n = seen.frames.length; return new Promise((done) => { const box = document.getElementById("stage").getBoundingClientRect(); document.getElementById("stage").dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 })); setTimeout(() => done(seen.frames.length - n), 500); }); });
    check(held > 0 && await page.locator("#rule").isHidden(), `3D taken away for good leaves the plan, which still answers (${held} frames)`);
    check(page.errors.length === 0, `no errors on the page ${JSON.stringify(page.errors)}`);
    await page.shut();
  },
  async calm() {
    const page = await open({ light: false, calm: true }), pressed = () => page.evaluate(() => document.querySelector('[data-look][aria-pressed="true"]')?.dataset.look), label = () => page.locator("#hold").getAttribute("aria-label");
    await page.waitForFunction(() => document.querySelector('[data-look="2"]').getAttribute("aria-pressed") === "true", null, { timeout: 25000, polling: 200 }).catch(() => {});
    const { frames } = await page.done(1), still = [await pressed(), await label()].join();
    // Each kit that gets ready draws the map once more, so wait for the last of them.
    const ready = await page.waitForFunction(() => globalThis.hero?.state?.ready === true, null, { timeout: 40000, polling: 200 }).then(() => true, () => false), count = () => page.evaluate(() => seen.frames.length);
    await page.waitForTimeout(500);
    const before = await count();
    await page.waitForTimeout(1500);
    const drawn = await count() - before;
    check(still === "2,Play" && ready && drawn === 0, `with reduced motion the finished map shows and its button says Play (${still}, ${frames.length} frames, then ${drawn} once every kit is ready)`);
    await page.locator("#hold").click();
    await page.waitForTimeout(6000);
    const moved = await pressed(), says = await label();
    await page.locator("#hold").click();
    await page.waitForTimeout(2500);
    const rest = await pressed();
    await page.waitForTimeout(3600);
    check(moved !== "2" && says === "Pause" && await pressed() === rest && await label() === "Play", `one tap starts it (kit ${moved}, ${says}), and the next stops it (kit ${rest})`);
    await page.shut();
  },
};
for (const [name, run] of Object.entries(CASES)) if (!args.only || args.only.split(",").includes(name)) await run().catch((error) => check(false, `${name}: ${error.message.split("\n")[0]}`));
console.log(`${args.size} ${args.engine}: ${faults} faults`);
await browser.close();
process.exit(faults ? 1 : 0);
