# The website's films and stills

`films/build.sh out/films` makes them all in `out/films/web`, in about ten minutes. Name parts to make only those: `films/build.sh out/films export pair`. It needs `npm install` in `export/`, Playwright's Chromium and `ffmpeg`. It uses the graphics card if it can; `FILMS_SOFTWARE=1` draws without one, far slower.

Everything on screen is a file from our own exporter, for one map: `test/maps/dungeon-1.json`. No checked proof covers the films, the kits or the exporter.

| File | What it shows |
|---|---|
| `one-walk-wide.mp4`, `one-walk-tall.mp4` | One walk round the map in six 3D kits. Each kit's whole walk is filmed on its own, with the same path, speed, light and lens. The film crossfades from frame N of one to frame N of the next, in the middle of a room |
| `2d-and-3d-wide.mp4`, `2d-and-3d-tall.mp4` | The Tiled map and the 3D map, with one marker on the same route in both. The 3D camera is shifted, not tipped, so the rooms line up |
| `same-spot-KIT.jpg` | One spot of the walk in each kit |

`wide` is for a laptop, and `tall` is framed again for a phone. `path.mjs` holds the way, and stops with an error if it comes too near a wall or a prop, or if a fade comes too near an opening. `node films/path.mjs` prints its measurements. `films/look.mjs` lays the same frames of many kits side by side.

A kit's props come from the `dressing` part of its `kit.json`. `src/dressing.js` says where they may stand. Every kit has the same shares, and lists its tall props first and its low ones last, so a tall prop in one kit stands where a tall one does in the next.
