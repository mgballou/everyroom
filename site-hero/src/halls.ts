import { contains, wallUp, type Facts } from "./floor.ts";

type View = { at(x: number, y: number): [number,number]; place: { s: number } };

export function hallControls(host: HTMLElement, result: HTMLElement, facts: Facts, changed: () => void) {
  const shut = new Set<number>();
  let cut: ReturnType<typeof wallUp> | undefined;
  const layer = document.createElement("div");
  layer.className = "halls";
  host.append(layer);
  const buttons = facts.map.hallways.map(({ parts }, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", `Wall up hall ${i + 1}`);
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => toggle(i));
    button.addEventListener("focus", () => {
      if (button.matches(":focus-visible")) changed();
    });
    button.addEventListener("keydown", event => {
      if (event.key === "Escape") { shut.clear(); update(); }
    });
    layer.append(button);
    return { button, parts };
  });

  function toggle(i: number) {
    if (shut.has(i)) shut.delete(i);
    else shut.add(i);
    update();
  }

  function update() {
    cut = shut.size ? wallUp(facts, shut) : undefined;
    buttons.forEach(({ button }, i) => button.setAttribute("aria-pressed", String(shut.has(i))));
    host.classList.toggle("walled", !!cut);
    result.hidden = !cut;
    if (cut) {
      const n = cut.lost.length;
      const summary = n ? `${n} ${n === 1 ? "room" : "rooms"} lost.` : "A loop still gets you there.";
      const headline = document.createElement("b");
      headline.textContent = summary;
      const fate = document.createElement("span");
      fate.className = "fate";
      fate.textContent = " Your walls come down inside, or in a kit.";
      result.replaceChildren(headline, n ? " The checker would reject this map." :
        " A listed hall is blocked, so the checker would say no.", fate);
    }
    changed();
  }

  return {
    get cut() { return cut; },
    invite(note: HTMLElement, x: number, y: number) {
      const index = buttons.findIndex(({parts}) => parts.some(part => contains(part,x,y)));
      if (index >= 0) note.onclick = () => toggle(index);
    },
    reset() { if (cut) { shut.clear(); update(); } },
    remove() { layer.remove(); host.classList.remove("walled"); result.hidden = true; },
    place(view: View, dx = 0) {
      const s = view.place.s;
      for (const { button, parts } of buttons) {
        const left = Math.min(...parts.map(p => p.x)), top = Math.min(...parts.map(p => p.y));
        const right = Math.max(...parts.map(p => p.x + p.width)), bottom = Math.max(...parts.map(p => p.y + p.height));
        const [x,y] = view.at((left + right) / 2, (top + bottom) / 2);
        Object.assign(button.style, { left: `${dx+x}px`, top: `${y}px`, width: `${Math.max(44,(right-left)*s)}px`, height: `${Math.max(44,(bottom-top)*s)}px` });
      }
    },
    show(on: boolean) { if (layer.hidden === on) layer.hidden = !on; },
    paint(pen: CanvasRenderingContext2D, view: View) {
      if (!cut) return;
      const s = view.place.s;
      pen.save();
      pen.fillStyle = "rgba(3, 17, 40, .8)";
      for (const room of cut.lost) {
        const path = new Path2D();
        for (const r of [room, ...room.cuts]) path.rect(...view.at(r.x,r.y), r.width*s, r.height*s);
        pen.fill(path, "evenodd");
      }
      // Short diagonal strokes across the whole width of each blocked hall.
      for (const part of cut.walls) {
        const [x,y] = view.at(part.x,part.y), w = part.width*s, h = part.height*s;
        pen.save();
        pen.fillStyle = "#081c3c";
        pen.fillRect(x,y,w,h);
        pen.strokeStyle = "#ffc24d";
        pen.lineWidth = 2;
        pen.strokeRect(x,y,w,h);
        pen.beginPath(); pen.rect(x,y,w,h); pen.clip();
        pen.beginPath();
        for (let a = 0; a < w+h; a += 6) { pen.moveTo(x+a,y); pen.lineTo(x+a-h,y+h); }
        pen.stroke();
        pen.restore();
      }
      pen.restore();
    }
  };
}
