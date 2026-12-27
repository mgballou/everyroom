// Takes media/preview.jpg, the picture for shared links, from the served page: the name, the headline and the map.
//   node site-hero/card.mjs --playwright <its index.mjs> [--url http://localhost:8788/] [--out site-hero/media/preview.jpg]
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values: args } = parseArgs({ options: {
  playwright: { type: "string" }, url: { type: "string", default: "http://localhost:8788/" },
  out: { type: "string", default: join(dirname(fileURLToPath(import.meta.url)), "media", "preview.jpg") },
} });
const { chromium } = await import(args.playwright), browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(`${args.url}?at=0`);
await page.waitForFunction(() => globalThis.hero?.state.ready, null, { timeout: 60000 });
await page.addStyleTag({ content: `
  .sheet.ordering { --left: 500px; height: 630px; min-height: 0; padding-bottom: 40px; }
  .ordering .words { padding-bottom: 70px; }
  .ordering .stage { left: 560px; right: 34px; top: 30px; bottom: 30px; }
  .ordering :is(.say, .rule, .block, .leads, .halls), .origin, #take, .page, #notes { display: none !important; }` });
await page.evaluate(() => dispatchEvent(new Event("resize")));
await page.waitForTimeout(500);
for (const again of [1, 2]) await page.evaluate(() => { hero.at(10.8); for (const each of document.getAnimations()) each.finish(); }, again);
await page.screenshot({ path: args.out, type: "jpeg", quality: 88 });
await browser.close();
