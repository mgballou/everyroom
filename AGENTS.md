# Everyroom

Three builders for tile games, written in [Rattle](https://github.com/anthropics/rattle). The map builder gives a map of rooms joined by hallways or doors, the room builder fills one room with tiles that fit, and the tiled map builder joins them: it puts a tile that fits on every square of a map. Each gives what was ordered or says it found none.

- Push to this repo, tag and release only when the maintainer asks. A fork is yours.
- Code without a checked proof is called unproved, in docs, commits and reports. The README opens with what a game maker gets, and says where the proof ends once, in "What the proof covers".
- Contracts and `specs/` are what a person reads to judge the promises. Keep them short, and say each one in plain English beside it.
- Copy no code from another project without its license and notice.
- Commits carry no AI attribution.
- Run a Rattle compiler, the official one or rattleup, only on a throwaway machine such as Colab or a CI runner, as docs/build.md says. Give that machine no key, token, Drive mount or sign-in. Everything in `cli/`, `export/` and `site-hero/` needs only Node and its packages, and runs anywhere.
