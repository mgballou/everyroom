import type { Visit, Way } from "./camera.ts";

type State = Visit & { ready: boolean; busy: boolean; lost: boolean; flat: boolean };
/** For ?in=a, b and c, which open the walk at once from whatever is up. */
type Direct = { way(): Way; open(): void };

export function entrance(button: HTMLButtonElement, state: () => State, back: (kit: number) => void, direct?: () => Direct | undefined) {
  let waiting = 0, cancel: (() => void) | undefined;
  const say = (words: string) => { (button.querySelector(".label") ?? button).textContent = words; };
  const stop = () => {
    waiting++;
    say("Step inside");
    button.removeAttribute("aria-busy");
    cancel?.();
    cancel = undefined;
  };

  button.onclick = async () => {
    const before = state(), other = direct?.();
    if (other && before.flat) return sorry();
    if (!before.facts || before.busy || before.lost || before.flat) return;
    if (button.hasAttribute("aria-busy")) { stop(); return; }
    const kit = before.shown >= 2 ? before.shown : 2;
    const ready = () => other ? state().built.has(kit) : state().ready;
    if (!other || !ready()) document.querySelector<HTMLButtonElement>(`[data-look="${kit}"]`)!.click();
    const ticket = ++waiting;
    say("Entering…");
    button.setAttribute("aria-busy", "true");
    try {
      const { enter } = await import("./walk.js");
      while (waiting === ticket && !ready()) await new Promise(resolve => setTimeout(resolve, 50));
      if (ticket !== waiting) {
        if (other && state().flat) sorry();
        return;
      }
      other?.open();
      cancel = enter(other ? { ...state(), shown: kit, way: other.way() } : state(), selected => {
        cancel = undefined;
        back(selected);
        button.focus({ preventScroll: true });
      });
    } catch (error) {
      console.warn("Could not open the walk", error);
      if (other) sorry();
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
