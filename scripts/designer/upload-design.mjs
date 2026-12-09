#!/usr/bin/env node
// Upload the finished design for the newest version of an idea; the customer can then download it.
//   FILAMINT_URL=https://your-site DESIGNER_API_KEY=... node scripts/designer/upload-design.mjs <request-id> <file> ["note to customer"]
// <file> can be .stl, .3mf, .obj, .step/.stp or a .zip with several (e.g. STL + STEP).
import { readFile } from "node:fs/promises";
import { basename } from "node:path";

const site = (process.env.FILAMINT_URL ?? "").replace(/\/$/, "");
const key = process.env.DESIGNER_API_KEY ?? "";
const [id, file, note] = process.argv.slice(2);
if (!site || !key || !id || !file) { console.error("Usage: upload-design.mjs <request-id> <file> [note]"); process.exit(1); }
const auth = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
const api = `${site}/api/designer/requests/${id}/design`;

const step1 = await fetch(api, { method: "POST", headers: auth, body: JSON.stringify({ filename: basename(file) }) });
if (!step1.ok) { console.error("upload url:", step1.status, await step1.text()); process.exit(1); }
const { path, uploadUrl, revision } = await step1.json();

const put = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: await readFile(file) });
if (!put.ok) { console.error("upload:", put.status, await put.text()); process.exit(1); }

const step2 = await fetch(api, { method: "PATCH", headers: auth, body: JSON.stringify({ path, ...(note ? { note } : {}) }) });
if (!step2.ok) { console.error("publish:", step2.status, await step2.text()); process.exit(1); }
console.log(`Published v${revision} of ${id}`);
