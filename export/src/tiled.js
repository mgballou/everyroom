// Draws a map with a kit of tiles, as a Tiled map. `toTiled` gives the object that a .tmj file holds.

import { CORNERS, SIDES, chance, jobSpots, pick, squaresOf } from "./map.js";

// Tiled keeps turns and mirrors in the top three bits of a tile's number.
const ACROSS = 0x80000000, DOWN = 0x40000000, DIAGONAL = 0x20000000;
const TURNS = {
  plain: { 0: 0, 90: ACROSS | DIAGONAL, 180: ACROSS | DOWN, 270: DOWN | DIAGONAL },
  mirror: { 0: ACROSS, 90: ACROSS | DOWN | DIAGONAL, 180: DOWN, 270: DIAGONAL },
};

const tileOf = (part) => (typeof part === "number" ? part : part.tile);

function numberOf(part) {
  const turns = part.mirror ? TURNS.mirror : TURNS.plain;
  const bits = turns[part.turn ?? 0];
  if (bits === undefined) throw new Error(`A tile can turn by 0, 90, 180 or 270, not ${part.turn}.`);
  return ((tileOf(part) + 1) | bits) >>> 0;
}

/**
 * Finds the parts for a square by the sides where the other kind of square lies, such as "n" or "es", and then
 * by its corners, such as "corner nw". `missing` names what the kit lacks, and `parts` is then a near one.
 */
function bySides(parts, x, y, isOther) {
  const sides = SIDES.filter((s) => isOther(x + s.dx, y + s.dy)).map((s) => s.letter).join("");
  // A corner counts only if neither side next to it does, since the part for that side covers it.
  const corners = CORNERS.filter((c) => isOther(x + c.dx, y + c.dy) && ![...c.name.slice(7)].some((s) => sides.includes(s)))
    .map((c) => c.name);
  const name = [sides, ...corners].filter(Boolean).join(" and ") || "plain";
  if (parts[name]) return { parts: parts[name] };
  return { missing: name, parts: parts[sides] ?? parts[sides[0]] ?? parts[corners[0]] ?? parts.plain };
}

/** Says the width and height of a PNG. */
export function pngSize(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 24 || view.getUint32(0) !== 0x89504e47) throw new Error("A kit's tile sheet must be a PNG.");
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

const property = (name, value) => ({
  name,
  type: typeof value === "boolean" ? "bool" : typeof value === "number" ? "int" : "string",
  value,
});

/**
 * map: from readMap. kit: a kit file of kind "tiles". sheet: the width and height of its image. image: the path
 * of the image as the map should name it.
 * A kit with a face gets one more row of rock above the map, since the face of the topmost wall needs rock above it.
 * The map's property `rows_above` says so: square (x, y) of the JSON is tile (x, y + rows_above).
 * Gives { tiled, misfits }. A misfit is a square for which the kit has no exact tile, so that a near one is there.
 */
