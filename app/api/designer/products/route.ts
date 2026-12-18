import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase-server";
import { designerAuthorized } from "@/lib/designer";
import { clientIp, jsonError, rateLimit, UUID_RE } from "@/lib/security";

const FILE_EXT = ["stl", "3mf", "obj", "step", "zip"];
const PREVIEW_EXT = ["png", "jpg", "jpeg", "webp"];
const PATH_RE = /^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/;

async function guard(req: Request) {
  if (!(await rateLimit(`designer:ip:${clientIp(req)}`, 120, 60))) return jsonError("Slow down", 429);
  if (!designerAuthorized(req)) return jsonError("Unauthorized", 401);
  return null;
}

/**
 * For the designer project: put a model on sale in the Store (same as /admin, but with DESIGNER_API_KEY).
 * Step 1, POST {"kind": "file" | "preview", "filename": "model.zip"} -> {path, uploadUrl}.
 *   PUT the bytes to uploadUrl (once for the print file and once for the preview picture).
 * Step 2, PUT {"title", "description", "priceAud" (default 2), "filePath", "previewPath", "published" (default true),
 *   "id" (optional: an existing product to replace)} -> {id}.
 * Use scripts/designer/publish-store.mjs rather than calling this by hand.
 */
export async function POST(req: Request) {
  const bad = await guard(req);
  if (bad) return bad;
  let b: { kind?: unknown; filename?: unknown };
  try { b = await req.json(); } catch { return jsonError("Invalid request", 400); }
  const isPreview = b.kind === "preview";
  const ext = String(b.filename ?? "").split(".").pop()?.toLowerCase() ?? "";
  if (!(isPreview ? PREVIEW_EXT : FILE_EXT).includes(ext)) return jsonError("File type not allowed", 400);
  const bucket = isPreview ? "previews" : "products";
  const path = `${crypto.randomUUID()}.${ext}`; // never trust the uploaded filename as a path
  const { data, error } = await adminClient().storage.from(bucket).createSignedUploadUrl(path);
  if (error || !data) return jsonError("Could not create upload URL", 500);
  return NextResponse.json({ path, uploadUrl: data.signedUrl });
}

export async function PUT(req: Request) {
  const bad = await guard(req);
  if (bad) return bad;
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return jsonError("Invalid request", 400); }

  const title = String(b.title ?? "").trim().slice(0, 120);
  const description = String(b.description ?? "").trim().slice(0, 2000) || null;
  const price = Math.round(Number(b.priceAud ?? 2) * 100);
  const filePath = String(b.filePath ?? "");
  const previewPath = b.previewPath ? String(b.previewPath) : null;
  const id = b.id ? String(b.id) : null;
  if (!title) return jsonError("title is required", 400);
  if (!Number.isFinite(price) || price < 50 || price > 100000) return jsonError("Price must be between $0.50 and $1000", 400);
  if (!PATH_RE.test(filePath) || (previewPath && !PATH_RE.test(previewPath))) return jsonError("filePath/previewPath must come from step 1", 400);
  if (id && !UUID_RE.test(id)) return jsonError("Bad id", 400);

  const db = adminClient();
  if (!(await db.storage.from("products").exists(filePath)).data) return jsonError("Upload the file first", 400);
  if (previewPath && !(await db.storage.from("previews").exists(previewPath)).data) return jsonError("Upload the preview first", 400);

  const row = { title, description, price_cents: price, currency: "aud", file_path: filePath, preview_path: previewPath, published: b.published !== false };
  if (id) {
    const { data: old } = await db.from("products").select("file_path,preview_path").eq("id", id).maybeSingle();
    if (!old) return jsonError("Unknown id", 404);
    const { error } = await db.from("products").update(row).eq("id", id);
    if (error) return jsonError("Could not save product", 500);
    if (old.file_path !== filePath) await db.storage.from("products").remove([old.file_path]);
    if (old.preview_path && old.preview_path !== previewPath) await db.storage.from("previews").remove([old.preview_path]);
    return NextResponse.json({ id });
  }
  const { data, error } = await db.from("products").insert(row).select("id").single();
  if (error) return jsonError("Could not save product", 500);
  return NextResponse.json({ id: data.id });
}
