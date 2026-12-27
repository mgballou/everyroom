// The page's unproved experiments on copies of a finished map.
import { routeOf, stepsFrom } from "./plan.js";

export type Point = { x: number; y: number };
type Rect = Point & { width: number; height: number };
type Room = Rect & { id: number; cuts: Rect[] };
export type Floor = {
  width: number; height: number; start: number;
  rooms: Room[];
  hallways: { parts: Rect[]; from: number; to: number }[];
  doors: (Rect & { side: string; leads_to: number | null })[];
  isFloor(x: number, y: number): boolean;
};
export type Facts = {
  map: Floor; from: Point;
  order: { room: Room; spot: Point }[];
};

export function contains(box: Rect, x: number, y: number) {
  return x >= box.x && y >= box.y && x < box.x + box.width && y < box.y + box.height;
}

// Keep the hall listed. The wall replaces its floor, even if another way still exists.
export function wallUp({ map, from, order }: Facts, shut: Set<number>) {
  const walls = [...shut].flatMap(i => map.hallways[i].parts);
  const copy = { ...map, isFloor: (x: number, y: number) =>
    map.isFloor(x, y) && !walls.some(part => contains(part, x, y)) };
  const steps = stepsFrom(copy, from);
  const reached = order.filter(({ spot }) => steps.has(`${spot.x},${spot.y}`));
  const lost = order.filter(entry => !reached.includes(entry)).map(({room}) => room);
  const route = routeOf({ map: copy, order: reached, from });
  return { steps, order: reached, route, lost, walls };
}
