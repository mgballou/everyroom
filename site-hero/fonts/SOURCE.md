# Fonts

- `routed-gothic.woff2`: Routed Gothic by Darren Embry, SIL Open Font License 1.1 (`RoutedGothic-OFL.md`). It copies the
  lettering of Leroy drafting templates. Taken from `dist/ttf/routed-gothic.ttf` of https://github.com/dse/routed-gothic,
  22 December 2026, and packed as woff2 with nothing taken out.
- `everyroom-hand.woff2`: Nanum Pen Script by NHN, SIL Open Font License 1.1 (`NanumPenScript-OFL.txt`). We kept only the
  Latin letters, so its license asks for another name: Everyroom Hand.
- `everyroom-one.woff2`: the 1 of Routed Gothic with a flag, so that nobody takes it for an I in code. `make-one.py` draws it.
  It is a changed copy, so its license, the same one, asks for another name: Everyroom One.
- `jetbrains-mono.woff2`: JetBrains Mono, SIL Open Font License 1.1 (`JetBrainsMono-OFL.txt`), for the commands. From the npm
  package `@fontsource/jetbrains-mono` 5.2.8, 22 December 2026. We kept only plain ASCII. Its license holds back no name.
- `../lettering/*.svg`: the pen lines behind Routed Gothic, from `src/vector/` of the same repository and under the same
  license. The headline is drawn from them.
