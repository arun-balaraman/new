import PayButton from "@/components/PayButton";
import CoffeeButton from "@/components/CoffeeButton";
import { COFFEE_URL, STORE_FREE, TIP_AMOUNTS_CENTS } from "@/lib/store";
import { adminClient, getUser } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export default async function Store({ searchParams }: { searchParams: Promise<{ bought?: string; thanks?: string }> }) {
  const { bought, thanks } = await searchParams;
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
      <p className="muted">{STORE_FREE
        ? "Tested, ready-to-slice files. Free to download, no account needed. A new design lands every morning."
        : "Tested, ready-to-slice files. $2 AUD each, yours to download whenever you like."}</p>
      {STORE_FREE && (
        <div className="card" style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", margin: "16px 0", padding: 16 }}>
          <span className="muted small">Enjoying the free files? A coffee keeps the daily designs coming.</span>
          <CoffeeButton externalUrl={COFFEE_URL} amounts={TIP_AMOUNTS_CENTS} />
        </div>
      )}
      {thanks && <div className="alert ok">Thank you for the coffee! It really does keep the designs coming.</div>}
      {bought && <div className="alert ok">Thanks! Your file will unlock as soon as payment confirms (usually a few seconds). Refresh if the button hasn&apos;t changed.</div>}
      {!products?.length && <div className="card"><p className="muted">New files are coming soon.</p></div>}
      <div className="grid">
        {products?.map((p) => (
          <div className="card product" key={p.id}>
            {p.preview_path ? <img src={previewUrl(p.preview_path)} alt={p.title} loading="lazy" /> : <div className="thumb">🧩</div>}
            <h3>{p.title}</h3>
            {p.description && <p className="muted small">{p.description}</p>}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <strong>{STORE_FREE ? "Free" : `$${(p.price_cents / 100).toFixed(2)} AUD`}</strong>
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
