import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase-server";
import { requireAdmin } from "@/lib/admin";
import { jsonError, sameOrigin } from "@/lib/security";

const FILE_EXT = ["stl", "3mf", "obj", "step", "zip"];
const PREVIEW_EXT = ["png", "jpg", "jpeg", "webp"];

// Gives the admin a one-time signed upload URL so large files go straight to storage.
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  if (!(await requireAdmin())) return jsonError("Forbidden", 403);
  let body: { kind?: string; filename?: string };
  try { body = await req.json(); } catch { return jsonError("Invalid request", 400); }

  const ext = String(body.filename ?? "").split(".").pop()?.toLowerCase() ?? "";
  const isPreview = body.kind === "preview";
  if (!(isPreview ? PREVIEW_EXT : FILE_EXT).includes(ext)) return jsonError("File type not allowed", 400);

  const bucket = isPreview ? "previews" : "products";
  const path = `${crypto.randomUUID()}.${ext}`; // never trust the uploaded filename as a path
  const { data, error } = await adminClient().storage.from(bucket).createSignedUploadUrl(path);
  if (error || !data) return jsonError("Could not create upload URL", 500);
  return NextResponse.json({ bucket, path, token: data.token });
}
