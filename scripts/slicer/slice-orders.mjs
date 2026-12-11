#!/usr/bin/env node
// 3DPAS slicer for the shop PC. Picks up customers' print orders from the website, slices each
// model in Bambu Studio (command line, no window), and sends the filament grams and print time back.
// The website turns those into the customer's price (lib/print-pricing.ts). Nothing is printed.
//
//   node scripts/slicer/slice-orders.mjs <work-folder>          slice every order waiting for a quote
//   node scripts/slicer/slice-orders.mjs --test <model.stl>     slice one local file and print the numbers
//
// Settings: environment variables, or a slicer.json in the work folder with the same names.
//   FILAMINT_URL       https://filamint-ten.vercel.app
//   SLICER_API_KEY     same value as in Vercel (SLICER_API_KEY, or DESIGNER_API_KEY if you didn't set one)
//   BAMBU_STUDIO       path to bambu-studio.exe (default C:\Program Files\Bambu Studio\bambu-studio.exe)
//   SLICER_MACHINE     printer preset .json  (e.g. "Bambu Lab P1S 0.4 nozzle")
//   SLICER_PROCESS     process preset .json  (e.g. "0.20mm Standard @BBL X1C")
//   SLICER_FILAMENT    filament preset .json (e.g. "Generic PETG @BBL X1C")
// Bambu's built-in presets "inherit" from parent files; flatten them first or PETG loads as PLA with 0 g:
//   node scripts/slicer/flatten-presets.mjs "<Bambu Studio>\resources\profiles\BBL" <out-folder> "<preset name>"...
// Each sliced job is kept as <work-folder>\<order-id>\sliced.gcode.3mf, ready to send to the printer.
import { mkdir, readFile, writeFile, appendFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve, extname } from "node:path";
import { spawn } from "node:child_process";
import { inflateRawSync } from "node:zlib";

const args = process.argv.slice(2);
const testFile = args[0] === "--test" ? args[1] : null;
const work = resolve(testFile ? join(process.cwd(), "slicer-test") : args[0] ?? "");
const cfgDir = testFile ? process.cwd() : work; // --test reads slicer.json from the folder you run it in
if (!testFile && !args[0]) { console.error("Pass the work folder, or --test <model.stl>"); process.exit(1); }
await mkdir(work, { recursive: true });

const fileCfg = JSON.parse(await readFile(join(cfgDir, "slicer.json"), "utf8").catch(() => "{}"));
const cfg = (k, d = "") => process.env[k] || fileCfg[k] || d;
const site = cfg("FILAMINT_URL").replace(/\/$/, "");
const key = cfg("SLICER_API_KEY") || cfg("DESIGNER_API_KEY");
const studio = cfg("BAMBU_STUDIO", "C:\\Program Files\\Bambu Studio\\bambu-studio.exe");
const presets = { machine: cfg("SLICER_MACHINE"), process: cfg("SLICER_PROCESS"), filament: cfg("SLICER_FILAMENT") };
const logFile = join(work, "slicer-log.md");
const log = async (line) => { const l = `- ${new Date().toISOString()} ${line}`; console.log(l); await appendFile(logFile, l + "\n"); };

for (const [k, v] of Object.entries(presets)) if (!v || !existsSync(v)) { console.error(`Preset file for ${k} not found: "${v}"`); process.exit(1); }
if (!existsSync(studio)) { console.error(`Bambu Studio not found at "${studio}". Set BAMBU_STUDIO.`); process.exit(1); }

/** Run Bambu Studio headless on one model. Returns {grams, seconds, plates} for one copy. */
async function slice(model, outDir, colours = 1) {
  await mkdir(outDir, { recursive: true });
  const out = join(outDir, "sliced.gcode.3mf");
  const isProject = extname(model).toLowerCase() === ".3mf";
  const cli = [
    ...(isProject ? [] : ["--orient", "1"]), "--arrange", "1",
    "--load-settings", `${presets.machine};${presets.process}`,
    "--load-filaments", Array(Math.max(1, colours)).fill(presets.filament).join(";"),
    // --export-3mf takes a file name inside --outputdir; a full path fails (exit -13) on Bambu Studio 2.9.
    "--slice", "0", "--outputdir", outDir, "--export-3mf", "sliced.gcode.3mf", model,
  ];
  const { code, output } = await new Promise((res) => {
    const p = spawn(studio, cli, { windowsHide: true });
    let output = "";
    p.stdout.on("data", (d) => { output += d; }); p.stderr.on("data", (d) => { output += d; });
    const t = setTimeout(() => { p.kill(); output += "\n[timed out after 15 min]"; }, 15 * 60 * 1000);
    p.on("close", (code) => { clearTimeout(t); res({ code, output }); });
    p.on("error", (e) => { clearTimeout(t); res({ code: -1, output: String(e) }); });
  });
  await writeFile(join(outDir, "bambu-studio.log"), output);
  if (!existsSync(out)) throw new Error(`Bambu Studio exit ${code}; no sliced file (see bambu-studio.log)`);
  return readSliceInfo(await readFile(out));
}

