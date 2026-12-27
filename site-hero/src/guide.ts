import type { Facts } from "./floor.ts";
import type { Walker } from "./travel.ts";
import { loopsOf } from "./plan.js";

// One sheet at two scales. Open it to pick the room to walk to.
export function guide(root: HTMLElement, { map, order }: Facts, walker: Walker, wake: () => void) {
  const across = map.width+4, down = map.height+4;
  const outline = loopsOf(map).map(loop => "M"+loop.join("L")+"Z").join("");
  const toggle = root.querySelector<HTMLButtonElement>(".chart")!;
  const counter = root.querySelector<HTMLElement>(".total")!;
  const chooser = root.querySelector<HTMLElement>(".choose")!;
  const sheet = root.querySelector<HTMLElement>(".detail")!;
  const finish = root.querySelector<HTMLElement>(".finish")!;
  sheet.style.maxWidth = 72*across/down + "vh";
  sheet.style.aspectRatio = across + "/" + down;
  const drawing = (arrow: string) => `<svg aria-hidden="true" viewBox="-2 -2 ${across} ${down}">
    <path stroke="#eaf3ff" stroke-width=".52" fill="#456998" fill-rule="evenodd" d="${outline}"/>
    ${order.map(({spot}) => `<circle cx="${spot.x+.5}" cy="${spot.y+.5}" r="1"/>`).join("")}
    <path class="here" d="${arrow}" fill="#fff" stroke="#081c3c" stroke-width=".5"/>
  </svg>`;
  toggle.insertAdjacentHTML("afterbegin", drawing("M0 -3.1L2 2L0 1.3L-2 2Z"));
  sheet.innerHTML = drawing("M0 -1.4L1 1L0 .7L-1 1Z");
  const arrows = root.querySelectorAll<SVGPathElement>(".here");
  const dots = [...root.querySelectorAll(".chart circle, .detail circle")];
  const open = (on: boolean) => {
    chooser.hidden = !on;
    toggle.setAttribute("aria-expanded", String(on));
    if (on) {
      walker.path = [];
      sheet.querySelector<HTMLButtonElement>("button:not(.seen)")?.focus({ preventScroll:true });
    } else toggle.focus({ preventScroll:true });
  };
  toggle.onclick = () => open(chooser.hidden);
  chooser.onclick = () => open(false);
  const targets = order.map(({ spot }, i) => {
    const button = document.createElement("button");
    button.style.left = 100*(spot.x+2.5)/across + "%";
    button.style.top = 100*(spot.y+2.5)/down + "%";
    button.setAttribute("aria-label", "Walk to room " + (i+1));
    button.textContent = String(i+1);
    button.onclick = () => { walker.go(spot); wake(); };
    sheet.append(button);
    return button;
  });

  let count = 0;
  return {
    close() { if (chooser.hidden) return false; open(false); return true; },
    get open() { return !chooser.hidden; },
    draw() {
      for (const arrow of arrows)
        arrow.setAttribute("transform", `translate(${walker.x} ${walker.y}) rotate(${walker.yaw*180/Math.PI})`);
      if (count === walker.seen.size) return;
      count = walker.seen.size;
      counter.textContent = count+" of "+order.length;
      dots.forEach((dot,i) => {
        const index = i%order.length, seen = walker.seen.has(order[index].room.id);
        dot.setAttribute("fill",seen ? "#ffc24d" : "#102f57");
        targets[index].classList.toggle("seen",seen);
        targets[index].setAttribute("aria-label", "Walk to room "+(index+1)+(seen ? ", visited" : ""));
      });
      if (count === order.length) {
        toggle.classList.add("complete");
        finish.textContent = "Every room reached!";
        finish.hidden = false;
        setTimeout(() => { finish.hidden = true; }, 3400);
      }
    }
  };
}
