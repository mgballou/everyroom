// Takes pictures of the served page at set moments, by stopping its clock.
//   node site-hero/shoot.mjs --playwright <its index.mjs> --out <folder> [--url http://localhost:8788/] [--sizes phone,laptop,wide]
//     [--times 0.9,3.8,...] [--mine 8] [--ask 320,262] [--calm] [--no3d] [--engine webkit]
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values: args } = parseArgs({ options: {
  playwright: { type: "string" }, out: { type: "string" }, url: { type: "string", default: "http://localhost:8788/" },
  sizes: { type: "string", default: "phone,laptop,wide" }, times: { type: "string", default: "1,3.8,5.5,7,9.500,10.8,12.200,14.800" },
  mine: { type: "string" }, ask: { type: "string" }, calm: { type: "boolean" }, no3d: { type: "boolean" }, engine: { type: "string", default: "chromium" }, browser: { type: "string" }, full: { type: "boolean" },
} });
const SIZES = { phone: [390, 760, 2], laptop: [1366, 850, 1], wide: [1920, 1080, 1], short: [390, 664, 2], tablet: [820, 1180, 1], small: [360, 640, 2], squat: [1280, 720, 1] };
const engines = await import(args.playwright), browser = await engines[args.engine].launch(args.browser ? { executablePath: args.browser } : {});
mkdirSync(args.out, { recursive: true });
for (const name of args.sizes.split(",")) {
  const [width, height, deviceScaleFactor] = SIZES[name];
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, hasTouch: width < 860, reducedMotion: args.calm ? "reduce" : "no-preference" });
  page.on("console", (message) => ["error", "warning"].includes(message.type()) && !/GPU stall|swiftshader/i.test(message.text()) && console.log(name, message.type(), message.text().slice(0, 300)));
  page.on("pageerror", (error) => console.log(name, "page error", error.message));
  if (args.no3d) await page.route("**/model.js", (route) => route.abort());
  await page.goto(`${args.url}?${new URLSearchParams({ ...(!args.calm && !args.no3d && { at: 0 }), ...(args.mine && { mine: args.mine }) })}`);
  await page.waitForFunction((flat) => globalThis.hero && (flat || hero.state.ready), Boolean(args.no3d), { timeout: 60000 });
  await page.waitForTimeout(args.calm ? 700 : 500);
  if (args.no3d) await page.waitForTimeout(8000);
  if (!args.calm && !args.no3d) for (const time of args.times.split(",")) {
    for (const again of [1, 2]) await page.evaluate(([t, asked]) => { hero.at(t, asked); for (const each of document.getAnimations()) each.finish(); }, [+time, args.ask?.split(",").map(Number), again]);
    await page.screenshot({ path: join(args.out, `${name}-${(+time).toFixed(1)}.png`), fullPage: args.full });
  } else await page.screenshot({ path: join(args.out, `${name}-${args.calm ? "calm" : "no3d"}.png`), fullPage: true });
  console.log(name, JSON.stringify(await page.evaluate(() => ({ ...hero.state, wide: document.documentElement.scrollWidth, tall: document.documentElement.scrollHeight }))));
  await page.close();
}
await browser.close();
