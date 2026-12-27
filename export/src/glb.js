// Reads glTF pieces, and puts copies of them into one .glb. Each mesh, material and image is stored once.

const GLTF = 0x46546c67, JSON_PART = 0x4e4f534a, DATA_PART = 0x004e4942, VERTICES = 34962, TRIANGLES = 34963;

/** Reads a .glb or .gltf. `read(path)` gives the bytes of the files that it names. */
export async function readPiece(path, read) {
  const bytes = await read(path);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let json, data;
  if (bytes.length > 12 && view.getUint32(0, true) === GLTF) {
    for (let at = 12; at < bytes.length; ) {
      const length = view.getUint32(at, true), kind = view.getUint32(at + 4, true);
      const part = bytes.subarray(at + 8, at + 8 + length);
      if (kind === JSON_PART) json = JSON.parse(new TextDecoder().decode(part));
      if (kind === DATA_PART) data = part;
      at += 8 + length;
    }
  } else json = JSON.parse(new TextDecoder().decode(bytes));

  const named = (uri) => {
    if (uri.startsWith("data:")) return Uint8Array.from(atob(uri.slice(uri.indexOf(",") + 1)), (c) => c.charCodeAt(0));
    return read(path.slice(0, path.lastIndexOf("/") + 1) + decodeURIComponent(uri));
  };
  const buffers = await Promise.all((json.buffers ?? []).map((b) => (b.uri ? named(b.uri) : data)));
  const viewBytes = (i) => {
    const { buffer, byteOffset = 0, byteLength } = json.bufferViews[i];
    return buffers[buffer].subarray(byteOffset, byteOffset + byteLength);
  };
  const images = await Promise.all((json.images ?? []).map(async (image) => ({
    ...image, bytes: image.uri ? await named(image.uri) : viewBytes(image.bufferView),
  })));
  const needs = (json.extensionsRequired ?? []).filter((name) => name !== "KHR_texture_transform");
  if (needs.length) throw new Error(`${path} needs ${needs.join(", ")}, which this exporter can't copy. Save it without compression.`);
  /** The numbers of an accessor, one list for each corner or index. */
  const numbers = (i) => {
    const { bufferView, byteOffset = 0, count, type, componentType } = json.accessors[i], bytes = viewBytes(bufferView);
    const wide = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type], stride = json.bufferViews[bufferView].byteStride;
    const [size, get] = { 5120: [1, "getInt8"], 5121: [1, "getUint8"], 5122: [2, "getInt16"], 5123: [2, "getUint16"], 5125: [4, "getUint32"], 5126: [4, "getFloat32"] }[componentType];
    const view = new DataView(bytes.buffer, bytes.byteOffset + byteOffset);
    return Array.from({ length: count }, (_, n) => Array.from({ length: wide }, (_, k) => view[get](n * (stride ?? wide * size) + k * size, true)));
  };
  return { path, json, images, viewBytes, numbers };
}

function hash(bytes) {
  let h = 2166136261;
  for (const b of bytes) h = Math.imul(h ^ b, 16777619);
  return `${bytes.length}:${h >>> 0}`;
}

/** A color such as "#6f9a3c" as glTF wants it: how much light it gives back, from 0 to 1. */
function linear(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error(`A color must look like #6f9a3c, not ${color}.`);
  return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
    .map((v) => +(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).toFixed(5));
}

