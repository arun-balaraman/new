#!/usr/bin/env node
// Put a batch of designer models on sale in the Store.
//   FILAMINT_URL=https://your-site DESIGNER_API_KEY=... node scripts/designer/publish-store.mjs <folder> [--dry-run] [--gallery]
// --gallery also shows each one in the home page gallery (off by default: the owner wants store files kept off the home page).
// --hide-gallery takes every manifest item back off the home page gallery (they stay in the Store).
// <folder>/manifest.json: {"items": [{"ref": "daily:2026-12-01-thing", "title": "...", "description": "...",
//   "made_on": "YYYY-MM-DD", "price_aud": 2, "file": "files/x.zip", "preview": "previews/x.png"}]}
// Progress is kept in <folder>/published.json, so re-running skips items already done (safe to retry).
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, join } from "node:path";

const site = (process.env.FILAMINT_URL ?? "").replace(/\/$/, "");
const key = process.env.DESIGNER_API_KEY ?? "";
const folder = process.argv[2];
const dry = process.argv.includes("--dry-run");
const gallery = process.argv.includes("--gallery");
const hideGallery = process.argv.includes("--hide-gallery");
if (!site || !key || !folder) { console.error("Usage: publish-store.mjs <folder> [--dry-run]  (needs FILAMINT_URL and DESIGNER_API_KEY)"); process.exit(1); }

const auth = { Authorization: `Bearer ${key}` };
const { items } = JSON.parse(await readFile(join(folder, "manifest.json"), "utf8"));
const statePath = join(folder, "published.json");
const state = existsSync(statePath) ? JSON.parse(await readFile(statePath, "utf8")) : {};
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

async function call(method, path, body) {
  const r = await fetch(`${site}${path}`, { method, headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

async function upload(kind, file) {
  const { path, uploadUrl } = await call("POST", "/api/designer/products", { kind, filename: basename(file) });
  const put = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: await readFile(file) });
  if (!put.ok) throw new Error(`upload ${basename(file)}: ${put.status} ${(await put.text()).slice(0, 200)}`);
  return path;
}

let ok = 0, failed = 0;
if (hideGallery) {
  for (const it of items) {
    const r = await fetch(`${site}/api/designer/models?source_ref=${encodeURIComponent(it.ref)}`, { method: "DELETE", headers: auth });
    if (r.ok || r.status === 404) { console.log(`hidden  ${it.title}${r.status === 404 ? " (wasn't in the gallery)" : ""}`); ok++; }
    else { console.error(`FAIL  ${it.title}: ${r.status} ${(await r.text()).slice(0, 200)}`); failed++; }
  }
  console.log(`\n${ok} off the gallery, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
for (const it of items) {
  if (state[it.ref]?.product && (!gallery || state[it.ref]?.gallery)) { console.log(`skip  ${it.title} (already published)`); continue; }
  if (dry) { console.log(`would publish  ${it.title}  $${it.price_aud ?? 2}  ${it.file}`); continue; }
  try {
    const s = state[it.ref] ?? {};
    if (!s.product) {
      const filePath = await upload("file", join(folder, it.file));
      const previewPath = it.preview ? await upload("preview", join(folder, it.preview)) : null;
      const { id } = await call("PUT", "/api/designer/products", {
        title: it.title, description: it.description, priceAud: it.price_aud ?? 2, filePath, previewPath,
      });
      s.product = id; state[it.ref] = s;
      await writeFile(statePath, JSON.stringify(state, null, 1));
    }
    if (gallery && it.preview) {
      const ext = it.preview.split(".").pop().toLowerCase();
      const form = new FormData();
      form.set("image", new Blob([await readFile(join(folder, it.preview))], { type: MIME[ext] }), basename(it.preview));
      form.set("title", it.title);
      if (it.description) form.set("description", it.description);
      if (it.made_on) form.set("made_on", it.made_on);
      form.set("source_ref", it.ref);
      form.set("product_id", s.product);
      const r = await fetch(`${site}/api/designer/models`, { method: "POST", headers: auth, body: form });
      if (!r.ok) throw new Error(`gallery: ${r.status} ${(await r.text()).slice(0, 200)}`);
    }
    if (gallery) s.gallery = true;
    state[it.ref] = s;
    await writeFile(statePath, JSON.stringify(state, null, 1));
    console.log(`done  ${it.title}  -> product ${s.product}`); ok++;
  } catch (e) {
    console.error(`FAIL  ${it.title}: ${e.message}`); failed++;
  }
}
console.log(`\n${ok} published, ${failed} failed${failed ? " (re-run to retry)" : ""}`);
process.exit(failed ? 1 : 0);
