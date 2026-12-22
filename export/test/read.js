// Slow and simple readers for the tests. They share no code with the exporters.

/** The squares of a Tiled map's layer that have a tile, as rows of text: `mark` where there is one, `other` elsewhere. */
export function rowsOf(tiled, name, mark, other) {
  const above = tiled.properties.find((p) => p.name === "rows_above").value;
  const { data } = tiled.layers.find((l) => l.name === name);
  const rows = [];
  for (let y = above; y < tiled.height; y++)
    rows.push(data.slice(y * tiled.width, (y + 1) * tiled.width).map((n) => (n ? mark : other)).join(""));
  return rows;
}

/** The box, in meters on the map, that each mesh of a .glb fills: a list of { group, lo, hi }. */
export function boxesOf(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + view.getUint32(12, true))));
  const boxes = [];
  const move = ({ translation: [tx, ty, tz] = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale: s = [1, 1, 1] }, p) => {
    const [a, b, c] = p.map((v, i) => v * s[i]);
    const [u, v, n] = [2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)];
    return [a + w * u + y * n - z * v + tx, b + w * v + z * u - x * n + ty, c + w * n + x * v - y * u + tz];
  };
  const visit = (i, chain, group) => {
    const node = gltf.nodes[i], path = [node, ...chain];
    if (chain.length === 1) group = node.name;
    if (node.mesh !== undefined)
      for (const { attributes } of gltf.meshes[node.mesh].primitives) {
        const { min, max } = gltf.accessors[attributes.POSITION], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
        for (let k = 0; k < 8; k++) {
          const p = path.reduce((q, n) => move(n, q), [0, 1, 2].map((d) => ((k >> d) & 1 ? max : min)[d]));
          p.forEach((v, d) => { lo[d] = Math.min(lo[d], v); hi[d] = Math.max(hi[d], v); });
        }
        boxes.push({ group, name: node.name, lo, hi });
      }
    for (const child of node.children ?? []) visit(child, path, group);
  };
  for (const top of gltf.scenes[0].nodes) visit(top, [], undefined);
  return { gltf, boxes };
}
