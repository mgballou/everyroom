// Visits the unproved page as a stranger does: at a laptop with a mouse that never rests, or on a phone by thumb.
//   node site-hero/check-visit.ts <page> [1366x850 or 393x852] [restless,walls,tour,words,arrive,through,still]
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:8788/";
const [width, height] = (process.argv[3] ?? "1366x850").split("x").map(Number);
const only = process.argv[4]?.split(",");
const phone = width < 860, verb = phone ? "Tap" : "Click";
let faults = 0;
const check = (good: boolean, what: string) => { if (!good) faults++; console.log(`${good ? "ok  " : "BAD "} ${what}`); };

const browser = await chromium.launch();
const open = async (query = "", calm = false) => {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: phone, isMobile: phone, reducedMotion: calm ? "reduce" : "no-preference" });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", error => check(false, `page error: ${error.message}`));
  await page.route("**/*.mp4", route => route.abort());
  await page.goto(base + query);
  await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>("#inside")!.disabled, null, { timeout: 60000 });
  return page;
};
type Page = Awaited<ReturnType<typeof open>>;
const press = (page: Page, selector: string) => phone ? page.locator(selector).tap() : page.locator(selector).click();
/** The words of an element that a visitor can see now. */
const seen = (page: Page, selector: string) => page.evaluate(selector => [...document.querySelectorAll<HTMLElement>(selector)]
  .filter(each => each.checkVisibility({ visibilityProperty: true })).map(each => each.innerText.trim()).join(" "), selector);
const shown = (page: Page, look: number) =>
  page.waitForSelector(`[data-look="${look}"][aria-pressed=true]`, { timeout: 40000 });
/** Whether a hall can be walled up now. */
const canWall = (page: Page) => page.evaluate(() => {
  const layer = document.querySelector<HTMLElement>(".halls");
  return !!layer && !layer.hidden;
});

// 1. The mouse moves from the press of Step inside until the walk opens. Every kit must still come.
async function restless() {
  const page = await open();
  await press(page, "#inside");
  let side = 0, moves = 0;
  const until = Date.now() + 40000;
  while (!await page.locator(".walk").count() && Date.now() < until) {
    if (phone) await page.waitForTimeout(50);
    else await page.mouse.move(width * (side++ % 2 ? .97 : .52), height * .3);
    moves++;
  }
  const waiting = () => page.locator(".walk .swatches button:disabled").allTextContents();
  await page.waitForSelector(".walk .swatches button[aria-pressed=true]");
  const first = await waiting();
  // With every kit built before the walk, this would show nothing.
  check(first.length > 0, `the walk opens while kits are still to come (${first.join(", ") || "none"}; ${moves} moves)`);
  await page.waitForFunction(() => !document.querySelector(".walk .swatches button:disabled"), null, { timeout: 60000 }).catch(() => {});
  const last = await waiting();
  check(last.length === 0, `every kit comes alive inside${phone ? "" : " after the mouse moved"} (still gray: ${last.join(", ") || "none"})`);
  await page.context().close();
}

// 2 and 3. The words about walls are true whenever they show, and say what a kit and the walk do to a wall.
async function walls() {
  const page = await open("?kit=tiny-dungeon");
  await shown(page, 0);
  await page.waitForTimeout(2500);
  let words = await seen(page, "#block .promise :is(span, button)");
  check(!/a hall to wall it up/.test(words) && await page.locator("#toplan").isVisible(), `on a kit the box offers the plan ("${words}")`);
  await press(page, "#toplan");
  await shown(page, -1);
  await page.waitForFunction(() => !document.querySelector<HTMLElement>(".halls")!.hidden, null, { timeout: 15000 });
  words = await seen(page, "#block .promise :is(span, button)");
  check(words === `${verb} a hall to wall it up`, `on the plan it says what to do ("${words}")`);
  check(await page.evaluate(() => { const { top, bottom } = document.getElementById("stage")!.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; }), "the plan is in sight");
  // Wall up each hall in turn, until one has cut a room off and one has left a way round.
  const kinds = new Set<string>(), halls = await page.locator(".halls button").count();
  for (let i = 0; i < halls && kinds.size < 2; i++) {
    await press(page, `.halls button >> nth=${i}`);
    const verdict = await seen(page, "#verdict"), kind = /lost/.test(verdict) ? "a room lost" : "a way round";
    if (!kinds.has(kind)) { kinds.add(kind); await judge(page, kind, verdict); }
    await press(page, `.halls button >> nth=${i}`);
  }
  check(kinds.size === 2, `both kinds of wall were tried (${[...kinds].join(", ")})`);
  await page.context().close();
}

