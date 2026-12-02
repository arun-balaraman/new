import Link from "next/link";

export default function Home() {
  return (
    <div className="wrap">
      <section className="hero">
        <span className="badge ok">3 free models when you sign up</span>
        <h1 style={{ marginTop: 18 }}>From photo to <em>print-ready 3D</em><br />in about two minutes.</h1>
        <p>Upload a picture or describe an object. Filamint builds a clean, watertight mesh you can drop straight into your slicer.</p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <Link href="/create" className="btn">Create a model free</Link>
          <Link href="/store" className="btn ghost">Browse print files</Link>
        </div>
      </section>

      <section className="section">
        <h2>How it works</h2>
        <div className="grid steps">
          {[
            ["Add a photo or prompt", "A clear photo of one object works best. Or just type what you want, like “a low-poly fox phone stand”."],
            ["AI builds the mesh", "We generate a remeshed, printable model. You can leave the page and come back."],
            ["Download and print", "Grab the STL and slice it in Cura, PrusaSlicer, Bambu Studio or Orca."],
          ].map(([t, d], i) => (
            <div className="card" key={t}><div className="num">{i + 1}</div><h3>{t}</h3><p className="muted">{d}</p></div>
          ))}
        </div>
      </section>

      <section className="section">
        <h2>Simple pricing</h2>
        <div className="grid">
          <div className="card"><h3>Free</h3><div className="price">$0</div><p className="muted">3 AI models, yours to keep and print.</p></div>
          <div className="card" style={{ borderColor: "var(--mint)" }}><h3>Maker</h3><div className="price">$2 <small>AUD / month</small></div><p className="muted">Keep creating after your free models. Cancel any time.</p><Link className="btn" href="/pricing">Subscribe</Link></div>
          <div className="card"><h3>Store files</h3><div className="price">$2 <small>AUD each</small></div><p className="muted">Hand-tested print files. Buy once, download any time.</p><Link className="btn ghost" href="/store">Open store</Link></div>
        </div>
      </section>
    </div>
  );
}
