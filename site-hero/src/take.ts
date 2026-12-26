// The same two small tile sheets the preview uses. Load the writer only on demand.
import { exportMap, zip } from "../../export/src/index.js";
export async function tiled(map: string, caves: boolean) {
  const path = "kit/" + (caves ? "kenney-caves" : "tiny-dungeon");
  const get = async (extension: string) => {
    const file = await fetch(path + extension);
    if (!file.ok) throw new Error(file.statusText);
    return file;
  };
  const kit = await (await get(".json")).json();
  const read = async () => new Uint8Array(await (await get(".png")).arrayBuffer());
  const { files } = await exportMap({ map, kit, read, format: "tmj" });
  return new Blob([new Uint8Array(zip(files))], { type: "application/zip" });
}
