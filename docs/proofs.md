[← Everyroom](../README.md)

# The proofs

## What it promises

Each promise is one plain sentence, so you can judge it without knowing Rattle.

**Tiled maps**

- **The builder** gives a tiled map or none. A tiled map is as ordered, which is [spelled out here](tiled-maps.md#what-a-tiled-map-as-ordered-is), and its tiles are those of the set that was ordered. (`tiled_builder::build`)
- **The checker** says yes only when the tiled map is as ordered. (`tiled::is_tiled`)

**Maps**

- **The builder** gives a map or none. A map is as ordered, which is [spelled out here](maps.md#what-a-map-as-ordered-is). (`layout_builder::build`)
- **The checker** says yes only when the map is as ordered. (`layouts::is_as_ordered`)

**Rooms**

- **The builder** gives a room or none. A room is [valid](rooms.md#what-a-valid-room-is), and has exactly the width, height, tile set and entrances that were ordered. (`builder::build`)
- **The checker** says yes exactly when the room is valid. (`rooms::is_valid`)
- **The list of places** holds all that one can walk to from the entrances of a valid room, no others, and each once. (`rooms::reachable`)

None of them ever panics, and each always ends.

The same promises in AnTT, the language of Rattle's contracts: [tiled maps](../tiled/specs/Meaning.antt), [maps](../layouts/specs/Meaning.antt), [rooms](../rooms/specs/Meaning.antt), and [what the room builder adds](../builder/specs/Lib.antt). Each of those three pages also lists what lies outside the proof.

## The idea: prove the checker, not the search

Each builder has two parts. A search does the clever work, and a proved checker has the last word: the builder starts over until the checker says yes. So a bug in the search can lose a map or a room, but it can't let a wrong one out. Rattle also proves that the search never panics and always ends.

The proofs only need to say what a right answer is and how to check one. They say nothing about how the search finds it, and that keeps the project small. Other Rattle users can use the same idea for anything that is hard to make and easy to check.

## Bugs that the build refused

To test the proofs, `tools/plant_bugs.py` plants one bug at a time and builds again. Here are three. The error text is what the build printed. Since then, each of these functions has moved down by one line.

**A hallway may be one step too long.** The map checker lost one `=`, and the search changed to match:

```diff
-    if here >= longest || at.x == usize::MAX || at.y == usize::MAX {
+    if here > longest || at.x == usize::MAX || at.y == usize::MAX {
```

```
error: `is_led` has goals that its tactic doesn't prove --> layouts/src/lib.rt:692:1
```

**Walls at corners go unchecked.** The wall check steps from one floor square toward another, and should stop only when it gets there. Now it also stops, and says yes, whenever the two are in different columns and different rows, as at a corner. The search no longer keeps walls thick:

```diff
-    if at.x == to.x && at.y == to.y {
+    if (at.x == to.x) == (at.y == to.y) {
```

```
error: `has_way_toward` has goals that its tactic doesn't prove --> layouts/src/lib.rt:1033:1
```

**The room builder skips the checker.** This breaks the idea above:

```diff
-                if rooms::is_valid(&room) {
+                if true {
```

```
error: `build` has goals that its tactic doesn't prove --> builder/src/lib.rt:53:1
open goal: returns-then, line 73
```

Built without proofs, the same code went wrong each time: a hallway longer than ordered, a wall thinner than ordered, and a room with no entrance.

The build names the function whose proof no longer goes through. A proof guards what it promises and nothing more: a room builder that ignores the seed still builds, since no promise says that two seeds give two rooms.
