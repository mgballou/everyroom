// Checks how the page below the first screen behaves, in Chromium, as someone scrolls down it on a real clock.
//   node site-hero/check-page.mjs --playwright <playwright-core/index.mjs> --url <page> [--size 390x760]
import { parseArgs } from "node:util";
const { values: args } = parseArgs({ options: { playwright: { type: "string" }, url: { type: "string" }, size: { type: "string", default: "390x760" } } });
const [width, height] = args.size.split("x").map(Number), { chromium } = await import(args.playwright), browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 860 }), sent = [];
let faults = 0;
const check = (good, what) => { if (!good) faults++; console.log(`${good ? "ok  " : "BAD "} ${what}`); };
page.on("pageerror", (error) => check(false, `page error: ${error.message}`));
page.on("response", async (answer) => { const size = await answer.request().sizes().catch(() => undefined); sent.push([new URL(answer.url()).pathname, size?.responseBodySize ?? 0, answer.status()]); });
await page.addInitScript(() => {
  globalThis.shifts = []; globalThis.frames = 0;
  new PerformanceObserver((list) => { for (const each of list.getEntries()) if (each.value > 0.002) shifts.push([+each.value.toFixed(4), each.sources?.map(({ node }) => node?.id || node?.className?.baseVal || node?.className || node?.nodeName).join()]); }).observe({ type: "layout-shift", buffered: true });
  const real = requestAnimationFrame.bind(window);
  globalThis.requestAnimationFrame = (then) => { frames++; return real(then); };
});
const weight = (from = 0) => (sent.slice(from).reduce((sum, [, size]) => sum + size, 0) / 1e6).toFixed(2);
await page.goto(args.url);
await page.waitForFunction(() => globalThis.hero?.state.ready || document.querySelector(".flat"), null, { timeout: 150000, polling: 300 });
await page.waitForTimeout(800);
check(!sent.some(([path]) => path.includes("/media/")), `the first screen loads no film (${weight()} MB so far)`);
const first = sent.length, playing = () => page.evaluate(() => [...document.querySelectorAll("video")].map((video) => !video.paused));
const to = async (selector, up = 0.12) => {
  const goal = await page.evaluate(([selector, up]) => document.querySelector(selector).getBoundingClientRect().top + scrollY - innerHeight * up, [selector, up]);
  for (let y = await page.evaluate(() => scrollY); y < goal; y += height * 0.3) { await page.evaluate((y) => scrollTo(0, y), Math.min(goal, y + height * 0.3)); await page.waitForTimeout(110); }
};
await to("#proof h2");
await page.waitForTimeout(9500);
await page.evaluate(() => { frames = 0; });
await page.waitForTimeout(1500);
check(await page.evaluate(() => frames) < 4, `at rest the page asks for no frames (${await page.evaluate(() => frames)} in 1.5 s)`);
await to(`[data-film="one-walk"]`);
const still = await page.evaluate(() => [...document.querySelectorAll("#spot img")].map((each) => each.src.split("/").pop()).join());
check(still === "spot-kaykit-dungeon.jpg", `the walk opens on the picture of its first kit (${still})`);
await page.waitForTimeout(3600);
check(await page.locator("#spot img").count() === 0, "the film takes over from it");
check(String(await playing()) === "true,false", `only the film in sight plays (${await playing()})`);
const step = await page.evaluate(async () => {
  const { one_walk: { kits, seconds } } = await (await fetch("media/kits.json")).json(), video = document.querySelector("video"), bad = [], seen = new Set();
  // Each button stops the film and shows the one spot in its kit.
  const buttons = [...document.querySelectorAll("#kitlist button")];
  for (const [i, kit] of kits.entries()) {
    buttons[i].click();
    await new Promise((done) => setTimeout(done, 450));
    const picture = document.querySelector("#spot img:last-child")?.src ?? "", on = picture.includes(kit.id) && video.paused ? i : -1, pressed = buttons.findIndex((each) => each.getAttribute("aria-pressed") === "true");
    const strong = [...document.querySelectorAll("#now span")].findIndex((each) => +each.style.opacity > 0.5);
    seen.add(strong);
    if (pressed !== i || strong !== i || on !== i) bad.push([kit.id, picture, pressed, strong]);
  }
  return { bad, seen: seen.size };
});
check(step.bad.length === 0 && step.seen === 6, `each kit's button shows the spot in that kit, and its name ${JSON.stringify(step.bad)}`);
await page.locator(".film .hold").first().click();
await page.waitForTimeout(900);
check(String(await playing()) === "true,false" && await page.locator("#spot img").count() === 0, "its play button goes on with the walk");
await page.locator(".film .hold").first().click();
await page.waitForTimeout(300);
check(String(await playing()) === "false,false", "its pause button stops it");
await page.locator(".film .hold").first().click();
await to(`[data-film="2d-and-3d"]`);
await page.waitForTimeout(1200);
check(await page.locator("#pair .on").count() === 2, "both halves name their kit");
// Through one change of each film, no two names may show at once.
const over = await page.evaluate(async () => {
  const bad = [], videos = [...document.querySelectorAll("video")], { one_walk: one, two_and_three_d: two } = await (await fetch("media/kits.json")).json();
  const strong = (list) => [...list].map((each) => +getComputedStyle(each).opacity).filter((v) => v > 0.03).length;
  videos[1].currentTime = two.kits[0].fade_out_middle - 0.5;
  for (const from = performance.now(); performance.now() - from < 1800; await new Promise(requestAnimationFrame)) for (const half of document.getElementById("pair").children) if (strong(half.querySelectorAll("span")) > 1) bad.push("pair");
  for (let t = one.kits[1].start - 0.05; t < one.kits[0].end + 0.05; t += 0.04) { videos[0].currentTime = t; await new Promise((done) => { videos[0].addEventListener("seeked", () => setTimeout(done, 30), { once: true }); setTimeout(done, 700); }); if (strong(document.querySelectorAll("#now span")) > 1) bad.push(`walk ${t.toFixed(2)}`); }
  return bad;
});
// The marker stands where the film is, and each name takes over in the middle of the fade.
const astray = await page.evaluate(async () => {
  const video = document.querySelector("video"), { one_walk: { kits, seconds } } = await (await fetch("media/kits.json")).json(), { step, at } = await (await fetch("media/walk.json")).json(), bad = [];
  const seek = async (t) => { video.currentTime = t; await new Promise((done) => { video.addEventListener("seeked", () => requestAnimationFrame(() => setTimeout(done, 30)), { once: true }); setTimeout(done, 1500); }); };
  if (Math.abs(video.duration - seconds) > 0.05 || Math.abs(at.length * step - seconds) > step) bad.push(`film ${video.duration}, kits ${seconds}, walk ${at.length * step}`);
  for (const [i, { fade_out_middle: middle }] of kits.entries()) for (const [t, want] of [[middle - 0.2, i], [middle + 0.2, (i + 1) % kits.length]]) {
    await seek(t);
    const strong = [...document.querySelectorAll("#now span")].map((each, n) => [n, +each.style.opacity]).filter(([, v]) => v > 0.03), lit = [...document.querySelectorAll("#kitlist button")].findIndex((each) => each.getAttribute("aria-pressed") === "true");
    if (strong.length !== 1 || strong[0][0] !== want || lit !== want) bad.push(`${t.toFixed(2)} s: names ${JSON.stringify(strong)}, lit ${lit}, not ${want}`);
    const [x, y] = document.querySelector("#walker circle").getAttribute("transform").match(/[-\d.]+/g).map(Number), now = video.currentTime / step, n = Math.floor(now), [a, b] = [at[n % at.length], at[(n + 1) % at.length]];
    const off = Math.hypot(x - a[0] - (b[0] - a[0]) * (now - n), y - a[1] - (b[1] - a[1]) * (now - n));
    if (off > 0.3) bad.push(`${t.toFixed(2)} s: the marker is ${off.toFixed(1)} squares away`);
  }
  return bad;
});
check(astray.length === 0, `the marker follows the film, and each name changes in the middle of its fade ${JSON.stringify(astray.slice(0, 3))}`);
check(over.length === 0, `no two kit names show at once ${JSON.stringify(over.slice(0, 4))}`);
check((await playing())[1], `the second film plays in sight (${await playing()})`);
await to("#get h2", 0.05);
await page.waitForTimeout(900);
check(!(await playing())[0], `a film out of sight stops (${await playing()})`);
await page.evaluate(() => scrollTo(0, 1e6));
await page.waitForTimeout(1500);
const end = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, front: lower.front, all: document.querySelectorAll("h2.reached").length, heads: document.querySelectorAll("h2").length, end: document.querySelector(".branch:last-of-type") !== null, shifts,
  small: [...document.querySelectorAll(".page a, .page button")].filter((each) => each.offsetWidth && each.offsetHeight < 30 && !each.closest("dl, p")).map((each) => each.textContent) }));
