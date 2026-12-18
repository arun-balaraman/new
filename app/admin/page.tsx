import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { adminClient } from "@/lib/supabase-server";
import AdminPanel from "./AdminPanel";

export const dynamic = "force-dynamic";

export default async function Admin() {
  if (!(await requireAdmin())) notFound(); // hide the page entirely from non-admins
  const db = adminClient();
  const { data: products } = await db.from("products").select("id,title,price_cents,published,created_at").order("created_at", { ascending: false });
  const { count: sales } = await db.from("purchases").select("id", { count: "exact", head: true });
  const { count: subs } = await db.from("profiles").select("id", { count: "exact", head: true }).eq("subscription_status", "active");
  const { count: users } = await db.from("profiles").select("id", { count: "exact", head: true });
  return (
    <div className="wrap" style={{ padding: "40px 20px" }}>
      <h1>Admin</h1>
      <div className="grid" style={{ marginBottom: 24 }}>
        <div className="card"><div className="muted small">Users</div><div className="price">{users ?? 0}</div></div>
        <div className="card"><div className="muted small">Active subscribers</div><div className="price">{subs ?? 0}</div></div>
        <div className="card"><div className="muted small">Files sold</div><div className="price">{sales ?? 0}</div></div>
      </div>
      <AdminPanel products={products ?? []} />
    </div>
  );
}