export class Glb {
  json = {
    asset: { version: "2.0", generator: "everyroom" }, scene: 0, scenes: [{ nodes: [] }],
    nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }],
    materials: [], textures: [], images: [], samplers: [],
  };
  #chunks = [];
  #length = 0;
  #seen = new Map();
  #used = new Set();

  /**
   * matte: write every material as not metal. Some kits leave that out, and glTF then takes them for bare metal.
   * colors: gives a material, by its name, a color of our own, as on a web page: { grass: "#6f9a3c" }.
   */
  constructor({ matte = false, colors = {} } = {}) { this.matte = matte; this.colors = colors; }

  /** Adds a node under `parent`, or at the top, and gives its number. */
  node(node, parent) {
    const i = this.json.nodes.push(node) - 1;
    if (parent === undefined) this.json.scenes[0].nodes.push(i);
    else (this.json.nodes[parent].children ??= []).push(i);
    return i;
  }

  /** Puts a copy of a piece under `parent`. It leaves out the nodes whose names are in `without`. */
  place(piece, node, parent, without = []) {
    const { json } = piece;
    const tops = json.scenes[json.scene ?? 0].nodes;
    const only = tops.length === 1 ? json.nodes[tops[0]] : undefined;
    const moved = only && (only.translation || only.rotation || only.scale || only.matrix);
    const inner = (i, under) => {
      const { name, mesh, children = [], translation, rotation, scale, matrix } = json.nodes[i];
      if (without.includes(name)) return;
      const shape = { translation, rotation, scale, matrix, mesh: this.#mesh(piece, mesh) };
      const at = this.node({ name, ...Object.fromEntries(Object.entries(shape).filter(([, v]) => v !== undefined)) }, under);
      for (const child of children) inner(child, at);
    };
    if (only && !moved) {
      const at = this.node(only.mesh === undefined ? node : { ...node, mesh: this.#mesh(piece, only.mesh) }, parent);
      for (const child of only.children ?? []) inner(child, at);
      return at;
    }
    const at = this.node(node, parent);
    for (const top of tops) inner(top, at);
    return at;
  }

  #once(key, make) {
    if (!this.#seen.has(key)) this.#seen.set(key, make());
    return this.#seen.get(key);
  }

  #bytes(bytes, more = {}) {
    while (this.#length % 4) { this.#chunks.push(new Uint8Array(1)); this.#length++; }
    const view = { buffer: 0, byteOffset: this.#length, byteLength: bytes.length, ...more };
    this.#chunks.push(bytes);
    this.#length += bytes.length;
    return this.json.bufferViews.push(view) - 1;
  }

  #accessor(piece, i, target) {
    return this.#once(`accessor ${piece.path} ${i}`, () => {
      const { bufferView, sparse, ...accessor } = piece.json.accessors[i];
      if (sparse) throw new Error(`${piece.path} has sparse data, which this exporter can't copy.`);
      const { byteStride } = piece.json.bufferViews[bufferView];
      const view = this.#once(`view ${piece.path} ${bufferView}`, () =>
        this.#bytes(piece.viewBytes(bufferView), { ...(byteStride && { byteStride }), target }));
      return this.json.accessors.push({ bufferView: view, ...accessor }) - 1;
    });
  }

  #mesh(piece, i) {
    if (i === undefined) return undefined;
    return this.#once(`mesh ${piece.path} ${i}`, () => {
      const { name, primitives } = piece.json.meshes[i];
      return this.json.meshes.push({
        name: name ?? piece.path,
        primitives: primitives.map(({ attributes, indices, material, mode }) => {
          const bumpy = material !== undefined && piece.json.materials[material].normalTexture;
          const kept = Object.entries(attributes).filter(([name]) => name !== "TANGENT" || bumpy);
          return {
            attributes: Object.fromEntries(kept.map(([name, a]) => [name, this.#accessor(piece, a, VERTICES)])),
            ...(indices !== undefined && { indices: this.#accessor(piece, indices, TRIANGLES) }),
            ...(material !== undefined && { material: this.#material(piece, material, this.#twoFaced(piece, attributes.POSITION, indices, mode)) }),
            ...(mode !== undefined && { mode }),
          };
        }),
      }) - 1;
    });
  }

  /**
   * Whether a mesh has two faces with the same corners, one for each side. Some kits have such meshes and also ask for each
   * face to show from both sides. Then the two lie in one place, and flicker.
   */
  #twoFaced(piece, position, indices, mode = 4) {
    if (indices === undefined || mode !== 4 || piece.json.accessors[position].sparse) return false;
    const spots = piece.numbers(position).map((spot) => spot.map((v) => v.toFixed(4)).join()), index = piece.numbers(indices).flat(), seen = new Set();
    for (let i = 0; i < index.length; i += 3) {
      const face = [spots[index[i]], spots[index[i + 1]], spots[index[i + 2]]].sort();
      if (face[0] === face[1] || face[1] === face[2]) continue;
      const key = face.join(" ");
      if (seen.has(key)) return true;
      seen.add(key);
    }
    return false;
  }

  #material(piece, i, oneSided) {
    const copy = structuredClone(piece.json.materials[i]);
    if (oneSided) delete copy.doubleSided;
    const fix = (value) => {
      if (!value || typeof value !== "object") return;
      for (const [key, inner] of Object.entries(value)) {
        if (/Texture$/.test(key) && typeof inner?.index === "number") inner.index = this.#texture(piece, inner.index);
        if (key === "extensions") for (const name of Object.keys(inner)) this.#used.add(name);
        fix(inner);
      }
    };
    fix(copy);
    if (this.matte) copy.pbrMetallicRoughness = { ...copy.pbrMetallicRoughness, metallicFactor: 0 };
    const color = Object.hasOwn(this.colors, copy.name ?? "") && this.colors[copy.name];
    if (color) copy.pbrMetallicRoughness = { ...copy.pbrMetallicRoughness, baseColorFactor: [...linear(color), 1] };
    return this.#same("materials", copy);
  }

  #texture(piece, i) {
    const { source, sampler } = piece.json.textures[i];
    const image = piece.images[source];
    const type = image.mimeType ?? (image.bytes[0] === 0x89 ? "image/png" : "image/jpeg");
    const copy = this.#once(`image ${hash(image.bytes)}`, () =>
      this.json.images.push({ name: image.name ?? "art", mimeType: type, bufferView: this.#bytes(image.bytes) }) - 1);
    return this.#same("textures", {
      source: copy, ...(sampler !== undefined && { sampler: this.#same("samplers", piece.json.samplers[sampler]) }),
    });
  }

  #same(list, value) {
    return this.#once(`${list} ${JSON.stringify(value)}`, () => this.json[list].push(value) - 1);
  }

  /** The finished .glb. */
  bytes() {
    const json = { ...this.json, buffers: [{ byteLength: this.#length }] };
    if (this.#used.size) json.extensionsUsed = [...this.#used];
    for (const key of Object.keys(json)) if (Array.isArray(json[key]) && json[key].length === 0) delete json[key];
    const text = new TextEncoder().encode(JSON.stringify(json));
    const pad = (n) => (4 - (n % 4)) % 4;
    const textLength = text.length + pad(text.length), dataLength = this.#length + pad(this.#length);
    const out = new Uint8Array(12 + 8 + textLength + 8 + dataLength);
    const view = new DataView(out.buffer);
    [GLTF, 2, out.length, textLength, JSON_PART].forEach((n, i) => view.setUint32(i * 4, n, true));
    out.fill(0x20, 20, 20 + textLength);
    out.set(text, 20);
    let at = 20 + textLength;
    view.setUint32(at, dataLength, true);
    view.setUint32(at + 4, DATA_PART, true);
    at += 8;
    for (const chunk of this.#chunks) { out.set(chunk, at); at += chunk.length; }
    return out;
  }
}
