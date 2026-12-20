# Checks in real tools

`npm test` checks the files with our own readers. These open them in the real tools, read floor, walls and colliders back, and compare them with the map's JSON. Run `npm install` in `export/` first.

| Tool | Command |
|---|---|
| three.js | `node check/three.mjs MAP.json MAP.glb PICTURE.png` |
| Godot | `GODOT=/path/to/godot check/godot.sh PROJECT` |
| Unity | `check/unity.sh PROJECT` |
| Khronos's glTF validator | `node check/validate.mjs MAP.glb` |

`node check/library.mjs` runs the exporters in a browser, and checks that they give the same bytes as in Node.

three.js runs in Playwright's Chromium, which `playwright-core` expects to find already installed. `check/draw-tiled.mjs` draws a `.tmj` with a small drawing of our own.

**A Godot test project** is an empty folder with `maps/` and `addons/YATI/` (from [YATI](https://github.com/Kiamo2/YATI), `GDScript/addons/YATI`). `maps/` holds `NAME.json`, `NAME.glb`, `NAME.tmj` and the tile sheet. The script copies the rest. Godot needs a screen to draw; on WSL, set `DISPLAY=:0`.

**A Unity test project** has the two importers in `Packages/`, and the same files in `Assets/Maps/`, with `NAME.tmx` in place of `NAME.tmj`. The script runs it in batch mode through the `unity` command.

In 3D, a ray falls on the middle of each square, and floor is where it lands within 0.08 squares of the ground (the foot of a wall can be low too), with doorways left out since their beams hang over floor. Then a ray goes from each floor square to its four neighbors, and a wall must stop it just where the JSON has rock. In 2D, four spots of each square must agree on whether the engine's own colliders make it solid.
