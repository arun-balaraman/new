import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase-server";
import { jsonError, rateLimit, sameOrigin } from "@/lib/security";
import { MAX_PRINT_FILE_MB, PRINT_FILE_EXT } from "@/lib/print-pricing";

// One-time signed upload URL so the customer's model goes straight to private storage.
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const user = await getUser();
  if (!user) return jsonError("Please sign in", 401);
  if (!(await rateLimit(`print-upload:${user.id}`, 20, 3600))) return jsonError("Too many uploads, try again later", 429);

  let b: { filename?: unknown; bytes?: unknown };
  try { b = await req.json(); } catch { return jsonError("Invalid request", 400); }
  const ext = String(b.filename ?? "").split(".").pop()?.toLowerCase() ?? "";
  if (!(PRINT_FILE_EXT as readonly string[]).includes(ext)) return jsonError("Upload an STL, 3MF or OBJ file", 400);
  if (typeof b.bytes !== "number" || b.bytes <= 0 || b.bytes > MAX_PRINT_FILE_MB * 1024 * 1024)
    return jsonError(`Files can be up to ${MAX_PRINT_FILE_MB} MB`, 400);

  const path = `${user.id}/${crypto.randomUUID()}.${ext}`; // never use the customer's file name as a path
  const { data, error } = await adminClient().storage.from("print-uploads").createSignedUploadUrl(path);
  if (error || !data) return jsonError("Could not start the upload", 500);
  return NextResponse.json({ bucket: "print-uploads", path, token: data.token });
}
