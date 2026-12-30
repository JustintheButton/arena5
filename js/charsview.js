// The gadgets of a characters game, drawn from the snapshot's `chars.gadgets` (chars.js gadgetsToDraw): a marker (a
// small diamond), balls (arc flash, scan orb, slow orb), ground circles at their radius (heal area, patch) and a box
// (wall piece, darker as its hit points fall). Team colours on all of them. Task K6: the preview ghost of a held placed
// ability (chars.js previewGhost, from the server's preview: the core's own rule), green when it would be taken, red
// when refused.
import * as THREE from "../vendor/three.module.js";
import { GADGET_TINT, charsOf, gadgetsToDraw, wearShade } from "./chars.js";

const MAX_GADGET_MESHES = 32; // the core's gadget pool
export const GHOST_OK = 0x3ddc84; // a preview that would be taken
export const GHOST_REFUSED = 0xff4d4d; // one that would be refused

function mix(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

export class CharsView {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.visible = false;
    scene.add(this.root);
    this.chars = null;
    this.colors = [0xffffff, 0xffffff];
    this.cells = Array.from({ length: MAX_GADGET_MESHES }, () => ({ type: null, mesh: null }));
    this.state = { gadgets: [] };
    this.ghost = { key: null, mesh: null }; // task K6: the preview ghost (one at a time)
    this.previewState = null;
  }

  /** A new game: the hello's chars (null: nothing is ever drawn) and the team colours (by team, 0xRRGGBB). */
  setup(hello, colors = this.colors) {
    this.chars = charsOf(hello);
    this.colors = colors;
    this.root.visible = this.chars !== null;
    for (const cell of this.cells) this.clear(cell);
    this.state = { gadgets: [] };
    this.updatePreview(null);
  }

  /**
   * Task K6: draws the ghost of a held placed ability where it would land (chars.js previewGhost), or hides it (null):
   * a box for a wall piece at its snapped orientation, a ground disc at its radius for the others; green when the core
   * would take the press, red when it would refuse it.
   */
  updatePreview(ghost) {
    const key = ghost ? `${ghost.shape}|${ghost.radius ?? ""}|${ghost.box ? ghost.box.size.join(",") : ""}` : null;
    if (key !== this.ghost.key) {
      this.clear(this.ghost);
      this.ghost.key = key;
      if (ghost) {
        this.ghost.mesh = this.buildGhost(ghost);
        this.root.add(this.ghost.mesh);
      }
    }
    this.previewState = ghost ? { type: ghost.type, shape: ghost.shape, ok: ghost.ok, pos: [...ghost.pos], radius: ghost.radius ?? null, box: ghost.box ?? null } : null;
    if (!ghost) return;
    const m = this.ghost.mesh;
    if (ghost.shape === "box") m.position.set(ghost.box.center[0], ghost.box.center[1] + ghost.box.size[1] / 2, ghost.box.center[2]);
    else m.position.set(ghost.pos[0], ghost.pos[1], ghost.pos[2]);
    const color = ghost.ok ? GHOST_OK : GHOST_REFUSED;
    m.traverse((o) => o.material?.color?.set(color));
  }

  buildGhost(ghost) {
    const group = new THREE.Group();
    const over = { transparent: true, depthWrite: false, side: THREE.DoubleSide };
    if (ghost.shape === "box") {
      const [w, h, d] = ghost.box.size;
      group.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ ...over, opacity: 0.3 })));
      group.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.9 })));
    } else {
      const fill = new THREE.Mesh(new THREE.CircleGeometry(ghost.radius, 40), new THREE.MeshBasicMaterial({ ...over, opacity: 0.22 }));
      fill.rotation.x = -Math.PI / 2;
      fill.position.y = 0.04;
      const edge = new THREE.Mesh(new THREE.RingGeometry(Math.max(0, ghost.radius - 0.1), ghost.radius, 40), new THREE.MeshBasicMaterial({ ...over, opacity: 0.9 }));
      edge.rotation.x = -Math.PI / 2;
      edge.position.y = 0.05;
      group.add(fill, edge);
    }
    return group;
  }

  clear(cell) {
    if (!cell.mesh) return;
    this.root.remove(cell.mesh);
    cell.mesh.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    cell.mesh = null;
    cell.type = null;
  }

  /** The mesh of a gadget of the given type (a group; its parts carry the materials). */
  build(g) {
    const group = new THREE.Group();
    const over = { transparent: true, depthWrite: false };
    if (g.shape === "ball") {
      group.add(new THREE.Mesh(new THREE.SphereGeometry(g.radius, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff })));
      const ring = new THREE.Mesh(new THREE.RingGeometry(g.radius * 1.35, g.radius * 1.6, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, ...over, opacity: 0.8 }));
      ring.name = "ring";
      group.add(ring);
    } else if (g.shape === "marker") {
      group.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshBasicMaterial({ color: 0xffffff })));
      const base = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, ...over, opacity: 0.8 }));
      base.rotation.x = -Math.PI / 2;
      base.position.y = -0.2;
      group.add(base);
    } else if (g.shape === "disc") {
      const fill = new THREE.Mesh(new THREE.CircleGeometry(g.radius, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, ...over, opacity: 0.28, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
      fill.rotation.x = -Math.PI / 2;
      fill.position.y = 0.02;
      const edge = new THREE.Mesh(new THREE.RingGeometry(g.radius - 0.08, g.radius, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, ...over, opacity: 0.9 }));
      edge.rotation.x = -Math.PI / 2;
      edge.position.y = 0.03;
      fill.name = "fill";
      edge.name = "edge";
      group.add(fill, edge);
    } else {
      const [w, h, d] = g.box.size;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 }));
      body.name = "body";
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), new THREE.LineBasicMaterial({ color: 0xffffff }));
      edges.name = "edges";
      group.add(body, edges);
    }
    return group;
  }

  /** Colours a built gadget: its type's tint toward its team's colour; a wall piece shaded by its health. */
  paint(group, g) {
    const team = this.colors[g.team] ?? 0xffffff;
    const tint = GADGET_TINT[g.type] ?? 0xffffff;
    for (const part of group.children) {
      const m = part.material;
      if (!m) continue;
      if (part.name === "body") m.color.copy(mix(tint, team, 0.25)).multiplyScalar(wearShade(g.health));
      else if (part.name === "edges") m.color.set(team);
      else if (part.name === "fill") m.color.copy(g.type === "heal_area" ? mix(tint, team, 0.2) : new THREE.Color(team));
      else if (part.name === "edge" || part.name === "ring") m.color.set(team);
      else m.color.copy(mix(tint, team, g.shape === "marker" ? 0.55 : 0.35));
    }
  }

  /** Draws a frame's gadgets (frame.chars.gadgets). */
  update(frame) {
    if (!this.chars) return;
    const list = gadgetsToDraw(frame, this.chars);
    this.state = { gadgets: [] };
    list.forEach((g, i) => {
      const cell = this.cells[i];
      if (!cell) return;
      if (cell.type !== g.type) {
        this.clear(cell);
        cell.mesh = this.build(g);
        cell.type = g.type;
        this.root.add(cell.mesh);
      }
      const m = cell.mesh;
      m.visible = true;
      if (g.shape === "box") m.position.set(g.box.center[0], g.box.center[1] + g.box.size[1] / 2, g.box.center[2]);
      else if (g.shape === "disc") m.position.set(g.pos[0], g.pos[1], g.pos[2]);
      else m.position.set(g.pos[0], g.pos[1], g.pos[2]);
      const ring = m.getObjectByName("ring");
      if (ring) ring.lookAt(this.cameraPosition ?? new THREE.Vector3(0, 100, 0));
      this.paint(m, g);
      this.state.gadgets.push({ type: g.type, shape: g.shape, team: g.team, pos: [...g.pos], radius: g.radius ?? null, box: g.box ?? null, health: g.health, shade: g.shape === "box" ? wearShade(g.health) : 1 });
    });
    for (let i = list.length; i < this.cells.length; i++) {
      if (this.cells[i].mesh) this.cells[i].mesh.visible = false;
    }
  }

  dispose() {
    this.root.removeFromParent();
    for (const cell of this.cells) this.clear(cell);
    this.clear(this.ghost);
  }
}
