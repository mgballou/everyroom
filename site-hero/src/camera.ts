import type { Camera, Group, InstancedMesh, Mesh, WebGLRenderer } from "three";
import type { Facts } from "./floor.ts";
import type { Walker } from "./travel.ts";

type View = { mx: number; my: number; far: number; sr: number; st: number; place: { s: number; x: number; y: number } };
type Frame = { renderer: WebGLRenderer; camera: Camera; paper: Mesh; group: Group; ribbons: Mesh[] };
export type Rect = { left: number; top: number; width: number; height: number };
export type Pose = { x: number; y: number; yaw: number };
/** How the walk opens. `rect` is the picture that it grows out of, and shrinks back into. */
export type Way = { rect?: () => Rect; pose?: Pose };
export type Visit = {
  facts: Facts; built: Set<number>; shown: number; view: View;
  way?: Way;
  model: {
    inside?: boolean;
    draw(view: View, box: { left: number; top: number; width: number; height: number },
      ratio: number, from: number, to: number, progress: number, frame: (scene: Frame) => void): void;
  };
};

export function cameraFor({ view, model }: Visit, walker: Walker) {
  const originals = new Map<InstancedMesh, Float32Array>();
  let active = -1, current: Frame | undefined;
  const lines = new Map<Mesh, Float32Array>();
  let lastX = Infinity, lastY = Infinity, lastYaw = 0;
  // How sharp the walk is drawn. If frames keep coming late it gets coarser, a step at a time, and never goes back up, so
  // that the pace stays even. A phone that saves power draws 30 a second whatever it is given, so if a step doesn't help, no more follow.
  let sharp = 1.5, gaps: number[] = [], before = Infinity, fixed = false;
  function pace(dt: number) {
    if (fixed || sharp === 1 || dt <= 0 || dt > .1 || gaps.push(dt) < 40) return;
    const middle = gaps.sort((a,b) => a-b)[20];
    gaps = [];
    if (middle < .0205) return;
    if (middle > before*.87) { fixed = true; return; }
    before = middle;
    sharp = Math.max(1, sharp-.25);
  }
  const restore = () => {
    for (const [mesh, original] of originals) {
      mesh.count = original.length/16;
      mesh.instanceMatrix.array.set(original);
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.needsUpdate = true;
    }
    originals.clear();
    if (!current) return;
    current.renderer.shadowMap.autoUpdate = true;
    for (const mesh of current.ribbons) {
      mesh.visible = true;
      const vertices = mesh.geometry.getAttribute("position"), saved = lines.get(mesh);
      if (saved) { vertices.array.set(saved); vertices.needsUpdate = true; }
    }
    lines.clear();
    current.paper.visible = true;
  };

  // Narrow each rectangular run equally on all sides. Leave the centreline and joins in place.
  function narrow(mesh: Mesh, width: number) {
    if (lines.has(mesh)) return;
    const vertices = mesh.geometry.getAttribute("position"), xyz = new Float32Array(vertices.array);
    lines.set(mesh, xyz);
    for (let n=0; n<xyz.length; n+=12) {
      const inset = (Math.min(xyz[n+3]-xyz[n],xyz[n+8]-xyz[n+2])-width)/2;
      for (let i=0; i<4; i++) {
        vertices.setXYZ(n/3+i, xyz[n+3*i]+(i===0 || i===3 ? inset : -inset),
          xyz[n+3*i+1]-.042, xyz[n+3*i+2]+(i<2 ? inset : -inset));
      }
    }
    vertices.needsUpdate = true;
  }

  /** Shows only the pieces that the walker may see, so that a phone draws a part of the map. The first picture of a kit has them all, for its shadows. */
  function dress(frame: Frame, changed: boolean, lens?: number) {
    const { renderer, group, ribbons, paper } = frame;
    paper.visible = ribbons[0].visible = ribbons[1].visible = false;
    narrow(ribbons[2],.087);
    narrow(ribbons[3],.061);
    // The shadows stay as they were drawn for this kit. To turn them off would build every shader again.
    renderer.shadowMap.autoUpdate = changed;
    const turn = Math.abs(Math.atan2(Math.sin(walker.yaw-lastYaw), Math.cos(walker.yaw-lastYaw)));
    if (!changed && Math.hypot(walker.x-lastX, walker.y-lastY) < .09 && turn < .1) return;
    lastX = changed ? Infinity : walker.x;
    lastY = walker.y;
    lastYaw = walker.yaw;
    const ahead = !changed && lens ? Math.atan(innerWidth/2/lens)+.2 : undefined;
    for (const child of group.children) {
      const mesh = child as InstancedMesh;
      const kind = mesh.userData.kind;
      if (!kind) continue;
      const loose = kind === "p" || kind === "j", ball = mesh.geometry.boundingSphere ?? (mesh.geometry.computeBoundingSphere(), mesh.geometry.boundingSphere!);
      const reach = ball.radius+ball.center.length();
      if (!originals.has(mesh)) originals.set(mesh, new Float32Array(mesh.instanceMatrix.array));
      const source = originals.get(mesh)!;
      let count = 0;
      for (let i=0; i<source.length; i+=16) {
        const dx = source[i+12]-walker.x, dy = source[i+14]-walker.y, distance = dx*dx+dy*dy;
        if (loose && distance < .72) continue;
        if (ahead !== undefined) {
          // A ball round the piece, however it is scaled.
          const size = reach*Math.sqrt(Math.max(source[i]**2+source[i+1]**2+source[i+2]**2, source[i+4]**2+source[i+5]**2+source[i+6]**2, source[i+8]**2+source[i+9]**2+source[i+10]**2))+.2;
          if (distance > size*size) {
            const off = Math.atan2(dx,-dy)-walker.yaw;
            if (Math.abs(Math.atan2(Math.sin(off),Math.cos(off))) > ahead+Math.asin(size/Math.sqrt(distance))) continue;
          }
        }
        for (let j=0; j<16; j++) mesh.instanceMatrix.array[count*16+j] = source[i+j];
        count++;
      }
      mesh.count = count;
      mesh.instanceMatrix.clearUpdateRanges();
      if (count) mesh.instanceMatrix.addUpdateRange(0,count*16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** The camera is .78 squares up and looks a little down. */
  function project(camera: Camera, width: number, height: number, rect: Rect = { left: 0, top: 0, width, height }, lens = Math.max(rect.height*.64,rect.width*.49)) {
    const s = Math.sin(walker.yaw), c = Math.cos(walker.yaw), up = Math.sin(.19), along = Math.cos(.19);
    const cx = (2*rect.left+rect.width)/width-1, cy = 1-(2*rect.top+rect.height)/height;
    const near = .035, end = view.far*2;
    camera.projectionMatrix.set(2*lens/width,0,-cx,0, 0,2*lens/height,-cy,0, 0,0,(end+near)/(near-end),2*end*near/(near-end), 0,0,-1,0);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.matrixWorld.set(c, s*up, -s*along, walker.x, 0, along, up, .78, s, -c*up, c*along, walker.y, 0,0,0,1);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  }

  return {
    restore,
    /** Draws what the walker sees into the top left corner of a canvas `box` large, and leaves the rest alone. */
    glimpse(kit: number, width: number, height: number, box: Rect, ratio: number, fresh: boolean, lens: number) {
      if (active !== kit) { restore(); active = kit; }
      model.draw(view, box, ratio, kit, kit, 1, frame => {
        current = frame;
        dress(frame, fresh);
        frame.renderer.setScissor(0, box.height-height, width, height);
        frame.renderer.setScissorTest(true);
        project(frame.camera, box.width, box.height, { left: 0, top: 0, width, height }, lens);
      });
      current?.renderer.setScissorTest(false);
    },
    /** `rect` is the part of the screen that it fills while it grows out of its picture. */
    draw(kit: number, dt: number, rect?: Rect) {
      if (!rect) pace(dt);
      const changed = active !== kit;
      if (changed) { restore(); active = kit; }
      const width = innerWidth, height = innerHeight;
      const ratio = Math.min(devicePixelRatio, sharp);
      model.draw(view, {left:0, top:0, width, height}, ratio, kit, kit, 1, frame => {
        current = frame;
        dress(frame, changed, rect ? undefined : Math.max(height*.64,width*.49));
        project(frame.camera,width,height,rect);
      });
    },
  };
}
