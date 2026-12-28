// Tries the unproved door into the walk as a visitor does: by thumb or mouse, and by keyboard.
//   node site-hero/check-door.ts <page> [1366x850 or 390x760] [glance,early,enter,keyboard,calm,broken]
import { chromium, type Page } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:8788/";
const [width, height] = (process.argv[3] ?? "390x760").split("x").map(Number);
const only = process.argv[4]?.split(","), phone = width < 860;
let faults = 0;
const check = (good: boolean, what: string) => { if (!good) faults++; console.log(`${good ? "ok  " : "BAD "} ${what}`); };

const browser = await chromium.launch();
async function open({ calm = false, broken = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: phone, isMobile: phone, reducedMotion: calm ? "reduce" : "no-preference" });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", error => check(false, `page error: ${error.message}`));
  page.on("console", said => { if (!broken && /^The page (shows|goes on)/.test(said.text())) console.log(`     ${said.text()}`); });
  await page.route("**/*.mp4", route => route.abort());
  if (broken) await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, name: string, ...rest: unknown[]) {
      return /webgl/.test(name) ? null : (get as Function).call(this, name, ...rest);
    } as typeof get;
  });
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector("#inside .label") && !document.querySelector<HTMLButtonElement>("#inside")!.disabled && (globalThis as any).hero?.drawn.facts);
  return page;
}
const press = (page: Page) => phone ? page.locator("#inside .label").tap() : page.locator("#inside .label").click();
const label = (page: Page) => page.locator("#inside .label").innerText();
const walking = (page: Page, timeout = 40000) => page.waitForSelector(".walk", { timeout }).then(() => true, () => false);
const solid = (page: Page) => page.waitForFunction(() => (globalThis as any).hero.state.shown >= 2, null, { timeout: 40000 });
/** Where the walker stands, by the arrow on the corner plan. */
const spot = (page: Page) => page.evaluate(() => document.querySelector(".chart .here")!.getAttribute("transform")!.match(/-?[\d.]+(e-\d+)?/g)!.map(Number));
const settled = async (page: Page) => { for (let was = ""; ;) { const now = await page.evaluate(() => getComputedStyle(document.querySelector(".walk")!).getPropertyValue("--in") + document.querySelector<HTMLElement>(".walk")!.style.clipPath); if (now === was && now === "1") return; was = now; await page.waitForTimeout(250); } };

/** Goes back up, and looks whether the page is as it was. */
async function back(page: Page, how: string) {
  if (how === "Escape") await page.keyboard.press("Escape"); else await (phone ? page.locator(".above").tap() : page.locator(".above").click());
  await page.waitForSelector(".walk", { state: "detached" });
  const after = await page.evaluate(() => ({ focus: document.activeElement?.id, inert: document.getElementById("sheet")!.inert, at: document.getElementById("model")!.parentElement!.id, words: document.querySelector("#inside .label")!.textContent }));
  check(after.focus === "inside" && !after.inert && after.at === "sheet" && after.words === "Step inside", `${how} leads back to the map and the way in (${JSON.stringify(after)})`);
}
async function walks(page: Page) {
  await settled(page);
  // Software drawing may take a second for one picture, so the key stays down until the walker has moved.
  // The first touch of it also ends the drift to the next room.
  await page.keyboard.down("w");
  const from = await spot(page);
  let to = from;
  for (const until = Date.now()+12000; Date.now() < until && Math.hypot(to[0]-from[0], to[1]-from[1]) <= .3; to = await spot(page)) await page.waitForTimeout(150);
  await page.keyboard.up("w");
  check(Math.hypot(to[0]-from[0], to[1]-from[1]) > .3, `one can walk there (${from.slice(0,2).map(n => n.toFixed(1))} to ${to.slice(0,2).map(n => n.toFixed(1))})`);
}

