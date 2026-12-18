import Link from "next/link";
import { getUser, userClient } from "@/lib/supabase-server";
import { PRINT_PRICING } from "@/lib/print-pricing";
import PrintOrders, { type PrintOrder } from "./PrintOrders";

export const dynamic = "force-dynamic";

export const metadata = { title: "Your prints · Filamint" };

const HOW = [
  ["Open your design", "When the timer on Your ideas finishes, press View and print to watch your design print in 3D."],
  ["Pick your colours", "Up to 4 PETG colours, shown on the model as you choose, and how many you want."],
  ["We slice it", "Your file goes through Bambu Studio on our Bambu Lab printer's settings, so the quote uses the real filament and print time."],
  ["Pay and we print", "Accept the quote here, pay securely with Stripe, and we print, check and send it."],
];

export default async function PrintPage({ searchParams }: { searchParams: Promise<{ paid?: string }> }) {
  const { paid } = await searchParams;
  const user = await getUser();
  const intro = (
    <>
      <h1 style={{ marginBottom: 6 }}>Your prints</h1>
      <p className="muted" style={{ marginTop: 0, maxWidth: 700 }}>Prints start from your designs: open a finished idea, pick colours and press Send to print. We print in PETG on a Bambu Lab printer, and your price comes from slicing the actual file.</p>
      <div className="grid steps" style={{ margin: "26px 0" }}>
        {HOW.map(([t, d], i) => (
          <div className="card" key={t}><div className="num">{i + 1}</div><h3>{t}</h3><p className="muted small" style={{ margin: 0 }}>{d}</p></div>
        ))}
      </div>
    </>
  );

  if (!user) {
    return (
      <div className="wrap" style={{ padding: "40px 20px" }}>
        {intro}
        <div className="card" style={{ maxWidth: 560 }}>
          <h3>See your prints</h3>
          <p className="muted small">Sign in to see your designs and print orders. Printing starts at ${PRINT_PRICING.minimumOrder.toFixed(2)} AUD, plus ${PRINT_PRICING.postage.toFixed(2)} flat postage.</p>
          <Link href="/login?next=/print" className="btn" style={{ width: "100%" }}>Sign in</Link>
        </div>
      </div>
    );
  }

  // RLS: only the customer's own orders come back.
  const { data, error } = await (await userClient()).from("print_orders")
    .select("id,file_name,colours,quantity,notes,est_grams,est_cents,status,sliced_grams,sliced_seconds,plates,shop_note,price_cents,quoted_at,paid_at,created_at,updated_at")
    .order("created_at", { ascending: false }).limit(50);

  const { count } = await (await userClient()).from("design_requests").select("id", { count: "exact", head: true });

  return (
    <div className="wrap" style={{ padding: "40px 20px" }}>
      {intro}
      {paid && <div className="alert ok">Thanks, your payment went through. We&apos;ll start printing soon and keep this page updated.</div>}
      {error && <div className="alert warn small">Print orders aren&apos;t switched on yet. The site owner needs to run the 003 database update.</div>}
      <PrintOrders initial={(data ?? []) as PrintOrder[]} hasIdeas={!!count} />
    </div>
  );
}