/** Whether a wall's fate is told, and whether its words stand clear of the rest. */
async function judge(page: Page, kind: string, verdict: string) {
  const fate = await seen(page, phone ? ".leads .fate" : "#verdict .fate");
  check(/^Your walls come down inside, or in a kit\.$/.test(fate), `with ${kind}, the page says what becomes of the wall ("${verdict}")`);
  const clash = await page.evaluate(() => {
    const range = document.createRange(), words = document.getElementById("verdict")!, last = words.querySelector(".fate")!;
    range.selectNodeContents(words);
    // On a phone the last words are for screen readers alone.
    if (getComputedStyle(last).clipPath !== "none") range.setEndBefore(last);
    const a = range.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>(".stops, .acts, .leads, .kind, #hold, #block")].filter(each => {
      const b = each.getBoundingClientRect();
      return b.width && a.left < b.right && a.right > b.left && a.top < b.bottom - 1 && a.bottom > b.top + 1;
    }).map(each => each.id || each.className);
  });
  check(clash.length === 0, `its words cover nothing (${clash.join(", ") || "clear"})`);
}

// The page changes the look by itself. Look ten times a second, from the plan through two kits.
async function tour() {
  const page = await open(), lies = new Set<string>(), looks = new Set<string>();
  let plans = 0, kits = 0;
  for (const until = Date.now() + 40000; Date.now() < until && looks.size < 3; await page.waitForTimeout(100)) {
    looks.add(await page.locator("[data-look][aria-pressed=true]").first().innerText());
    const able = await canWall(page), told = await seen(page, "#block .promise span");
    // The look may change between the two questions, so ask again before calling it a lie.
    if (told && !able && !await canWall(page) && await seen(page, "#block .promise span")) lies.add(told);
    if (able) plans++; else kits++;
  }
  check(lies.size === 0 && plans > 0 && looks.size === 3, `through the tour the words are true (${plans} looks at the plan, ${kits} at the rest, ${[...looks].join(", ")}; untrue: ${[...lies].join() || "none"})`);
  await page.context().close();
}

// 4 and 5. Rattle is explained where it is first named, "Proof-protected" leads to the proof, and the code is one press away.
async function words() {
  const page = await open();
  const inside = (selector: string) => page.evaluate(selector => {
    const box = document.querySelector(selector)?.getBoundingClientRect();
    return !!box && box.width > 0 && box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth;
  }, selector);
  const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
  const first = text.slice(text.indexOf("Rattle"), text.indexOf("Rattle") + 60);
  check(/^Rattle, Anthropic’s language for code with proofs/.test(first), `the first "Rattle" says what it is ("${first}")`);
  check(await inside(".leads a.code-link"), "the first screen has a link to the code");
  const name = await page.locator("h1").innerText().then(text => text.replace(/\s+/g, " ").trim());
  check(name === "Proof-protected procedural dungeon generation", `the headline still reads whole ("${name}")`);
  await press(page, "h1 a");
  await page.waitForTimeout(700);
  check(await inside("#proof h2"), `"Proof-protected" leads to the proof`);
  check(await page.evaluate(() => document.querySelector("#proof .first")!.getBoundingClientRect().top > document.querySelector("#proof h3")!.getBoundingClientRect().bottom - 1), "the promise stands under its heading");
  await page.evaluate(() => scrollTo(0, 0));
  check(await page.evaluate(() => {
    const name = document.querySelector(".name")!, { left, right, top, bottom } = name.getBoundingClientRect();
    return name.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
  }), "nothing lies over the site's name");
  await press(page, "#next");
  await page.waitForFunction(() => new URLSearchParams(location.search).has("seed"));
  check(!new URL(page.url()).hash, `a link to a map opens on the map (${page.url()})`);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing hangs over the side");
  await page.context().close();
}

// --- The walk teaches itself ---

/** Where the walker stands, by the arrow on the corner plan. */
const spot = (page: Page) => page.evaluate(() => document.querySelector(".chart .here")!.getAttribute("transform")!.match(/-?[\d.]+(e-\d+)?/g)!.map(Number));
const apart = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Waits until the walker is `far` from `from`. Software drawing may take a second for one picture. */
async function moved(page: Page, from: number[], far: number, long = 15000) {
  let now = from;
  for (const until = Date.now() + long; Date.now() < until && apart(from, now) <= far; now = await spot(page)) await page.waitForTimeout(100);
  return apart(from, now) > far;
}
async function stands(page: Page) {
  await page.waitForTimeout(400);
  const a = await spot(page);
  await page.waitForTimeout(1200);
  return String(a) === String(await spot(page));
}
const lessonUp = (page: Page) => page.locator(".lesson.on").count();
async function inside(calm = false) {
  const page = await open("", calm);
  await press(page, "#inside");
  await page.waitForSelector(".walk", { timeout: 40000 });
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".walk")!).getPropertyValue("--in") === "1", null, { timeout: 30000 });
  return page;
}
const middle = [width / 2, height * .45];
async function hand(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return async (type: "down" | "move" | "up", dy = 0) => {
    if (phone) await cdp.send("Input.dispatchTouchEvent", { type: type === "down" ? "touchStart" : type === "move" ? "touchMove" : "touchEnd", touchPoints: type === "up" ? [] : [{ x: middle[0], y: middle[1] + dy }] });
    else if (type === "up") await page.mouse.up(); else { await page.mouse.move(middle[0], middle[1] + dy); if (type === "down") await page.mouse.down(); }
  };
}

