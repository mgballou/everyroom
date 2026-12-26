// Put every variant in a kit into the pack once, including rare job pieces.
import { Glb, readPiece } from "../export/src/glb.js";
import { keyOf } from "./src/placements.ts";

type Part = Parameters<typeof keyOf>[0];
export async function catalog(kit: { matte?: boolean; colors?: object }, read: (path: string) => Promise<Uint8Array>) {
  const glb = new Glb({ matte: kit.matte, colors: kit.colors });
  const root = glb.node({name: "catalog"}, undefined);
  const variants = new Map<string, Part>();
  function collect(value: unknown) {
    if (!value || typeof value !== "object") return;
    if ("file" in value && typeof value.file === "string") {
      const part = value as Part;
      variants.set(keyOf(part), part);
    } else Object.values(value).forEach(collect);
  }
  collect(kit);
  for (const [name, part] of variants)
    glb.place(await readPiece(part.file, read), {name}, root, part.leave_out);
  return glb.bytes();
}
