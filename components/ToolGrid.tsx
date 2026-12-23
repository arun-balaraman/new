import Link from "next/link";
import { TOOLS } from "@/lib/instant/tools";

export default function ToolGrid() {
  return (
    <div className="grid">
      {TOOLS.map((t) => (
        <Link key={t.id} href={`/make/${t.id}`} className="card product tool">
          <img src={`/instant/previews/${t.id}.jpg`} alt="" width={640} height={480} loading="lazy" />
          <h3>{t.name}</h3>
          <p className="muted small" style={{ margin: 0 }}>{t.blurb}</p>
        </Link>
      ))}
    </div>
  );
}
