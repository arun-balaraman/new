import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase-server";
import { slicerAuthorized } from "@/lib/designer";
import { clientIp, jsonError, rateLimit } from "@/lib/security";

/**
 * For the slicer on the shop PC: 3DPAS orders waiting for a quote, oldest first, each with a
 * one-hour download link to the customer's file. ?status=paid lists paid orders to print instead.
 */
export async function GET(req: Request) {
  if (!(await rateLimit(`slicer:ip:${clientIp(req)}`, 120, 60))) return jsonError("Slow down", 429);
  if (!slicerAuthorized(req)) return jsonError("Unauthorized", 401);
  const status = new URL(req.url).searchParams.get("status") ?? "quoting";
  if (!["quoting", "review", "paid", "printing"].includes(status)) return jsonError("Unknown status", 400);

  const db = adminClient();
  const { data, error } = await db.from("print_orders")
    .select("id,file_path,file_name,file_bytes,colours,quantity,notes,status,created_at")
    .eq("status", status).order("created_at", { ascending: true }).limit(20);
  if (error) { console.error("slicer jobs", error.code, error.message); return jsonError(`Could not load orders (${error.code ?? "db"})`, 500); }

  const jobs = await Promise.all((data ?? []).map(async ({ file_path, ...o }) => {
    const { data: s } = await db.storage.from("print-uploads").createSignedUrl(file_path, 3600);
    return { ...o, ext: file_path.split(".").pop(), download_url: s?.signedUrl ?? null };
  }));
  return NextResponse.json({ jobs });
}