/** Pull grams and seconds out of a sliced .gcode.3mf (a zip). */
function readSliceInfo(zipBuf) {
  const files = unzip(zipBuf);
  const info = files["Metadata/slice_info.config"]?.toString("utf8") ?? "";
  const nums = (re, s) => [...s.matchAll(re)].map((m) => Number(m[1])).filter(Number.isFinite);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  let seconds = sum(nums(/key="prediction"\s+value="([\d.]+)"/g, info));
  let grams = sum(nums(/key="weight"\s+value="([\d.]+)"/g, info)) || sum(nums(/used_g="([\d.]+)"/g, info));
  const plates = (info.match(/<plate>/g) ?? []).length || 1;
  if (!grams || !seconds) { // fall back to the G-code headers
    for (const [name, buf] of Object.entries(files)) {
      if (!/^Metadata\/plate_\d+\.gcode$/.test(name)) continue;
      const head = buf.subarray(0, 20000).toString("utf8");
      if (!grams) grams += Number(head.match(/total filament weight \[g\]\s*:\s*([\d.]+)/)?.[1] ?? 0);
      if (!seconds) {
        const t = head.match(/total estimated time:\s*([^;\n]+)/)?.[1] ?? "";
        seconds += [["d", 86400], ["h", 3600], ["m", 60], ["s", 1]].reduce((acc, [u, k]) => acc + Number(t.match(new RegExp(`(\\d+)${u}`))?.[1] ?? 0) * k, 0);
      }
    }
  }
  if (!(grams > 0 && seconds > 0)) throw new Error("Sliced file has no filament weight or print time");
  return { grams: Math.round(grams * 100) / 100, seconds: Math.round(seconds), plates };
}

/** Minimal zip reader (stored + deflate), enough for 3MF files. */
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Not a zip/3MF file");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = {};
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    if (name.startsWith("Metadata/")) out[name] = method === 8 ? inflateRawSync(data) : data;
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

async function api(path, body) {
  const res = await fetch(`${site}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${key}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) throw new Error(`${path}: ${res.status} but not JSON (${type}); is the slicer API deployed?`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${res.status} ${data.error ?? ""}`);
  return data;
}

if (testFile) {
  const r = await slice(resolve(testFile), join(work, "test"));
  console.log(`${r.grams} g, ${(r.seconds / 3600).toFixed(2)} h, ${r.plates} plate(s). Sliced file: ${join(work, "test", "sliced.gcode.3mf")}`);
} else if (!site || !key) {
  console.error("Set FILAMINT_URL and SLICER_API_KEY"); process.exitCode = 1;
} else {
  // Set exitCode and let Node finish on its own: process.exit() right after a failed fetch
  // can trip a libuv assertion on Windows.
  let jobs = [];
  try { ({ jobs } = await api("/api/slicer/jobs")); if (!Array.isArray(jobs)) throw new Error("no jobs list in reply"); }
  catch (e) { await log(`pick-up failed: ${e.message}`); process.exitCode = 1; jobs = []; }
  await runJobs(jobs);
  if (!process.exitCode) console.log(`Done: ${jobs.length} order(s) checked.`);
}

async function runJobs(jobs) {
for (const job of jobs) {
  const dir = join(work, job.id);
  try {
    if (!job.download_url) throw new Error("no download link");
    if (!["stl", "3mf", "obj"].includes(job.ext)) throw new Error(`unsupported file .${job.ext}`);
    await mkdir(dir, { recursive: true });
    const res = await fetch(job.download_url);
    if (!res.ok) throw new Error(`download ${res.status}`);
    const model = join(dir, `model.${job.ext}`);
    await writeFile(model, Buffer.from(await res.arrayBuffer()));
    await writeFile(join(dir, "order.json"), JSON.stringify(job, null, 2));
    const r = await slice(model, dir, job.colours.length);
    const q = await api(`/api/slicer/jobs/${job.id}`, r);
    await log(`${job.id} ${job.file_name}: ${r.grams} g, ${(r.seconds / 3600).toFixed(2)} h x${job.quantity} -> quoted $${(q.price_cents / 100).toFixed(2)}`);
  } catch (e) {
    await log(`${job.id} ${job.file_name}: FAILED ${e.message}; sent to review`);
    await api(`/api/slicer/jobs/${job.id}`, { review: true, note: "Our slicer couldn't process this file automatically, so we're checking it by hand. We'll update your quote here soon." }).catch(() => {});
  }
}
}
