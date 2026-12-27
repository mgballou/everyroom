import { stepsFrom, wayTo } from "./plan.js";
import { contains, type Facts, type Floor, type Point } from "./floor.ts";

export const speed = 3.8; // squares per second
const radius = .26;
const cell = (p: Point) => ({ x: Math.floor(p.x), y: Math.floor(p.y) });

export function clear(map: Floor, x: number, y: number) {
  for (const i of [-radius, radius]) for (const j of [-radius, radius])
    if (!map.isFloor(Math.floor(x+i), Math.floor(y+j))) return false;
  return true;
}

// In map coordinates north is -y. Yaw increases clockwise, starting at north.
export class Walker {
  map: Floor;
  x: number;
  y: number;
  yaw: number;
  seen = new Set<number>();
  path: Point[] = [];

  constructor({ map, from }: Facts) {
    this.map = map;
    const { parts } = map.hallways.find(h => h.to === map.start || h.from === map.start)!;
    const hall = parts[0];
    this.x = from.x + .5;
    this.y = from.y + .5;
    // A bend can still have a straight strip through it, as in Mine 9.
    const middle = (axis: "x" | "y", span: "width" | "height") => {
      const first = Math.max(...parts.map(p => p[axis]));
      const last = Math.min(...parts.map(p => p[axis]+p[span]));
      return last > first ? (first+last)/2 : hall[axis]+hall[span]/2;
    };
    const x = middle("x","width"), y = middle("y","height");
    // Face straight down the first passage if the room opens onto it.
    if (hall.width < hall.height && clear(map, x, this.y)) this.x = x;
    if (hall.height < hall.width && clear(map, this.x, y)) this.y = y;
    this.yaw = Math.atan2(x - this.x, this.y - y);
    this.seen.add(map.start);
  }

  move(dx: number, dy: number) {
    // Slide along walls. No substep can cross an entire corner, even after a slow frame.
    const count = Math.ceil(Math.hypot(dx,dy) / .09);
    for (let i = 0; i < count; i++) {
      if (clear(this.map, this.x + dx/count, this.y)) this.x += dx/count;
      if (clear(this.map, this.x, this.y + dy/count)) this.y += dy/count;
      const room = this.map.rooms.find(r => contains(r,this.x,this.y));
      if (room) this.seen.add(room.id);
    }
  }

  steer(forward: number, right: number, dt: number) {
    const amount = dt * speed / Math.max(1, Math.hypot(forward,right));
    const a = Math.cos(this.yaw), b = Math.sin(this.yaw);
    this.move((b*forward + a*right)*amount, (-a*forward + b*right)*amount);
  }

  // Tapping a room walks the actual floor, through the same collision test as the keys.
  go(spot: Point) {
    const steps = stepsFrom(this.map, cell(this));
    const route = wayTo({ steps }, spot.x, spot.y);
    this.path = route?.points.map(([x,y]: number[]) => ({x,y})) ?? [];
    if (this.path.length > 1 && this.visible(this.path[1])) this.path.shift();
  }

  private visible(to: Point) {
    const dx = to.x-this.x, dy = to.y-this.y, n = Math.ceil(Math.hypot(dx,dy)/.06);
    for (let i = 1; i <= n; i++)
      if (!clear(this.map, this.x+dx*i/n, this.y+dy*i/n)) return false;
    return true;
  }

  /** Sets off to the first room of the walk that nobody has seen. Says whether there is one. */
  onward(order: Facts["order"]) {
    const next = order.find(({ room }) => !this.seen.has(room.id));
    if (next) this.go(next.spot);
    return Boolean(next);
  }

  /**
   * `pace` below 1 is for a walk that nobody steers. It is slower, and eases into and out of each turn. It cuts corners and
   * stops short of the last spot, since something often stands in the middle of a room.
   */
  follow(dt: number, pace = 1) {
    if (pace < 1) while (this.path.length > 1 && this.visible(this.path[1])) this.path.shift();
    const next = this.path[0];
    if (!next) return;
    const dx = next.x-this.x, dy = next.y-this.y, distance = Math.hypot(dx,dy);
    const near = this.path.length === 1 && this.map.rooms.find(r => contains(r,next.x,next.y));
    if (distance < .001 || (pace < 1 && near && distance < 1.9 && contains(near,this.x,this.y))) { this.path.shift(); return; }
    const turn = Math.atan2(dx,-dy) - this.yaw;
    const angle = Math.atan2(Math.sin(turn), Math.cos(turn));
    this.yaw += Math.sign(angle)*Math.min(Math.abs(angle),dt*3.6*(pace < 1 ? Math.min(1,.12+Math.abs(angle)) : 1));
    if (Math.abs(angle) > .55) return;
    const k = Math.min(1,dt*speed*pace/distance);
    const old = { x: this.x, y: this.y };
    this.move(dx*k,dy*k);
    if (k === 1) this.path.shift();
    if (dt > 0 && this.x === old.x && this.y === old.y) this.path = [];
  }
}
