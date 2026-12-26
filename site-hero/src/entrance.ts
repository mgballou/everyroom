import type { Visit } from "./camera.ts";

type State = Visit & { ready: boolean; busy: boolean; lost: boolean; flat: boolean };

export function entrance(button: HTMLButtonElement, state: () => State, back: (kit: number) => void) {
  let waiting = 0, cancel: (() => void) | undefined;
  const stop = () => {
    waiting++;
    button.textContent = "Step inside";
    button.removeAttribute("aria-busy");
    cancel?.();
    cancel = undefined;
  };

  button.onclick = async () => {
    const before = state();
    if (!before.facts || before.busy || before.lost || before.flat) return;
    if (button.hasAttribute("aria-busy")) { stop(); return; }
    const kit = before.shown >= 2 ? before.shown : 2;
    document.querySelector<HTMLButtonElement>(`[data-look="${kit}"]`)!.click();
    const ticket = ++waiting;
    button.textContent = "Entering…";
    button.setAttribute("aria-busy", "true");
    try {
      const { enter } = await import("./walk.js");
      while (waiting === ticket && !state().ready) await new Promise(resolve => setTimeout(resolve, 50));
      if (ticket !== waiting) return;
      cancel = enter(state(), selected => {
        cancel = undefined;
        back(selected);
        button.focus({ preventScroll: true });
      });
    } catch (error) {
      console.warn("Could not open the walk", error);
    } finally {
      if (ticket === waiting) {
        button.textContent = "Step inside";
        button.removeAttribute("aria-busy");
      }
    }
  };
  return { stop };
}
