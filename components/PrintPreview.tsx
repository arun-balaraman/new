"use client";
/**
 * The design on a Bambu Lab build plate, printing layer by layer: a clipping plane rises
 * through the model, the newest layer glows, and the print head traces the outline.
 * Drag to turn it. Each part takes the PETG colour the customer picked for it.
 */
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { HStack } from "@astryxdesign/core/HStack";
import { VStack } from "@astryxdesign/core/VStack";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import type { Part } from "@/lib/design-file";

const BED = 256; // mm, Bambu Lab build plate
const LAYER = 0.2; // mm
const PRINT_S = 14, HOLD_S = 3; // seconds the animation prints, then shows the finished part

type Readout = { layer: number; layers: number; z: number; done: boolean };

const fmtLeft = (s: number) => {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

export default function PrintPreview({ parts, colours, transparent, printSeconds }: {
  parts: Part[]; colours: string[]; transparent: boolean[]; printSeconds?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const mats = useRef<THREE.MeshStandardMaterial[]>([]);
  const redraw = useRef<() => void>(() => {});
  const playing = useRef(true);
  const restart = useRef<() => void>(() => {});
  const [isPlaying, setPlaying] = useState(true);
  const [ro, setRo] = useState<Readout>({ layer: 0, layers: 0, z: 0, done: false });

  useEffect(() => {
    const el = canvas.current;
    if (!el || !parts.length) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const css = (n: string, f: string) => getComputedStyle(el).getPropertyValue(n).trim() || f;

    const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const all = new THREE.Box3();
    parts.forEach((p) => all.union(p.geometry.boundingBox ?? new THREE.Box3().setFromBufferAttribute(p.geometry.attributes.position as THREE.BufferAttribute)));
    const sz = all.getSize(new THREE.Vector3());
    const H = Math.max(sz.y, 0.5), span = Math.max(sz.x, sz.z, H, 30);

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(32, 1, span / 100, span * 60);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6b6f78, 1.3));
    const sun = new THREE.DirectionalLight(0xffffff, 2.1);
    sun.position.set(span * 0.8, span * 2, span); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: span / 10, far: span * 6 });
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    // Build plate: textured PEI look with a grid, at real size.
    const hot = new THREE.Color(css("--color-accent", "#e2551b"));
    const ink = new THREE.Color(css("--color-text-primary", "#14171c"));
    const plateTex = (() => {
      const c = document.createElement("canvas"); c.width = c.height = 256;
      const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 5000; i++) { const v = (200 + Math.random() * 55) | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * 256, Math.random() * 256, 1.4, 1.4); }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const bed = new THREE.Mesh(new THREE.BoxGeometry(BED, 3, BED), new THREE.MeshStandardMaterial({ color: "#3a3d42", roughness: 0.8, metalness: 0.2, map: plateTex }));
    bed.position.y = -1.51; bed.receiveShadow = true; scene.add(bed);
    const grid = new THREE.GridHelper(BED, 16, 0x888888, 0x888888);
    (grid.material as THREE.Material).transparent = true; (grid.material as THREE.Material).opacity = 0.22; grid.position.y = 0.02; scene.add(grid);

    // The parts, cut by a rising plane. Back faces show through the cut as the hot newest layer.
    const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), H + 1);
    const uniforms = { uCut: { value: H + 1 }, uHot: { value: hot }, uLayer: { value: Math.max(LAYER, H / 160) } };
    mats.current = parts.map(() => {
      const m = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, side: THREE.DoubleSide, clippingPlanes: [plane], clipShadows: true });
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uniforms);
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vWY;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;");
        sh.fragmentShader = sh.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying float vWY;\nuniform float uCut;\nuniform vec3 uHot;\nuniform float uLayer;")
          .replace("#include <color_fragment>", "#include <color_fragment>\nfloat lf = fract(vWY / uLayer);\ndiffuseColor.rgb *= 0.84 + 0.16 * sin(lf * 3.14159);\nif (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, uHot, 0.55);")
          .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uHot * smoothstep(uCut - uLayer * 4.0, uCut, vWY) * 0.8 * step(vWY, uCut);");
      };
      return m;
    });
    parts.forEach((p, i) => { const mesh = new THREE.Mesh(p.geometry, mats.current[i]); mesh.castShadow = true; scene.add(mesh); });

    // Print head on a gantry, sized like a real one.
    const metal = new THREE.MeshStandardMaterial({ color: "#c9a24c", roughness: 0.3, metalness: 0.9 });
    const shell = new THREE.MeshStandardMaterial({ color: ink, roughness: 0.6 });
    const accent = new THREE.MeshStandardMaterial({ color: hot, roughness: 0.5 });
    const head = new THREE.Group();
    const nozzle = new THREE.Mesh(new THREE.ConeGeometry(2.4, 5, 20), metal); nozzle.rotation.x = Math.PI; nozzle.position.y = 2.5;
    const block = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 9), metal); block.position.y = 8;
    const body = new THREE.Mesh(new THREE.BoxGeometry(28, 30, 26), shell); body.position.y = 26; body.castShadow = true;
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 1.2, 28), accent); fan.rotation.x = Math.PI / 2; fan.position.set(0, 26, 13.4);
    head.add(nozzle, block, body, fan); scene.add(head);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(BED + 40, 6, 6), shell); scene.add(rail);

    const controls = new OrbitControls(cam, el);
    controls.target.set(0, H * 0.4, 0);
    controls.enableDamping = true; controls.enablePan = false;
    controls.minDistance = span * 0.6; controls.maxDistance = span * 8;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.autoRotate = !reduce; controls.autoRotateSpeed = 0.5;
    const R = span * 1.4;
    cam.position.set(R * 0.9, H * 0.6 + R * 0.65, R * 1.1);
    controls.update();

    const layers = Math.max(1, Math.round(H / LAYER));
    const hx = Math.max(sz.x / 2, 3), hz = Math.max(sz.z / 2, 3), c = all.getCenter(new THREE.Vector3());
    let last = -1;
    function setCut(cut: number, t: number) {
      uniforms.uCut.value = cut; plane.constant = cut;
      const a = t * 5.5; // the head traces an oval around the part's outline
      head.position.set(c.x + hx * Math.cos(a), Math.min(cut, H) + 0.2, c.z + hz * Math.sin(a));
      rail.position.set(0, head.position.y + 26, head.position.z);
      const layer = Math.min(layers, Math.max(0, Math.round(cut / LAYER)));
      if (layer !== last) { last = layer; setRo({ layer, layers, z: Math.min(cut, H), done: cut > H }); }
    }
    function finished() {
      uniforms.uCut.value = H + 1; plane.constant = H + 1;
      head.position.set(c.x + hx, H + 25, c.z); rail.position.set(0, head.position.y + 26, head.position.z);
      if (last !== layers) { last = layers; setRo({ layer: layers, layers, z: H, done: true }); }
    }
    const render = () => renderer.render(scene, cam);
    redraw.current = render;

    let t0 = performance.now(), paused = 0, visible = true, raf = 0;
    restart.current = () => { t0 = performance.now(); paused = 0; };
    function frame(now: number) {
      raf = requestAnimationFrame(frame);
      if (!visible) return;
      if (!playing.current) { if (!paused) paused = now; controls.update(); render(); return; }
      if (paused) { t0 += now - paused; paused = 0; }
      const s = ((now - t0) / 1000) % (PRINT_S + HOLD_S);
      if (s < PRINT_S) setCut(0.05 + (s / PRINT_S) * H, now / 1000);
      else finished();
      controls.update(); render();
    }
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); render();
    };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();
    const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; }); io.observe(el);
    if (reduce) { playing.current = false; setPlaying(false); finished(); controls.addEventListener("change", render); render(); }
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); controls.dispose();
      scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !parts.some((p) => p.geometry === m.geometry)) m.geometry.dispose(); });
      mats.current.forEach((m) => m.dispose()); plateTex.dispose(); renderer.dispose();
    };
  }, [parts]);

  // Colour changes don't rebuild the scene.
  useEffect(() => {
    mats.current.forEach((m, i) => {
      m.color.set(colours[i] ?? colours[0] ?? "#8a8f98");
      const clear = !!transparent[i];
      if (m.transparent !== clear) { m.transparent = clear; m.opacity = clear ? 0.6 : 1; m.needsUpdate = true; }
    });
    redraw.current();
  }, [colours, transparent, parts]);

  const left = printSeconds && !ro.done && ro.layers ? fmtLeft(printSeconds * (1 - ro.layer / ro.layers)) : null;
  return (
    <VStack gap={3}>
      <canvas ref={canvas} className="fm-stage" aria-label="Your design printing layer by layer on our build plate. Drag to turn it." />
      <HStack gap={3} hAlign="between" vAlign="center" wrap="wrap">
        <Text type="code" color="secondary">
          {ro.done ? `Finished · ${ro.layers} layers · ${ro.z.toFixed(1)} mm tall` : `Layer ${ro.layer} / ${ro.layers} · Z ${ro.z.toFixed(2)} mm${left ? ` · about ${left} left` : ""}`}
        </Text>
        <HStack gap={2}>
          <Button size="sm" variant="secondary" label={isPlaying ? "Pause" : "Play"}
            onClick={() => { playing.current = !playing.current; setPlaying(playing.current); }} />
          <Button size="sm" variant="ghost" label="Print again" onClick={() => { restart.current(); playing.current = true; setPlaying(true); }} />
        </HStack>
      </HStack>
    </VStack>
  );
}
