// Nearsighted: from a few metres on there is nothing but dark (Paranoia; the core's sight ends there too). Two shells round the
// camera, seen from inside: the outer one opaque, so that whatever stands beyond it is behind it, the inner one a veil before
// it. Shells, not fog: a fog would make every shader in the world anew at the moment it begins.
import * as THREE from "../vendor/three.module.js";

const FADE = 7; // a second

export class NearDark {
  constructor(scene) {
    const shell = (radius, opacity, order) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), new THREE.MeshBasicMaterial({ color: 0x08060d, side: THREE.BackSide, transparent: true, opacity, depthWrite: false, fog: false }));
      m.renderOrder = order;
      m.frustumCulled = false;
      m.visible = false;
      scene.add(m);
      return m;
    };
    this.shells = [[shell(7.5, 1, 40), 1], [shell(6.2, 0.5, 41), 0.5], [shell(4.8, 0.3, 42), 0.3]];
    this.share = 0;
  }

  /** on: whether whoever's eyes these are is nearsighted; at: the camera's place. */
  update(dt, on, at) {
    const to = on ? 1 : 0;
    this.share = Math.abs(to - this.share) < 0.02 ? to : this.share + (to - this.share) * Math.min(1, FADE * dt * (on ? 2.5 : 1));
    for (const [m, opacity] of this.shells) {
      m.visible = this.share > 0;
      m.material.opacity = opacity * this.share;
      m.position.copy(at);
    }
  }
}
