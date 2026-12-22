# The website's films and stills

`films/build.sh out/films` makes them all in `out/films/web`, in about fifteen minutes. Name parts to make only those: `films/build.sh out/films export pair`. It needs `npm install` in `export/`, Playwright's Chromium and `ffmpeg`. It uses the graphics card if it can; `FILMS_SOFTWARE=1` draws without one, far slower.

Every map on screen is a file from our own exporter, for one map: `test/maps/dungeon-1.json`. No checked proof covers the films, the kits or the exporter.

| File | What it shows |
|---|---|
| `one-walk-wide.mp4`, `one-walk-tall.mp4` | One walk round four rooms of the map in six 3D kits. Each kit's whole walk is filmed on its own, with the same path, speed, light and lens. The film crossfades from frame N of one to frame N of the next, in the middle of a room |
| `2d-and-3d-wide.mp4`, `2d-and-3d-tall.mp4` | The Tiled map and the 3D map on the page's blueprint paper, with one amber way drawn round both. Side by side, each room is level with its twin; one above the other, it is straight below it. The way is dashed where a wall hides it |
| `same-spot-KIT.jpg` | One spot of the walk in each kit |
| `kits.json` | Which kit is on show when, in both films, and when in the walk the stills were taken |
| `walk.json` | Where the walk is on the map, five times a second, for a plan that follows the film |

No words are on the films: the page sets them from `kits.json`. `wide` is for a laptop, and `tall` is framed again for a phone. The outer edge of the 2D and 3D film is plain `#123a6e`, so it has no edge on a page of that color.

`walk-spots.json` holds the walk, and `path.mjs` reads it. It stops with an error if it comes too near a wall or a prop, or if a fade comes too near an opening. `node films/path.mjs` prints its measurements. `node films/near.mjs out/films/glb KITS wide` counts the frames where a wall close by fills the picture. Run it after any change to the walk: the path and where the camera looks move that count, and the eye's height and the lens hardly do. `films/look.mjs` lays the same frames of many kits side by side. `ONLY=120,330` makes `pair.mjs` draw just those frames.

A kit's props come from the `dressing` part of its `kit.json`. `src/dressing.js` says where they may stand. Every kit has the same shares, and lists its tall props first and its low ones last, so a tall prop in one kit stands where a tall one does in the next.