// Somebody who does nothing is carried on. A touch takes over at once, and the lesson goes when one has walked by hand.
async function arrive() {
  const page = await inside(), start = await spot(page);
  check(await lessonUp(page) === 1, `it shows how to walk ("${(await page.locator(".lesson p").innerText()).replace(/\s+/g, " ")}")`);
  const clash = await page.evaluate(() => {
    const at = (s: string) => document.querySelector(s)!.getBoundingClientRect(), l = at(".lesson"), foot = at(".walk .foot");
    return { top: Math.round(l.top / innerHeight * 100), clear: l.bottom <= foot.top + 1 && l.left >= 0 && l.right <= innerWidth, through: at(".through").height, words: getComputedStyle(document.querySelector(".lesson p")!).fontSize };
  });
  check(clash.clear && clash.top > 55 && clash.through >= 44, `the lesson keeps below the middle and off the buttons (${JSON.stringify(clash)})`);
  check(await moved(page, start, .8), "a visitor who does nothing moves toward the next room");
  const use = await hand(page);
  await use("down");
  check(await stands(page), "a touch takes over at once");
  for (let dy = -10; dy >= -80; dy -= 14) await use("move", dy);
  const held = await spot(page);
  check(await moved(page, held, .5), "holding and dragging walks");
  await page.waitForFunction(() => !document.querySelector(".lesson.on"), null, { timeout: 15000 }).then(() => check(true, "the lesson goes once one has walked"), () => check(false, "the lesson goes once one has walked"));
  await use("up");
  check(await stands(page), "letting go stops");
  await page.waitForTimeout(5500);
  check(await lessonUp(page) === 0, "and the lesson stays away");
  await page.context().close();
}

// The button leads from room to room, by touch and by keyboard, and says when it does.
async function through() {
  const page = await inside(), button = page.locator(".through");
  const told = async () => `${await button.getAttribute("aria-pressed")} ${(await button.innerText()).trim()}`;
  check(await told() === "false Walk me through", `the button says what it does ("${await told()}")`);
  await press(page, ".through");
  check(await told() === "true Walking you through", `and that it is on ("${await told()}")`);
  check(await lessonUp(page) === 0, "the lesson makes way");
  const reached = () => page.locator(".total").innerText().then(text => Number(text.split(" ")[0]));
  const until = Date.now() + 45000;
  while (Date.now() < until && await reached() < 3) await page.waitForTimeout(300);
  check(await reached() >= 3, `it goes on past the next room (${await reached()} rooms)`);
  await press(page, ".through");
  check(await stands(page) && await told() === "false Walk me through", "a second press stops it");
  await page.waitForTimeout(5500);
  check(await lessonUp(page) === 1, "the lesson comes back for somebody who stands still and hasn't walked by hand");
  await button.focus();
  await page.keyboard.press("Enter");
  let from = await spot(page);
  check(await moved(page, from, .5) && /^true/.test(await told()), "Enter starts it too");
  await page.keyboard.press("a");
  check(await stands(page) && /^false/.test(await told()), "a key takes over at once");
  await page.keyboard.press("Space");
  from = await spot(page);
  check(await moved(page, from, .3), "Space starts it again");
  const use = await hand(page);
  await use("down");
  check(await stands(page) && /^false/.test(await told()), "so does a touch");
  await use("up");
  await press(page, ".chart");
  check(await page.locator(".choose").isVisible() && /Pick a room/.test(await page.locator(".chart").innerText()), "the corner plan says that it can be pressed, and opens");
  await page.context().close();
}

// With reduced motion nobody is carried off. The lesson shows and holds still, and the button still works.
async function still() {
  const page = await inside(true), start = await spot(page);
  await page.waitForTimeout(2500);
  check(String(start) === String(await spot(page)) && await lessonUp(page) === 1, "with reduced motion one stands still and sees how to walk");
  check(await page.evaluate(() => document.querySelector(".lesson")!.getAnimations({ subtree: true }).filter(a => !(a instanceof CSSTransition)).length === 0), "and the lesson holds still");
  await press(page, ".through");
  check(await moved(page, start, .5), "the button leads on when asked");
  await page.context().close();
}

for (const run of [restless, walls, tour, words, arrive, through, still]) if (!only || only.includes(run.name)) await run().catch((error: Error) => check(false, `${run.name}: ${error.message.split("\n")[0]}`));
console.log(`${width}x${height}: ${faults} faults`);
await browser.close();
process.exit(faults ? 1 : 0);
