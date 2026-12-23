"use client";
/** Live 3D view for the instant tools. Keeps the camera where the customer left it while the model changes. */
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { MeshPart, Tool } from "@/lib/instant/tools";

type View = { scene: THREE.Scene; model: THREE.Group; cam: THREE.PerspectiveCamera; controls: OrbitControls; render: () => void; span: number };

export default function InstantPreview({ parts, colours, label, stand }: { parts: MeshPart[]; colours: string[]; label: string; stand?: Tool["stand"] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View | null>(null);

  useEffect(() => {
    const el = canvas.current!;
    const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const scene = new THREE.Scene(), model = new THREE.Group();
    scene.add(model, new THREE.HemisphereLight(0xffffff, 0x59606c, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(0.7, 1.6, 1); scene.add(sun);
    const grid = new THREE.GridHelper(256, 16, 0x55606f, 0x55606f); // the build plate, at real size
    (grid.material as THREE.Material).transparent = true; (grid.material as THREE.Material).opacity = 0.45; grid.position.y = -0.05; scene.add(grid);
    const cam = new THREE.PerspectiveCamera(32, 4 / 3, 1, 5000);
    const controls = new OrbitControls(cam, el);
    controls.enablePan = false; controls.maxPolarAngle = Math.PI * 0.49;
    const render = () => renderer.render(scene, cam);
    controls.addEventListener("change", render);
    view.current = { scene, model, cam, controls, render, span: 0 };
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); render();
    });
    ro.observe(el);
    return () => {
      ro.disconnect(); controls.dispose();
      model.children.forEach((c) => { (c as THREE.Mesh).geometry.dispose(); ((c as THREE.Mesh).material as THREE.Material).dispose(); });
      grid.geometry.dispose(); renderer.dispose(); view.current = null;
    };
  }, []);

  useEffect(() => {
    const v = view.current;
    if (!v || !parts.length) return;
    v.model.children.slice().forEach((c) => { v.model.remove(c); (c as THREE.Mesh).geometry.dispose(); ((c as THREE.Mesh).material as THREE.Material).dispose(); });
    parts.forEach((p, i) => {
      let g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(p.vertices, 3));
      g.setIndex(new THREE.BufferAttribute(p.triangles, 1));
      g = g.toNonIndexed(); g.computeVertexNormals();
      v.model.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: colours[i] ?? colours[0], roughness: 0.55 })));
    });
    // The tools work Z up; designs that print on their side have their real "up" along Y already.
    v.model.position.set(0, 0, 0);
    v.model.rotation.set(stand ? 0 : -Math.PI / 2, ((stand?.yaw ?? 0) * Math.PI) / 180, ((stand?.roll ?? 0) * Math.PI) / 180);
    const box = new THREE.Box3().setFromObject(v.model), c = box.getCenter(new THREE.Vector3()), h = box.max.y - box.min.y;
    v.model.position.set(-c.x, -box.min.y, -c.z);
    const span = Math.max(box.getSize(c).length() * 0.8, 30);
    v.controls.target.set(0, h * 0.42, 0);
    if (!v.span) v.cam.position.set(span * (stand ? 1.05 : 0.75), h * 0.4 + span * (stand ? 0.75 : 1.35), span * (stand ? 1.95 : 1.6));
    else { const k = span / v.span; v.cam.position.multiplyScalar(k); } // same angle, same framing
    v.span = span;
    v.controls.minDistance = span * 0.5; v.controls.maxDistance = span * 6;
    v.controls.update(); v.render();
  }, [parts, colours, stand]);

  return <canvas ref={canvas} role="img" aria-label={label} />;
}