check(end.wide <= 0, `nothing hangs over the side (${end.wide})`);
const crossed = await page.evaluate(() => {
  const spots = [...document.querySelectorAll(".branch path")].flatMap((path) => {
    const box = path.ownerSVGElement.getBoundingClientRect(), long = path.getTotalLength();
    return Array.from({ length: Math.ceil(long / 6) }, (_, i) => path.getPointAtLength(i * 6)).map(({ x, y }) => [x + box.left, y + box.top]);
  });
  return [...document.querySelectorAll(".page p, .page h2, .page li, .page figcaption, .page dd, .page dt")].filter((each) => {
    const range = document.createRange();
    range.selectNodeContents(each);
    return [...range.getClientRects()].some((r) => r.width && spots.some(([x, y]) => x > r.left && x < r.right && y > r.top && y < r.bottom));
  }).map((each) => each.textContent.trim().slice(0, 40));
});
check(crossed.length === 0, `the way runs through no words ${JSON.stringify(crossed)}`);
check(end.all === end.heads, `the way reaches every heading (${end.all} of ${end.heads})`);
check(end.shifts.reduce((sum, [value]) => sum + value, 0) < 0.05, `little moves as it loads: ${JSON.stringify(end.shifts)}`);
check(end.small.length === 0, `every button is tall enough ${JSON.stringify(end.small)}`);
const get = await page.evaluate(() => ({ first: document.querySelector("#get a, #get code")?.href ?? "", lines: [...document.querySelectorAll("#get .steps-list code")].map((each) => each.textContent) }));
check(get.first.endsWith("/everyroom-linux-x86_64.tar.gz") && !get.lines.some((line) => /bazel/.test(line)), `"Get it" leads with the download, and its commands need no compiler (${get.first})`);
const names = await page.evaluate(() => [...document.querySelectorAll('a[rel="author"]')].map((each) => { const { left, right, top, bottom } = each.getBoundingClientRect(); return { text: each.textContent, href: each.href, end: bottom + scrollY, shown: right - left > 60 && bottom - top > 14 }; }));
check(names.length === 1 && /^Matthew Ballou$/.test(names[0].text) && names[0].href === "https://github.com/mgballou" && names[0].shown && await page.evaluate(() => document.documentElement.outerHTML.split("Matthew Ballou").length === 2), `the maker's name is in one place, at the end (${Math.round(names[0]?.end)} px down)`);
const missing = sent.filter(([, , status]) => status >= 400);
check(missing.length === 0, `every file is there ${JSON.stringify(missing)}`);
console.log(`weight: ${weight()} MB in all. First screen ${(sent.slice(0, first).reduce((sum, [, size]) => sum + size, 0) / 1e6).toFixed(2)} MB. Films ${(sent.filter(([path]) => path.endsWith(".mp4")).reduce((sum, [, size]) => sum + size, 0) / 1e6).toFixed(2)} MB.`);
for (const [path, size] of sent.sort((a, b) => b[1] - a[1]).slice(0, 7)) console.log(`   ${(size / 1000).toFixed(0).padStart(6)} KB ${path}`);
console.log(`${faults} faults`);
await browser.close();
process.exit(faults ? 1 : 0);
