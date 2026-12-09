#!/usr/bin/env node
// Pull customer ideas from the website into a folder: one sub-folder per idea.
//   FILAMINT_URL=https://your-site DESIGNER_API_KEY=... node scripts/designer/sync-ideas.mjs <ideas-folder>
// Each idea gets <ideas-folder>/<request-id>/idea.md (all versions, newest first) and request.json.
// Ideas whose newest version still needs designing are listed in <ideas-folder>/QUEUE.md.
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";

const site = (process.env.FILAMINT_URL ?? "").replace(/\/$/, "");
const key = process.env.DESIGNER_API_KEY ?? "";
const dir = process.argv[2];
if (!site || !key || !dir) { console.error("Set FILAMINT_URL and DESIGNER_API_KEY, and pass the ideas folder"); process.exit(1); }

const statePath = join(dir, ".sync-state.json");
const state = JSON.parse(await readFile(statePath, "utf8").catch(() => "{}"));
await mkdir(dir, { recursive: true });

let since = state.since ?? null, total = 0;
for (;;) {
  const url = `${site}/api/designer/requests?limit=200${since ? `&since=${encodeURIComponent(since)}` : ""}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${key}` } });
  if (!res.ok) { console.error(`${res.status} ${await res.text()}`); process.exit(1); }
  const { requests } = await res.json();
  for (const r of requests) {
    const folder = join(dir, r.id);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "request.json"), JSON.stringify(r, null, 2));
    const revs = [...r.revisions].sort((a, b) => b.revision - a.revision);
    await writeFile(join(folder, "idea.md"), [
      `# ${r.title}`, "",
      `- Request: ${r.id}`, `- Customer: ${r.customer_id}`, `- Newest version: ${r.revision_count}`,
      `- Designer status: ${r.designer_status}`, `- Updated: ${r.updated_at}`, "",
      "## Newest description", "", r.latest_prompt, "",
      "## All versions", "",
      ...revs.map((v) => `- v${v.revision} (${v.status}, ${v.created_at}): ${v.prompt}`), "",
    ].join("\n"));
    since = r.updated_at; total++;
  }
  if (requests.length < 200) break;
}
state.since = since;
await writeFile(statePath, JSON.stringify(state, null, 2));

// Rebuild the queue from every idea folder we have.
const { readdir } = await import("node:fs/promises");
const queue = [];
for (const name of await readdir(dir)) {
  const raw = await readFile(join(dir, name, "request.json"), "utf8").catch(() => null);
  if (!raw) continue;
  const r = JSON.parse(raw);
  const newest = r.revisions.find((v) => v.revision === r.revision_count);
  if (newest && newest.status === "pending") queue.push(r);
}
queue.sort((a, b) => a.updated_at.localeCompare(b.updated_at));
await writeFile(join(dir, "QUEUE.md"), ["# Ideas waiting for a design", "", ...queue.map((r) =>
  `- [ ] ${r.id} · v${r.revision_count} · ${r.updated_at} · ${r.latest_prompt.replace(/\s+/g, " ").slice(0, 140)}`), ""].join("\n"));
console.log(`Synced ${total} changed idea(s); ${queue.length} waiting for a design.`);
