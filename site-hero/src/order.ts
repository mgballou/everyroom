// One immutable order per change. A slow file can never replace a later choice.
import { openLibrary, type Ask, type Grid } from "../library/reader.js";

const byId = (id: string) => document.getElementById(id)!;
const button = (id: string) => byId(id) as HTMLButtonElement;
const first: Ask = { path: 5, sides: 3, loops: 1, size: "medium", hallway: 2, seed: 4 };
const kits = ["plan", "tiny-dungeon", "caves", "dungeon", "restaurant", "holiday", "town", "nature"];
const fields = {
  path: ["Path", "Rooms from start to boss"],
  sides: ["Side rooms", "Off the main path"],
  loops: ["Loops", "Extra ways round"],
  size: ["Room size", ""],
  hallway: ["Hallway", "Width in squares"],
  seed: ["Seed", "A different layout"],
};
type Field = keyof Ask;
type Values = Record<Field, (string | number)[]>;
type Hooks = {
  clear(): void;
  draw(text: string, look: number, opening: boolean): void;
  look(): number;
};

function dial(key: Field, values: Values, change: (key: Field, delta: number) => void) {
  const [label, meaning] = fields[key];
  const row = document.createElement("div");
  row.dataset.key = key;
  row.className = "dial";
  row.innerHTML = `<span>${label}<small>${meaning}</small></span>
    <button aria-label="Decrease ${label.toLowerCase()}">−</button>
    <output aria-label="${label}"></output>
    <button aria-label="Increase ${label.toLowerCase()}">+</button>`;
  const [less, more] = row.querySelectorAll("button");
  less.onclick = () => change(key, -1);
  more.onclick = () => change(key, 1);
  byId("dials").append(row);
  return (ask: Ask, grid: Grid) => {
    const value = ask[key];
    row.querySelector("output")!.value = String(value);
    less.disabled = value === values[key][0];
    more.disabled = value === values[key].at(-1);
    if (key === "size") {
      const size = grid.sizes.find(s => s.name === value)!;
      row.querySelector("small")!.textContent = `${size.room_width.join("–")} wide × ${size.room_height.join("–")} high`;
    }
  };
}

