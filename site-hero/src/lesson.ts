// Shows once how to walk: a thumb stick on a touch screen, or the keys. It never takes a press itself, so a press on it
// goes to the walk below it.
const STICK = `<svg viewBox="0 0 104 104"><circle cx="52" cy="52" r="50"/><circle class="inner" cx="52" cy="52" r="42"/><path d="m46 16 6-6 6 6M46 88l6 6 6-6M16 46l-6 6 6 6M88 46l6 6-6 6"/></svg><i class="knob"></i>`;
const KEYS = ["W", "A", "S", "D"].map(key => `<kbd class="${key}">${key}</kbd>`).join("");

export function lesson(root: HTMLElement, touch: boolean, calm: boolean) {
  const box = document.createElement("div");
  box.className = `lesson ${touch ? "touch" : "keys"}`;
  box.setAttribute("role", "note");
  box.innerHTML = `<div class="${touch ? "stick" : "caps"}" aria-hidden="true">${touch ? STICK : KEYS}</div>
    <p>${touch ? "Hold and drag to walk" : "WASD or arrows to walk<br>Drag to turn"}</p>`;
  root.querySelector(".foot")!.before(box);
  const knob = box.querySelector<HTMLElement>(".knob"), caps = [...box.querySelectorAll<HTMLElement>("kbd")];
  let walked = 0, learned = false, timer = 0, shown = false;
  const show = (on: boolean) => {
    clearTimeout(timer);
    timer = 0;
    if (on === shown) return;
    shown = on;
    box.classList.toggle("on", on);
    if (on && !calm) {
      // One push, as a thumb or a finger would make it.
      box.classList.remove("push");
      void box.offsetWidth;
      box.classList.add("push");
    }
  };
  return {
    show() { if (!learned) show(true); },
    hide() { show(false); },
    /** Somebody walks by hand. A second of that is enough to have learned it. */
    walking(dt: number) { if (!learned && (walked += dt) > 1) { learned = true; show(false); } },
    /** Nobody moves. Whoever still hasn't walked by hand sees it again after a while. */
    resting() { if (!learned && !shown && !timer) timer = window.setTimeout(() => show(true), 5000); },
    /** The stick goes along with a thumb that is down, wherever that is. */
    thumb(dx = 0, dy = 0) {
      if (!knob) return;
      const k = Math.min(1, 27/(Math.hypot(dx,dy) || 1));
      box.classList.remove("push");
      knob.style.transform = dx || dy ? `translate(${dx*k}px, ${dy*k}px)` : "";
    },
    keys(held: Set<string>) {
      const arrows = { W: "arrowup", A: "arrowleft", S: "arrowdown", D: "arrowright" } as Record<string, string>;
      for (const cap of caps) cap.classList.toggle("down", held.has(cap.textContent!.toLowerCase()) || held.has(arrows[cap.textContent!]));
    },
    stop() { clearTimeout(timer); },
  };
}
