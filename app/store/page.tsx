import { STORE_FREE } from "@/lib/store";
import PayButton from "@/components/PayButton";
import { adminClient, getUser } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export default async function Store({ searchParams }: { searchParams: Promise<{ bought?: string }> }) {
  const { bought } = await searchParams;
  const user = await getUser();
  const db = adminClient();
  const { data: products } = await db.from("products")
    .select("id,title,description,price_cents,preview_path").eq("published", true).order("created_at", { ascending: false });
  const owned = new Set<string>();
  if (user) {
    const { data } = await db.from("purchases").select("product_id").eq("user_id", user.id);
    data?.forEach((p) => owned.add(p.product_id));
  }
  const previewUrl = (p: string) => db.storage.from("previews").getPublicUrl(p).data.publicUrl;

  return (
    <div className="wrap" style={{ padding: "40px 20px" }}>
      <h1 style={{ marginBottom: 4 }}>Print file store</h1>
      <p className="muted">{STORE_FREE ? "Tested, ready-to-slice files. Free to download for now, no account needed." : "Tested, ready-to-slice files. $2 AUD each, yours to download whenever you like."}</p>
      {bought && <div className="alert ok">Thanks! Your file will unlock as soon as payment confirms (usually a few seconds). Refresh if the button hasn&apos;t changed.</div>}
      {!products?.length && <div className="card"><p className="muted">New files are coming soon.</p></div>}
      <div className="grid">
        {products?.map((p) => (
          <div className="card product" key={p.id}>
            {p.preview_path ? <img src={previewUrl(p.preview_path)} alt={p.title} loading="lazy" /> : <div className="thumb">🧩</div>}
            <h3>{p.title}</h3>
            {p.description && <p className="muted small">{p.description}</p>}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              {STORE_FREE ? <span className="badge ok">Free</span> : <strong>${(p.price_cents / 100).toFixed(2)} AUD</strong>}
              {STORE_FREE || owned.has(p.id)
                ? <a className="btn sm" href={`/api/store/${p.id}/download`}>Download</a>
                : <PayButton className="btn sm" endpoint="/api/checkout/product" body={{ productId: p.id }} label="Buy" />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
