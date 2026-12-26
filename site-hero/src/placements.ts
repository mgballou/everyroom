// Unproved. The exporter decides where each piece goes. The browser only needs
// its already packed meshes and local transforms, never the source GLBs.
import { placeMap } from "../../export/src/gltf.js";
import type { Floor } from "./floor.ts";

type Node = { name: string; translation?: number[]; rotation?: number[]; scale?: number[] };
type Piece = { file: string; leave_out?: string[] };
type Template = { n: number; local: number[] };
export type Catalog = { kit: object; templates: Record<string, Template[]> };
type Parent = { group: string; at: number[] };

export const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function times(a: number[], b: number[]): number[] {
  const out: number[] = Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++)
    out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

export function matrixOf({ translation: [x, y, z] = [0, 0, 0], rotation: [a, b, c, w] = [0, 0, 0, 1], scale: [i, j, k] = [1, 1, 1] }: Node) {
  return [
    (1 - 2 * (b * b + c * c)) * i, 2 * (a * b + c * w) * i, 2 * (a * c - b * w) * i, 0,
    2 * (a * b - c * w) * j, (1 - 2 * (a * a + c * c)) * j, 2 * (b * c + a * w) * j, 0,
    2 * (a * c + b * w) * k, 2 * (b * c - a * w) * k, (1 - 2 * (a * a + b * b)) * k, 0, x, y, z, 1,
  ];
}

export const keyOf = ({file, leave_out}: Piece) => [file, ...leave_out ?? []].join("|");

export function placements(map: Floor, {kit, templates}: Catalog) {
  const places: [number, string, ...number[]][] = [];
  placeMap(map, kit, {
    node(node: Node, parent?: Parent): Parent {
      return { group: parent ? parent.group || node.name[0] : "", at: times(parent?.at ?? identity, matrixOf(node)) };
    },
    place(piece: Piece, node: Node, parent: Parent) {
      const world = times(parent.at, matrixOf(node));
      for (const { n, local } of templates[keyOf(piece)]) {
        const at = times(world, local);
        places.push([n, parent.group, ...at.filter((_, i) => i % 4 !== 3).map(v => +v.toFixed(3))]);
      }
    },
  });
  return places;
}
