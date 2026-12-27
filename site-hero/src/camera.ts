import type { Camera, Group, InstancedMesh, Mesh, WebGLRenderer } from "three";
import type { Facts } from "./floor.ts";
import type { Walker } from "./travel.ts";

type View = { mx: number; my: number; far: number; sr: number; st: number; place: { s: number; x: number; y: number } };
type Frame = { renderer: WebGLRenderer; camera: Camera; paper: Mesh; group: Group; ribbons: Mesh[] };
export type Rect = { left: number; top: number; width: number; height: number };
export type Pose = { x: number; y: number; yaw: number };
/** A finger that is already down: where it began, and where it is. */
export type Drag = { id: number; x: number; y: number; at: number; to: number };
/** How the walk opens. `rect` is the picture that it grows out of. Without one the camera flies down from the map. */
export type Way = { rect?: () => Rect; pose?: Pose; thumb?: () => Drag | undefined };
export type Visit = {
  facts: Facts; built: Set<number>; shown: number; view: View;
  /** The view to fly back to, if it isn't the one that the walk began from. */
  home?: View; way?: Way;
  model: {
    inside?: boolean;
    draw(view: View, box: { left: number; top: number; width: number; height: number },
      ratio: number, from: number, to: number, progress: number, frame: (scene: Frame) => void): void;
  };
};

const mix = (a: number, b: number, k: number) => a + (b-a)*k;
const smooth = (t: number) => t*t*(3-2*t);

// The plan and the walk use one camera. Move over the room before dipping below the walls.
export function cameraFor({ view, home, model }: Visit, walker: Walker, offset: number) {
  const originals = new Map<InstancedMesh, Float32Array>();
  let active = -1, current: Frame | undefined;
  const lines = new Map<Mesh, Float32Array>();
  let lastX = Infinity, lastY = Infinity, lastDetail = -1;
  let detail = innerWidth < 860 ? 1 : 2, slow = 0;
  const restore = () => {
    for (const [mesh, original] of originals) {
      mesh.count = original.length/16;
      mesh.instanceMatrix.array.set(original);
      mesh.instanceMatrix.needsUpdate = true;
    }
    originals.clear();
    if (!current) return;
    current.renderer.shadowMap.autoUpdate = true;
    current.renderer.shadowMap.enabled = true;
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

  function dress(frame: Frame, changed: boolean, progress: number) {
    const { renderer, group, ribbons, paper } = frame;
    paper.visible = progress < .35;
    ribbons[0].visible = ribbons[1].visible = progress < .42;
    if (progress >= .42) {
      narrow(ribbons[2],.087);
      narrow(ribbons[3],.061);
    }
    renderer.shadowMap.enabled = detail === 2;
    renderer.shadowMap.autoUpdate = changed;
    if (!changed && lastDetail === detail && Math.hypot(walker.x-lastX, walker.y-lastY) < .09) return;
    if (progress > .65) {
      lastX = walker.x;
      lastY = walker.y;
      lastDetail = detail;
    }
    for (const child of group.children) {
      const mesh = child as InstancedMesh;
      const kind = mesh.userData.kind;
      if (kind !== "p" && kind !== "j") continue;
      if (!originals.has(mesh)) originals.set(mesh, new Float32Array(mesh.instanceMatrix.array));
      const source = originals.get(mesh)!;
      let count = 0;
      for (let i=0; i<source.length; i+=16) {
        const dx = walker.x-source[i+12], dy = walker.y-source[i+14], distance = dx*dx+dy*dy;
        if (progress > .65 && (distance < .72 || (detail < 2 && distance > (detail ? 100 : 25)))) continue;
        for (let j=0; j<16; j++) mesh.instanceMatrix.array[count*16+j] = source[i+j];
        count++;
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function project(camera: Camera, width: number, height: number, progress: number, rect: Rect = { left: 0, top: 0, width, height }, lens = Math.max(rect.height*.64,rect.width*.49)) {
    const { far, place, mx, my } = view;
    const t = smooth(progress), centre = smooth(Math.min(1,progress*1.7));
    const start = Math.asin(view.sr), turn = walker.yaw-start;
    const yaw = start + Math.atan2(Math.sin(turn),Math.cos(turn))*t;
    const pitch = mix(Math.asin(view.st), .19, smooth(Math.max(0,(progress-.38)/.62)));
    const s = Math.sin(yaw), c = Math.cos(yaw), up = Math.sin(pitch), along = Math.cos(pitch);
    const distance = (far+1)**(1-t)-1;
    const retreat = distance*along*smooth(Math.max(0,1-progress/.67));
    const x = mix(mx,walker.x,centre)-s*retreat;
    const y = mix(my,walker.y,centre)+c*retreat;
    const h = distance*up + .78*t;
    const focal = mix(place.s*far, lens, t);
    const cx = mix(2*place.x/width-1, (2*rect.left+rect.width)/width-1, centre);
    const cy = mix(1-2*(place.y+offset)/height, 1-(2*rect.top+rect.height)/height, centre);
    const near = .035, end = far*2;
    camera.projectionMatrix.set(2*focal/width,0,-cx,0, 0,2*focal/height,-cy,0, 0,0,(end+near)/(near-end),2*end*near/(near-end), 0,0,-1,0);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.matrixWorld.set(c, s*up, -s*along, x, 0, along, up, h, s, -c*up, c*along, y, 0,0,0,1);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  }

  return {
    restore,
    /** From here on the camera flies to where the map stands now. */
    turnBack() { view = home ?? view; },
    /** Draws what the walker sees into the top left corner of a canvas `box` large, and leaves the rest alone. */
    glimpse(kit: number, width: number, height: number, box: Rect, ratio: number, fresh: boolean, lens: number) {
      if (active !== kit) { restore(); active = kit; }
      model.draw(view, box, ratio, kit, kit, 1, frame => {
        current = frame;
        dress(frame, fresh, 1);
        // The map's own shadows and shaders serve here too, so that nothing is built twice.
        frame.renderer.shadowMap.enabled = true;
        frame.renderer.shadowMap.autoUpdate = fresh;
        frame.renderer.setScissor(0, box.height-height, width, height);
        frame.renderer.setScissorTest(true);
        project(frame.camera, box.width, box.height, 1, { left: 0, top: 0, width, height }, lens);
      });
      current?.renderer.setScissorTest(false);
    },
    draw(kit: number, progress: number, dt: number, rect?: Rect) {
      if (dt > .042 && ++slow >= 5 && detail > 0) { detail--; slow = 0; }
      const changed = active !== kit;
      if (changed) { restore(); active = kit; }
      const width = innerWidth, height = innerHeight;
      const ratio = Math.min(devicePixelRatio, detail === 2 ? 1.5 : detail ? 1.25 : 1);
      model.draw(view, {left:0, top:0, width, height}, ratio, kit, kit, 1, frame => {
        current = frame;
        dress(frame, changed, progress);
        project(frame.camera,width,height,progress,rect);
      });
    },
  };
}