export function toTiled(map, kit, sheet, image = kit.image) {
  const size = kit.tile_size, { width } = map, above = kit.face ? 1 : 0, height = map.height + above;
  const margin = kit.margin ?? 0, spacing = kit.spacing ?? 0;
  const columns = Math.floor((sheet.width - 2 * margin + spacing) / (size + spacing));
  const rows = Math.floor((sheet.height - 2 * margin + spacing) / (size + spacing));
  const misfits = [];
  const layers = { floor: [], walls: [], doorways: [], things: [] };
  for (const name in layers) layers[name] = new Array(width * height).fill(0);

  const put = (layer, x, y, parts) => {
    const part = pick(parts, chance(map.seed, x, y, layer));
    if (!(tileOf(part) < columns * rows)) throw new Error(`The kit names tile ${tileOf(part)}, but its sheet has ${columns * rows}.`);
    layers[layer][(y + above) * width + x] = numberOf(part);
  };

  // A door to the north goes through the bricks above the floor. So for the tiles around it, it counts as wall.
  const isNorthDoor = (x, y) => Boolean(kit.face) && map.doorAt(x, y)?.side === "north";
  const isOpen = (x, y) => map.isFloor(x, y) && !isNorthDoor(x, y);
  // The wall just above the floor shows its face, if the kit has one.
  const isFace = (x, y) => Boolean(kit.face) && !isOpen(x, y) && isOpen(x, y + 1);
  const onMap = (x, y) => x >= 0 && y >= -above && x < width && y < map.height;

  for (let y = -above; y < map.height; y++)
    for (let x = 0; x < width; x++) {
      if (map.isFloor(x, y)) {
        // Edges of floor only add shade, so plain floor will do where the kit has none.
        const isWall = (i, j) => onMap(i, j) && !isOpen(i, j);
        put("floor", x, y, isNorthDoor(x, y) ? kit.floor.plain : bySides(kit.floor, x, y, isWall).parts);
      } else if (isFace(x, y)) {
        const ends = (isOpen(x + 1, y) ? "e" : "") + (isOpen(x - 1, y) ? "w" : "");
        put("walls", x, y, kit.face[ends || "plain"] ?? kit.face.plain);
      } else {
        const found = bySides(kit.rock, x, y, (i, j) => isOpen(i, j) || isFace(i, j) || isNorthDoor(i, j));
        if (found.missing) misfits.push({ x, y, needs: found.missing });
        put("walls", x, y, found.parts);
      }
    }

  for (const door of map.doors) {
    const parts = kit.doors?.[door.side];
    if (!parts) continue;
    const squares = squaresOf(door), last = squares.length - 1;
    squares.forEach(([x, y], i) => {
      const part = last === 0 ? parts.single : i === 0 ? parts.first : i === last ? parts.last : parts.middle;
      put("doorways", x, y, (last > 1 && !parts.middle ? parts.single : part) ?? parts.single);
    });
  }

  const spots = jobSpots(map);
  for (const { job, x, y } of spots) if (kit.things?.[job] !== undefined) put("things", x, y, kit.things[job]);

  // Two importers would make solid boxes of the rooms and doors. Each has its own word for an area one can walk into:
  // the first is for YATI in Godot, and the second for SuperTiled2Unity.
  const AREA = { godot_node_type: "area", "unity:IsTrigger": true };
  let nextId = 1;
  const object = (name, type, square, properties) => ({
    id: nextId++, name, type, rotation: 0, visible: true,
    x: square.x * size, y: (square.y + above) * size, width: square.width * size, height: square.height * size,
    properties: Object.entries(properties).map(([key, value]) => property(key, value)),
  });
  const objects = {
    rooms: map.rooms.map((room) => object(`room ${room.id}`, "room", room, { room: room.id, jobs: room.jobs.join(" "), ...AREA })),
    jobs: spots.map(({ job, room, x, y }) => ({
      ...object(job, job, { x: x + 0.5, y: y + 0.5, width: 0, height: 0 }, { room }), point: true,
    })),
    doors: map.doors.map((door) => object(`door ${door.id}`, "door", door, {
      door: door.id, room: door.room, side: door.side,
      ...(door.leads_to === null ? { leads_outside: true } : { leads_outside: false, leads_to: door.leads_to }),
      ...AREA,
    })),
  };

  // The engine learns what is solid from the tiles: each tile of a wall has a box of its own size.
  const all = (parts) => Object.values(parts ?? {}).flat().map(tileOf);
  const solid = new Set([...all(kit.rock), ...all(kit.face)]);
  const walked = [...all(kit.floor), ...Object.values(kit.doors ?? {}).flatMap(all), ...all(kit.things)];
  const both = walked.find((tile) => solid.has(tile));
  if (both !== undefined) throw new Error(`The kit uses tile ${both} both as wall and as something that one can walk on.`);

  const tiled = {
    type: "map", version: "1.10", tiledversion: "1.10.2", orientation: "orthogonal", renderorder: "right-down",
    infinite: false, compressionlevel: -1, width, height, tilewidth: size, tileheight: size,
    nextlayerid: 8, nextobjectid: nextId,
    properties: [
      property("art", `${kit.name} by ${kit.by}, ${kit.license}`), property("end_room", map.end), property("heading", map.heading),
      property("join", map.join), property("rows_above", above), property("seed", map.seed), property("start_room", map.start),
    ],
    tilesets: [{
      firstgid: 1, name: kit.name, image, imagewidth: sheet.width, imageheight: sheet.height,
      tilewidth: size, tileheight: size, columns, tilecount: columns * rows, margin, spacing,
      tiles: [...solid].sort((a, b) => a - b).map((id) => ({
        id, properties: [property("solid", true)],
        objectgroup: {
          type: "objectgroup", draworder: "index", name: "", opacity: 1, visible: true, x: 0, y: 0,
          objects: [{ id: 1, name: "", type: "", rotation: 0, visible: true, x: 0, y: 0, width: size, height: size }],
        },
      })),
    }],
    layers: [
      ...Object.entries(layers).map(([name, data], i) => ({
        id: i + 1, name, type: "tilelayer", visible: true, opacity: 1, x: 0, y: 0, width, height, data,
      })),
      ...Object.entries(objects).map(([name, list], i) => ({
        id: i + 5, name, type: "objectgroup", draworder: "topdown", visible: true, opacity: 1, x: 0, y: 0, objects: list,
      })),
    ],
  };
  return { tiled, misfits };
}

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const tag = (name, values, inside) => {
  const start = `<${name}${Object.entries(values).map(([k, v]) => ` ${k}="${escape(v)}"`).join("")}`;
  return inside === undefined ? `${start}/>` : `${start}>\n${inside}\n</${name}>`;
};
const propertiesXml = (list) => list?.length
  ? tag("properties", {}, list.map((p) => tag("property", p.type === "string" ? { name: p.name, value: p.value } : p)).join("\n"))
  : "";
