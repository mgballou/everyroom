[← Everyroom](../README.md)

# Build from source

Build Everyroom to check the proofs yourself, or to change the code. For maps alone, [the download](../README.md#get-it) is quicker.

Use a fresh Colab High-RAM CPU machine or any throwaway x86-64 Linux machine with AVX2 and 16 GB of memory. Put no key, token, Drive mount or sign-in there.

You need a Rattle compiler, and there are two:

- **The one in our release, the default.** Rattle's own `bootstrap.sh` built it from Anthropic's source at commit `3237c149`. Download `rattle`, `checked.tar.gz` and `notices.tar.gz` from the [`compiler-3237c149`](https://github.com/mgballou/everyroom/releases/tag/compiler-3237c149) release, which says how it was built.
- **[rattleup](https://github.com/mikamika06/rattleup), the quick one.** Another developer's build, which `tools/setup_colab.sh` downloads in seconds.

Both give the same maps: Mine 4 and Dungeon 1 match byte for byte.

These steps are for Colab. On a Linux machine of your own, skip the packing and use any folder in place of `/content`. Rattle's source goes beside this folder. Bazel goes into `/usr/local/bin`, which needs root. To put it elsewhere, set `BIN` to a folder on your `PATH`, as in `BIN=~/.local/bin tools/setup_official.sh ...`.

1. Pack this folder, and upload it to `/content/rooms.tgz`:

   ```sh
   git archive --prefix=rooms-src/ -o rooms.tgz HEAD
   ```

2. Put `rattle`, `checked.tar.gz` and `notices.tar.gz` from the `compiler-3237c149` release into `/content/kept/`.

3. Run this on the machine. The setup checks each file against a fixed SHA-256, and puts Rattle's source beside this folder.

   ```sh
   cd /content && tar -xzf rooms.tgz && cd rooms-src
   tools/setup_official.sh /content/kept
   bazel build //check_room //list_floor //build_room //build_layout //build_tiled
   ```

   For rattleup, skip step 2 and run `tools/setup_colab.sh` in place of `tools/setup_official.sh`.

   The setup and the first build take about three minutes. If the build exits with 0, the proofs passed. If it fails, ignore any program in `bazel-bin`, since it's from an earlier build.

   `./everyroom map --order examples/layouts/dungeon.order` now runs the program that you built. It needs [Node](https://nodejs.org) 20 or newer. To pack a download like ours, see `tools/pack.sh`.

4. Check the answers, measure the builders, and watch the planted bugs get refused, which takes about 70 minutes on 8 threads:

   ```sh
   python3 tools/compare.py 20000
   python3 tools/measure.py
   python3 tools/plant_bugs.py
   python3 tools/draw.py examples/plain.order examples/plain.png
   python3 tools/measure_layouts.py
   python3 tools/measure_tiled.py
   python3 tools/draw_layouts.py out/layouts examples/layouts/maps.png examples/layouts/{mine-north,dungeon,separate}.order
   ```

5. Delete the machine.

## Quick edit loop

While you edit, `bazel run //layouts:layouts.dev` (or `rooms`, `builder`, `layout_builder`, `tiled`, `tiled_builder`) checks again in seconds and prints each goal that has no proof. It gives no verdict, so finish with `bazel build`.

The build takes the proofs of Rattle's own library as the compiler's maker recorded them: `checked.tar.gz` for the official one. To check those too, add `--define checked=off`, which takes 7 to 13 minutes on 8 cores.
