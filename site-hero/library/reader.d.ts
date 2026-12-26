/** A room size on offer: a name, and the order's `room_width` and `room_height`. */
export interface Size {
    name: string;
    room_width: [number, number];
    room_height: [number, number];
}
/** The orders that the library holds: every mix of these, with the `fixed` lines in each. */
export interface Grid {
    path: number[];
    sides: number[];
    loops: number[];
    sizes: Size[];
    hallway: number[];
    seeds: number[];
    fixed: string[];
    /** Lines that only orders with that many loops have, after the fixed ones. */
    by_loops?: Record<string, string[]>;
}
/** index.json. `made` is base64 with one byte for each order, in `orderIndex` order: bit i is set if seeds[i] has a map. */
export interface Index extends Grid {
    version: 1;
    made: string;
}
/** One order without its seed. */
export interface Shape {
    path: number;
    sides: number;
    loops: number;
    size: string;
    hallway: number;
}
export interface Ask extends Shape {
    seed: number;
}
/** What a map's text holds that its packed bytes don't, since the order says it. */
export interface Meta {
    seed: number;
    join: string;
    heading: string;
    ending: string;
}
/** Gets one file of the library by its name, such as `index.json` or `maps/p3-s0-small.bin`. */
export type Read = (name: string) => Promise<Uint8Array>;
export interface Library {
    grid: Grid;
    /** Whether the order gave a map. */
    has(ask: Ask): boolean;
    /** The order's text, as build_layout read it. */
    order(ask: Ask): string;
    /** What build_layout printed for that order: the map's JSON, or `null\n` where it found none. */
    map(ask: Ask): Promise<string>;
}
export declare const SIDES: string[];
/** Where an order stands among all of them: by path, then sides, size, loops and hallway width. */
export declare function orderIndex(grid: Grid, { path, sides, size, loops, hallway }: Shape): number;
export declare function orderText(grid: Grid, ask: Ask): string;
/** The file that holds an order's map, and the order's place in it. */
export declare function chunkOf(grid: Grid, ask: Ask): {
    name: string;
    slot: number;
};
/** The text of one map from its packed bytes. */
export declare function decodeMap(bytes: Uint8Array, { seed, join, heading, ending }: Meta): string;
/** Opens the library. It reads index.json now, and each file of maps the first time that one of its maps is asked for. */
export declare function openLibrary(read: Read): Promise<Library>;
