import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase-server";
import { designerAuthorized } from "@/lib/designer";
import { clientIp, jsonError, rateLimit, UUID_RE } from "@/lib/security";

const FILE_EXT = ["stl", "3mf", "obj", "step", "stp", "zip"];

async function guard(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await rateLimit(`designer:ip:${clientIp(req)}`, 120, 60))) return { err: jsonError("Slow down", 429) };
  if (!designerAuthorized(req)) return { err: jsonError("Unauthorized", 401) };
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return { err: jsonError("Not found", 404) };
  const db = adminClient();
  const { data: request } = await db.from("design_requests").select("id,user_id,revision_count").eq("id", id).single();
  if (!request) return { err: jsonError("Not found", 404) };
  // The design always belongs to the newest version of the idea.
  const { data: gen } = await db.from("generations").select("id,revision,status")
    .eq("request_id", id).eq("revision", request.revision_count).single();
  if (!gen) return { err: jsonError("Not found", 404) };
  return { db, request, gen };
}

/**
 * Step 1: ask for a one-time upload URL for the finished design of the newest version.
 * Body: {"filename": "model.zip"} (stl, 3mf, obj, step, stp or zip). Then PUT the file to
 * uploadUrl (Content-Type: application/octet-stream). Files go straight to private storage,
 * so there's no size limit from the website.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, ctx);
  if ("err" in g) return g.err;
  let b: { filename?: unknown };
  try { b = await req.json(); } catch { return jsonError("Invalid request", 400); }
  const ext = String(b.filename ?? "").split(".").pop()?.toLowerCase() ?? "";
  if (!FILE_EXT.includes(ext)) return jsonError(`File type must be one of ${FILE_EXT.join(", ")}`, 400);

  const path = `${g.request.user_id}/${g.gen.id}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const { data, error } = await g.db.storage.from("models").createSignedUploadUrl(path);
  if (error || !data) return jsonError("Could not create upload URL", 500);
  return NextResponse.json({ path, uploadUrl: data.signedUrl, revision: g.gen.revision });
}

/**
 * Step 2: publish it. Body: {"path": "<path from step 1>", "note": "optional message to the customer"}.
 * The customer's newest version flips to ready with a Download button.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, ctx);
  if ("err" in g) return g.err;
  let b: { path?: unknown; note?: unknown };
  try { b = await req.json(); } catch { return jsonError("Invalid request", 400); }
  const path = String(b.path ?? "");
  if (!path.startsWith(`${g.request.user_id}/${g.gen.id}-`) || path.includes("..")) return jsonError("path must come from step 1", 400);
  const exists = await g.db.storage.from("models").exists(path);
  if (!exists.data) return jsonError("Upload the file first", 400);

  const { error } = await g.db.from("generations").update({ status: "succeeded", model_path: path, error: null }).eq("id", g.gen.id);
  if (error) return jsonError("Could not save", 500);
  const note = typeof b.note === "string" ? b.note.slice(0, 1000) : undefined;
  await g.db.from("design_requests").update({ designer_status: "done", ...(note !== undefined ? { designer_note: note } : {}) }).eq("id", g.request.id);
  return NextResponse.json({ ok: true, revision: g.gen.revision });
}
