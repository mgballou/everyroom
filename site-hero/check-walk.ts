// Exercise the page's unproved movement and compare the closed plans with a separate grid search.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { factsOf } from "./src/plan.js";
import { wallUp, type Facts } from "./src/floor.ts";
import { clear, Walker } from "./src/travel.ts";

let halls = 0, loops = 0, rooms = 0;
for (const name of ["mine-north-4", "mine-north-7", "mine-north-8", "mine-north-1", "dungeon-1", "dungeon-7"]) {
  const json = JSON.parse(readFileSync(new URL(`maps/${name}.json`, import.meta.url), "utf8"));
  const facts: Facts = factsOf(json);
  const { map, from } = facts;
  for (const {room, spot} of facts.order) {
    const walker = new Walker(facts);
    walker.go(spot);
    for (let frame = 0; walker.path.length && frame < 3600; frame++) {
      walker.follow(frame % 11 ? 1/60 : .14);
      assert(clear(map,walker.x,walker.y));
    }
    assert(walker.seen.has(room.id), `${name} missed room ${room.id}`);
    assert(Math.hypot(walker.x-spot.x-.5, walker.y-spot.y-.5) < .01);
    rooms++;
  }
  // Whoever only watches is carried to the next room, slowly, and then through all of them.
  const led = new Walker(facts);
  for (let frame = 0; led.onward(facts.order); ) {
    const before = led.seen.size;
    while (led.path.length && frame++ < 30000) { led.follow(1/60, led.seen.size < 2 ? .4 : .8); assert(clear(map,led.x,led.y)); }
    assert(led.seen.size > before, `${name} stopped at ${before} rooms`);
  }
  assert.equal(led.seen.size, map.rooms.length, `${name} leads through every room`);
  for (const direction of [0,1,2,3]) {
    const walker = new Walker(facts);
    walker.yaw = direction * Math.PI/2;
    walker.steer(1,0,40);
    assert(clear(map,walker.x,walker.y));
    assert(!clear(map,walker.x+.1*Math.sin(walker.yaw),walker.y-.1*Math.cos(walker.yaw)));
  }
  for (const [index,hall] of map.hallways.entries()) {
    const grid: string[][] = json.floor.map((row: string) => [...row]);
    for (const {x,y,width,height} of hall.parts)
      for (let i=x; i<x+width; i++) for (let j=y; j<y+height; j++) grid[j][i] = "#";
    const todo = [[from.x,from.y]];
    while (todo.length) {
      const [x,y] = todo.pop()!;
      if (grid[y]?.[x] !== ".") continue;
      grid[y][x] = "+";
      todo.push([x+1,y],[x-1,y],[x,y+1],[x,y-1]);
    }
    const cut = wallUp(facts,new Set([index]));
    const lost = map.rooms.filter(room => {
      for (let i=room.x; i<room.x+room.width; i++) for (let j=room.y; j<room.y+room.height; j++)
        if (grid[j][i] === "+") return false;
      return true;
    });
    assert.deepEqual(cut.lost.map(r => r.id).sort(), lost.map(r => r.id).sort(), `${name} hall ${index}`);
    for (const {room} of cut.order) assert(Number.isFinite(cut.route.ends.get(room.id)?.at));
    for (const {from:[x,y], to:[a,b]} of cut.route.runs) {
      const d = Math.abs(x-a)+Math.abs(y-b);
      for (let i=0; i<=d; i++) assert.equal(grid[Math.floor(y+(b-y)*i/d)][Math.floor(x+(a-x)*i/d)], "+");
    }
    halls++;
    if (!lost.length) loops++;
  }
}
// The first hall in Mine 9 shifts one square sideways halfway along.
const bend = new Walker(factsOf(readFileSync(new URL("maps/mine-north-9.json", import.meta.url), "utf8")));
for (let frame=0; frame<180; frame++) bend.steer(1,0,1/60);
assert.equal(bend.seen.size, 2, "walking straight should clear the first bend in Mine 9");
assert(loops && halls>loops);
console.log(`6 maps, walked to ${rooms} rooms. ${halls} halls blocked, ${loops} with a way round.`);
