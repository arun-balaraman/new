import "./globals.css";
import Link from "next/link";
import type { Metadata } from "next";
import { getUser, getProfile } from "@/lib/supabase-server";
import { DESIGN_ENGINE } from "@/lib/env";

export const metadata: Metadata = {
  title: "Filamint: new 3D models every day, and your ideas designed for print",
  description: "See the 3D models we design every day, describe your own idea to get a print-ready design, watch it print in 3D, and send it to our printer.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser().catch(() => null);
  const profile = user ? await getProfile(user.id).catch(() => null) : null;
  return (
    <html lang="en-AU">
      <body>
        <header className="nav"><div className="wrap">
          <Link href="/" className="logo">fila<span>mint</span></Link>
          <Link href="/make" className="link"><span className="hide-sm">Make it now</span><span className="only-sm">Make</span></Link>
          <Link href="/ideas" className="link"><span className="hide-sm">Your ideas</span><span className="only-sm">Ideas</span></Link>
          <Link href="/print" className="link"><span className="hide-sm">Your prints</span><span className="only-sm">Prints</span></Link>
          {DESIGN_ENGINE === "meshy" && <Link href="/create" className="link hide-sm">Photo to 3D</Link>}
          <Link href="/store" className="link hide-xs">Store</Link>
          <Link href="/pricing" className="link hide-sm">Pricing</Link>
          {profile?.is_admin && <Link href="/admin" className="link">Admin</Link>}
          <div className="spacer" />
          {user
            ? <Link href="/account" className="btn ghost sm">Account</Link>
            : <Link href="/login" className="btn sm">Sign in</Link>}
        </div></header>
        <main>{children}</main>
        <footer><div className="wrap">© {new Date().getFullYear()} Filamint · Prices in AUD incl. GST where applicable · <Link href="/pricing">Pricing</Link></div></footer>
      </body>
    </html>
  );
}
