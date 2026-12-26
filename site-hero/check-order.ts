// Exercise the unproved page as served. Compare its rendered plan with the
// source library on disk, independently of the page's URL and fetch code.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { openLibrary, type Ask } from "./library/reader.js";
import { exportMap, zip } from "../export/src/index.js";

const base = process.argv[2] ?? "http://localhost:8788/";
const library = await openLibrary(name => readFile(new URL("library/" + name, import.meta.url)));
const { grid } = library;
let state = 25122026;
function pick<T>(values: T[]) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return values[Math.floor(state / 2**32 * values.length)];
}
const orders = new Map<string, Ask>();
while (orders.size < 200) {
  const ask = {path: pick(grid.path), sides: pick(grid.sides), loops: pick(grid.loops),
    size: pick(grid.sizes).name, hallway: pick(grid.hallway), seed: pick(grid.seeds)};
  orders.set(new URLSearchParams(Object.entries(ask).map(([k,v]) => [k,String(v)])).toString(), ask);
}

type Hero = { drawn: { facts?: {map: object}; plan?: {map: object}; view?: object }; state: { shown: number } };
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true,
    isMobile: true, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
  page.setDefaultTimeout(60000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  const ready = async () => {
    await page.waitForFunction(() => {
      const hero = (window as Window & {hero?: Hero}).hero;
      return hero && document.querySelector('#sheet[aria-busy=false]') &&
        (document.querySelector(".empty") || hero.drawn.view);
    });
  };
  const verify = async (ask: Ask) => {
    await ready();
    const got = await page.evaluate(() => {
      const { facts, plan } = (window as Window & {hero?: Hero}).hero!.drawn;
      const paper = document.querySelector<HTMLCanvasElement>("#paper")!;
      const visible = getComputedStyle(paper).visibility === "visible";
      const drawn = visible && paper.getContext("2d")!.getImageData(0,0,paper.width,paper.height).data
        .some((n,i) => i % 4 === 3 && n > 0);
      return {
        map: facts && plan?.map === facts.map && drawn ? JSON.stringify(plan.map) : "null",
        answer: document.querySelector("#answer")!.textContent,
        disabled: document.querySelector<HTMLButtonElement>("#json")!.disabled,
        command: document.querySelector("#command")!.textContent,
        dials: Object.fromEntries(Array.from(document.querySelectorAll<HTMLElement>(".dial"),
          row => [row.dataset.key, row.querySelector("output")!.value])),
        visible, overflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
    const expected = await library.map(ask), none = expected === "null\n";
    assert.deepEqual(JSON.parse(got.map), JSON.parse(expected), JSON.stringify(ask));
    assert.equal(got.answer, none ? "Everyroom found none" : "");
    assert.equal(got.disabled, none);
    assert.equal(got.visible, !none);
    assert.equal(got.overflow, false);
    assert.equal(got.command, "everyroom-linux-x86_64/build_layout > map.json <<'ORDER'\n" + library.order(ask) + "ORDER\n");
    assert.deepEqual(got.dials, Object.fromEntries(Object.entries(ask).map(([k,v]) => [k,String(v)])));
    return !none;
  };

  let maps = 0;
  await page.goto(base + "?kit=plan");
  await ready();
  for (const ask of orders.values()) {
    // Change just the controls, without navigating or replacing the page clock.
    await page.evaluate(({ask, sizes}) => {
      for (const [key, value] of Object.entries(ask)) {
        const row = document.querySelector<HTMLElement>(`[data-key="${key}"]`)!;
        const old = row.querySelector("output")!.value;
        const delta = typeof value === "string" ? sizes.indexOf(value) - sizes.indexOf(old) : value - Number(old);
        const button = row.querySelectorAll("button")[delta > 0 ? 1 : 0];
        for (let n = 0; n < Math.abs(delta); n++) button.click();
      }
    }, {ask, sizes: grid.sizes.map(s => s.name)});
    if (await verify(ask)) maps++;
  }
  assert(maps && maps < orders.size);
  console.log(`200 random orders: ${maps} plans and ${orders.size - maps} empty orders match the library.`);

  const ask: Ask = { path: 5, sides: 3, loops: 1, size: "medium", hallway: 2, seed: 8 };
  await page.goto(base + "?seed=8");
  await ready();
  await page.locator("#next").tap();
  ask.seed = 1;
  await verify(ask);
  // Delay a change while another order supersedes it, with the same seed.
  await page.route("**/p6-s3-medium.bin", async route => {
    await new Promise(resolve => setTimeout(resolve, 400));
    await route.continue();
  }, { times: 1 });
  await page.locator("[data-key=path] button:last-child").tap();
  await page.locator("[data-key=path] button:first-of-type").press("Enter");
  await page.waitForTimeout(500);
  await verify(ask);
  for (const key of ["sides","size","hallway","loops"] as const) {
    await page.locator(`[data-key=${key}] button:last-child`).tap();
    if (key === "size") ask.size = "large";
    else ask[key]++;
    await verify(ask);
  }
  await page.locator("[data-key=loops] button:first-of-type").tap();
  ask.loops--;
  await verify(ask);
  assert(library.has(ask));
  const download = async (id: string) => {
    const file = page.waitForEvent("download");
    await page.locator(id).tap();
    return readFile(await (await file).path());
  };
  const map = await library.map(ask);
  assert.equal((await download("#json")).toString(), map);
  await page.locator("#take summary").tap();
  for (const [id, expected] of [["#copyOrder", library.order(ask)], ["#copyRun", await page.locator("#command").innerText()]]) {
    await page.locator(id).tap();
    assert.equal((await page.evaluate(() => navigator.clipboard.readText())).trimEnd(), expected.trimEnd());
  }
  await page.locator('[data-look="1"]').tap();
  const read = async (path: string) => readFile(new URL("../export/kits/kenney-caves/" + path, import.meta.url));
  const { files } = await exportMap({map, kit: (await read("kit.json")).toString(), read, format: "tmj"});
  assert.deepEqual(await download("#tiled"), Buffer.from(zip(files)));
  await page.locator("#share").tap();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(link, page.url());
  assert.equal(new URL(link).searchParams.get("kit"), "caves");
  await page.goto(link);
  await verify(ask);
  await page.waitForSelector('[data-look="1"][aria-pressed=true]');
  assert.deepEqual(errors, []);
  console.log("Seed wrap, superseded fetch, six dials, JSON, Tiled, clipboard and shared kit match.");
} finally {
  await browser.close();
}