const objectXml = ({ id, name, type, x, y, width, height, point, properties }) => {
  const values = { id, ...(name && { name }), ...(type && { type }), x, y, ...(!point && { width, height }) };
  const inside = [propertiesXml(properties), point ? "<point/>" : ""].filter(Boolean).join("\n");
  return tag("object", values, inside || undefined);
};

/** Writes the same map in Tiled's older XML form, .tmx, which some importers need. */
export function toTmx(tiled) {
  const { version, tiledversion, orientation, renderorder, width, height, tilewidth, tileheight, nextlayerid, nextobjectid } = tiled;
  const tilesets = tiled.tilesets.map((t) => tag("tileset", {
    firstgid: t.firstgid, name: t.name, tilewidth: t.tilewidth, tileheight: t.tileheight, spacing: t.spacing, margin: t.margin,
    tilecount: t.tilecount, columns: t.columns,
  }, [
    tag("image", { source: t.image, width: t.imagewidth, height: t.imageheight }),
    ...t.tiles.map((tile) => tag("tile", { id: tile.id },
      `${propertiesXml(tile.properties)}\n${tag("objectgroup", { draworder: "index" }, tile.objectgroup.objects.map(objectXml).join("\n"))}`)),
  ].join("\n")));
  const layers = tiled.layers.map((layer) => {
    if (layer.type === "objectgroup") return tag("objectgroup", { id: layer.id, name: layer.name }, layer.objects.map(objectXml).join("\n"));
    const lines = Array.from({ length: height }, (_, y) => layer.data.slice(y * width, (y + 1) * width).join(","));
    return tag("layer", { id: layer.id, name: layer.name, width, height }, tag("data", { encoding: "csv" }, lines.join(",\n")));
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n${tag("map", {
    version, tiledversion, orientation, renderorder, width, height, tilewidth, tileheight, infinite: 0, nextlayerid, nextobjectid,
  }, [propertiesXml(tiled.properties), ...tilesets, ...layers].join("\n"))}\n`;
}