// Leave the last drawing on the paper for one short eraser stroke.
function erase(sheet: HTMLElement) {
  if (sheet.classList.contains("empty") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const paper = document.querySelector<HTMLCanvasElement>("#paper")!;
  if (!paper.style.width) return;
  const copy = document.createElement("canvas");
  copy.style.cssText = paper.style.cssText;
  copy.width = paper.width;
  copy.height = paper.height;
  copy.setAttribute("aria-hidden", "true");
  const pen = copy.getContext("2d")!;
  for (const id of ["paper", "ink"])
    pen.drawImage(byId(id) as HTMLCanvasElement, 0, 0, copy.width, copy.height);
  sheet.append(copy);
  const wipe = copy.animate([{ opacity: .75, clipPath: "inset(0)" }, { opacity: 0, clipPath: "inset(0 100% 0 0)" }], 135);
  wipe.onfinish = () => copy.remove();
}

function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.download = name;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

const labels = new Map<HTMLButtonElement, string>();
const timers = new Map<HTMLButtonElement, number>();
async function copy(text: string, source: HTMLButtonElement) {
  const status = byId("feedback");
  status.replaceChildren();
  clearTimeout(timers.get(source));
  try {
    await navigator.clipboard.writeText(text);
    if (!labels.has(source)) labels.set(source, source.textContent!);
    source.textContent = "Copied";
    timers.set(source, window.setTimeout(() => source.textContent = labels.get(source)!, 1700));
  } catch {
    const field = document.createElement("textarea");
    field.readOnly = true;
    field.value = text;
    field.setAttribute("aria-label", "Selected for copying");
    status.replaceChildren("Copy the selected text", field);
    field.focus();
    field.select();
  }
}

export async function liveOrder(hero: Hooks) {
  const library = await openLibrary(async name => {
    const response = await fetch(`library/${name}`);
    if (!response.ok) throw new Error(`${response.status} for ${name}`);
    return new Uint8Array(await response.arrayBuffer());
  });
  const grid = library.grid;
  const values: Values = { ...grid, size: grid.sizes.map(s => s.name), seed: grid.seeds };
  const keys = Object.keys(fields) as Field[];
  const query = new URLSearchParams(location.search);
  const initial = { ...first };
  for (const key of keys) {
    const value = values[key].find(v => String(v) === query.get(key));
    if (value !== undefined) Object.assign(initial, { [key]: value });
  }
  let ask = initial, text = "", kit = -1;
  const dials = keys.map(key => dial(key, values, (field, delta) => {
    const list = values[field], index = list.indexOf(ask[field]);
    void choose({ ...ask, [field]: list[index + delta] });
  }));

  function address(look: number) {
    kit = look;
    const url = new URL(location.href);
    url.hash = "";
    for (const key of keys) url.searchParams.set(key, String(ask[key]));
    url.searchParams.set("kit", kits[look + 1]);
    history.replaceState(null, "", url);
    byId("tiled").textContent = `Tiled · ${look === 1 ? "Caves" : "Tiny Dungeon"}`;
    return url.href;
  }

  async function choose(next: Ask, look = -1, opening = false) {
    ask = next;
    text = "";
    const sheet = byId("sheet");
    const order = library.order(ask);
    const command = "everyroom-linux-x86_64/build_layout > map.json <<'ORDER'\n" + order + "ORDER\n";
    for (const update of dials) update(ask, grid);
    kit = look;
    byId("command").textContent = byId("run").textContent = command;
    button("copyOrder").onclick = () => void copy(order, button("copyOrder"));
    button("copyRun").onclick = () => void copy(command, button("copyRun"));
    byId("feedback").replaceChildren();
    for (const [source, label] of labels) source.textContent = label;
    sheet.setAttribute("aria-busy", "true");
    button("json").disabled = button("tiled").disabled = button("inside").disabled = true;
    byId("retry").hidden = true;
    byId("suggestion").textContent = "";
    byId("summary").textContent = "Drawing…";
    if (!opening) byId("answer").textContent = "";
    let result: string;
    try {
      result = await library.map(next);
    } catch {
      if (next !== ask) return;
      hero.clear();
      address(look);
      byId("summary").textContent = "Unavailable";
      sheet.classList.add("empty");
      byId("answer").textContent = "The map didn’t load.";
      button("retry").textContent = "Try again";
      button("retry").onclick = () => void choose({...ask}, kit);
      byId("retry").hidden = false;
      sheet.setAttribute("aria-busy", "false");
      return;
    }
    if (next !== ask) return;
    const found = result !== "null\n";
    if (!opening) {
      address(look);
      if (found) erase(sheet);
      hero.clear();
    }
    sheet.classList.toggle("empty", !found);
    if (found) {
      text = result;
      hero.draw(text, look, opening);
      button("json").disabled = button("tiled").disabled = button("inside").disabled = false;
    }
    byId("answer").textContent = found ? "" : "Everyroom found none";
    if (!found) {
      const seed = grid.seeds.find(seed => library.has({...ask, seed}));
      const loops = [...grid.loops].reverse().find(n => n < ask.loops && library.has({...ask, loops: n}));
      const retry = button("retry");
      if (seed || loops !== undefined) {
        retry.hidden = false;
        retry.textContent = seed ? `Try seed ${seed}` : loops ? `Try ${loops} ${loops === 1 ? "loop" : "loops"}` : "Try without loops";
        retry.onclick = () => void choose(seed ? {...ask, seed} : {...ask, loops: loops!});
      } else byId("suggestion").textContent = "Try more rooms or a narrower hall.";
    }
    byId("summary").textContent = found ? `${ask.path + ask.sides} rooms · seed ${ask.seed}` : "No map";
    sheet.setAttribute("aria-busy", "false");
  }

  button("next").onclick = () => void choose({...ask, seed: grid.seeds[(grid.seeds.indexOf(ask.seed) + 1) % grid.seeds.length]});
  button("share").onclick = () => void copy(address(text ? hero.look() : kit), button("share"));
  button("json").onclick = () => download(new Blob([text], {type: "application/json"}), "map.json");
  button("tiled").onclick = async () => {
    const current = ask, source = text, caves = kit === 1;
    try {
      const { tiled } = await import("./take.js");
      const file = await tiled(source, caves);
      if (ask === current) download(file, "map.zip");
    } catch {
      if (ask === current) byId("feedback").textContent = "Couldn’t load the tiles. Try again.";
    }
  };
  const look = Math.max(-1, kits.indexOf(query.get("kit") ?? "plan") - 1);
  await choose(initial, look, !keys.some(k => query.has(k)) && !query.has("kit"));
  return address;
}
