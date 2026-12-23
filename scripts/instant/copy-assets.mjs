#!/usr/bin/env node
// Copies the geometry engine (WebAssembly) and the fonts the instant tools use from node_modules
// to public/instant, so the browser can load them. Runs before `next dev` and `next build`.
import { copyFile, mkdir } from "node:fs/promises";

const FILES = {
  "manifold.wasm": "manifold-3d/manifold.wasm",
  "pacifico.woff": "@fontsource/pacifico/files/pacifico-latin-400-normal.woff",
  "lobster.woff": "@fontsource/lobster/files/lobster-latin-400-normal.woff",
  "fredoka.woff": "@fontsource/fredoka/files/fredoka-latin-600-normal.woff",
  "bebas.woff": "@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff",
};
await mkdir("public/instant", { recursive: true });
for (const [to, from] of Object.entries(FILES)) await copyFile(`node_modules/${from}`, `public/instant/${to}`);
console.log(`instant tools: copied ${Object.keys(FILES).length} files to public/instant`);