// The way in shows without scrolling, nothing lies over it, and the two other buttons are small and clear of it.
async function glance() {
  const page = await open();
  const looks = await page.evaluate(() => {
    const at = (selector: string) => document.querySelector(selector)!.getBoundingClientRect(), a = at("#inside"), words = at("#inside .label");
    const hit = document.elementFromPoint((words.left+words.right)/2, (words.top+words.bottom)/2)?.closest("button")?.id;
    const others = [...document.querySelectorAll<HTMLElement>(".acts .act:not(#inside), .stops button, .leads a, #order button, #block button")].filter(e => e.offsetWidth && e.closest("#sheet"));
    const over = others.filter(e => { const b = e.getBoundingClientRect(); return b.left < a.right-1 && b.right > a.left+1 && b.top < a.bottom-1 && b.bottom > a.top+1; }).map(e => e.textContent!.trim());
    return { inView: a.top >= 0 && a.bottom <= innerHeight && a.left >= 0 && a.right <= innerWidth, tall: Math.round(a.height), hit, over, wide: document.documentElement.scrollWidth-innerWidth };
  });
  check(looks.inView, `the way in shows without scrolling, ${looks.tall} px tall`);
  check(looks.tall >= 44 && looks.hit === "inside", `a press on its words reaches it (${looks.hit})`);
  check(looks.over.length === 0, `it covers no other button (${looks.over.join(", ") || "none"})`);
  check(looks.wide <= 0, "nothing hangs over the side");
  await page.waitForSelector(".live.on", { timeout: 40000 });
  await page.waitForTimeout(400);
  const colors = await page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>(".live")!, p = c.getContext("2d")!.getImageData(0,0,c.width,c.height).data, kinds = new Set<number>(); for (let i = 0; i < p.length; i += 404) kinds.add(p[i]>>4<<8 | p[i+1]>>4<<4 | p[i+2]>>4); return kinds.size; });
  check(colors > 20, `the view through the door is the walk's own picture (${colors} colors)`);
  await page.context().close();
}
// A press before the 3D is there says so, a second press takes it back, and a third gets in.
async function early() {
  const page = await open();
  await press(page);
  const said = await label(page);
  if (!await page.locator(".walk").count()) {
    check(said === "Entering…", `an early press is answered at once ("${said}")`);
    await press(page);
    await page.waitForTimeout(300);
    check(await label(page) === "Step inside" && !await page.locator(".walk").count(), "a second press takes it back");
    await press(page);
  }
  check(await walking(page), "an early press opens the walk");
  await walks(page);
  await back(page, "Escape");
  await page.context().close();
}
// With the 3D up, a press opens the walk. Back on the map, it opens again.
async function enter() {
  const page = await open();
  await solid(page);
  for (const again of ["", " again"]) {
    await press(page);
    check(await walking(page, 15000), `a press opens the walk${again}`);
    await walks(page);
    await back(page, again ? "Escape" : "Back to map");
  }
  check(await page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>("#model")!; return c.checkVisibility() && c.style.visibility !== "hidden" || !!document.querySelector("#sheet > canvas[aria-hidden]:not([hidden])"); }), "the 3D map shows again");
  await page.context().close();
}
async function keyboard() {
  const page = await open();
  let tabs = 0;
  while (tabs++ < 40 && await page.evaluate(() => document.activeElement?.id) !== "inside") await page.keyboard.press("Tab");
  check(await page.evaluate(() => { const a = document.activeElement!; return a.id === "inside" && a.matches(":focus-visible") && getComputedStyle(a).outlineStyle !== "none"; }), `Tab reaches the way in and shows it (${tabs-1} presses)`);
  await page.keyboard.press("Enter");
  check(await walking(page), "Enter opens the walk");
  await walks(page);
  await back(page, "Escape");
  await page.context().close();
}
// With reduced motion nothing in the way in moves, and the walk opens without a flight.
async function calm() {
  const page = await open({ calm: true });
  await page.waitForSelector(".live.on", { timeout: 40000 });
  await page.waitForTimeout(800);
  const look = () => page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>(".live"); return [document.getElementById("inside")!.getAnimations({ subtree: true }).filter(a => a.playState === "running").length, document.getElementById("inside")!.getAttribute("style"), getComputedStyle(document.querySelector(".slide") ?? document.body).transform, c?.toDataURL().slice(-400)].join(); });
  const first = await look();
  await page.waitForTimeout(1500);
  check(first.startsWith("0,") && first === await look(), "with reduced motion the way in holds still");
  await press(page);
  check(await walking(page), "and it opens the walk");
  check(await page.evaluate(() => { const w = document.querySelector<HTMLElement>(".walk")!; return !w.style.clipPath; }), "at once, with no flight");
  await walks(page);
  await back(page, "Escape");
  await page.context().close();
}
// Without 3D, a plain button says what is wrong.
async function broken() {
  // With reduced motion the 3D fails sooner, before the door has drawn its sketch.
  const soon = await open({ broken: true, calm: true });
  await soon.waitForSelector("#sheet.flat", { timeout: 30000 });
  await soon.waitForTimeout(1500);
  check(await soon.evaluate(() => !document.querySelector("#inside canvas")), "3D that fails at once leaves a plain button too");
  await soon.context().close();
  const page = await open({ broken: true });
  await page.waitForSelector("#sheet.flat", { timeout: 30000 });
  const plain = await page.evaluate(() => { const b = document.getElementById("inside")!, r = b.getBoundingClientRect(); return { words: b.innerText.trim(), parts: b.querySelectorAll("svg, canvas").length, inActs: !!b.closest(".acts"), seen: r.top >= 0 && r.bottom <= innerHeight && r.height >= 44 }; });
  check(plain.words === "Step inside" && !plain.parts && plain.inActs && plain.seen, `without 3D it is a plain button (${JSON.stringify(plain)})`);
  await press(page);
  const told = await page.locator("#feedback").innerText();
  check(/needs 3D/.test(told) && await page.locator("#feedback button").isVisible(), `a press says why ("${told.replace(/\s+/g, " ")}")`);
  await page.context().close();
}
for (const run of [glance, early, enter, keyboard, calm, broken]) if (!only || only.includes(run.name))
  await run().catch((error: Error) => check(false, `${run.name}: ${error.message.split("\n")[0]}`));
console.log(`the door at ${width}x${height}: ${faults} faults`);
await browser.close();
process.exit(faults ? 1 : 0);
