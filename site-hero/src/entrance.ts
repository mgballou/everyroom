import type { Visit } from "./camera.ts";

type State = Visit & { lost: boolean; flat: boolean; /** Gets the page ready, whatever is up. */ open(): void };

export function entrance(button: HTMLButtonElement, state: () => State, back: (kit: number) => void) {
  let waiting = 0, cancel: (() => void) | undefined;
  const say = (words: string) => { button.querySelector(".label")!.textContent = words; };
  const stop = () => {
    waiting++;
    say("Step inside");
    button.removeAttribute("aria-busy");
    cancel?.();
    cancel = undefined;
  };

  button.onclick = async () => {
    const before = state();
    if (before.flat) return sorry();
    if (!before.facts || before.lost) return;
    if (button.hasAttribute("aria-busy")) { stop(); return; }
    const kit = before.shown >= 2 ? before.shown : 2, ready = () => state().built.has(kit);
    // The page then builds this kit first.
    if (!ready()) document.querySelector<HTMLButtonElement>(`[data-look="${kit}"]`)!.click();
    const ticket = ++waiting;
    say("Entering…");
    button.setAttribute("aria-busy", "true");
    try {
      const { enter } = await import("./walk.js");
      while (waiting === ticket && !ready()) await new Promise(resolve => setTimeout(resolve, 50));
      if (ticket !== waiting) {
        if (state().flat) sorry();
        return;
      }
      state().open();
      cancel = enter({ ...state(), shown: kit }, selected => {
        cancel = undefined;
        back(selected);
        button.focus({ preventScroll: true });
      });
    } catch (error) {
      console.warn("Could not open the walk", error);
      sorry();
    } finally {
      if (ticket === waiting) {
        say("Step inside");
        button.removeAttribute("aria-busy");
      }
    }
  };
  return { stop };
}

/** The walk needs 3D. A page that has lost it may get it back when it loads again. */
function sorry() {
  const again = document.createElement("button");
  again.className = "again";
  again.textContent = "Reload the page";
  again.onclick = () => location.reload();
  document.getElementById("feedback")!.replaceChildren("The walk needs 3D, which didn’t start. ", again);
}
