// A small lit showroom stage on its own canvas, PS1-rendered (used by the character creator).
import * as THREE from '../lib/three.module.min.js';
import { createRetro } from './ps1.js';

export function makeRetroStage(canvas, { platform, lines }, frame) {
  const retro = createRetro(canvas, { lines, minPx: 1 });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0a1638');
  scene.add(new THREE.HemisphereLight('#eef2ff', '#3a3f5c', 1.5));
  const key = new THREE.DirectionalLight('#fff6e8', 2.0); key.position.set(2.5, 4, 5); scene.add(key);
  const rim = new THREE.DirectionalLight('#7ec3ff', 1.2); rim.position.set(-4, 3, -4); scene.add(rim);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(platform, platform * 1.04, 0.08, 24), new THREE.MeshLambertMaterial({ color: '#1b2a57' }));
  disc.position.y = -0.04; scene.add(disc);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(platform * 1.01, 0.012, 4, 32), new THREE.MeshBasicMaterial({ color: '#ffd200' }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.005; scene.add(ring);
  const camera = new THREE.PerspectiveCamera(20, 1, 0.3, 50);
  let raf = 0, t = 0, last = performance.now(), onStop = null, stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true; cancelAnimationFrame(raf); onStop?.();
    for (const m of [disc, ring]) { m.geometry.dispose(); m.material.dispose(); }
    retro.dispose();
  };
  const loop = (now) => {
    if (!canvas.isConnected) { stop(); return; }
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; t += dt;
    retro.resize();
    camera.aspect = retro.aspect; camera.updateProjectionMatrix();
    frame(scene, camera, t, dt);
    retro.render(scene, camera);
    raf = requestAnimationFrame(loop);
  };
  return { scene, stop, start(cb) { onStop = cb; raf = requestAnimationFrame(loop); } };
}
