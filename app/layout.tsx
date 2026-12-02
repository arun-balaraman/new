import "./globals.css";
import Link from "next/link";
import type { Metadata } from "next";
import { getUser, getProfile } from "@/lib/supabase-server";

export const metadata: Metadata = {
  title: "Filamint: turn photos and ideas into 3D-printable models",
  description: "Generate print-ready 3D models from a photo or a sentence, and buy curated print files for $2 AUD.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser().catch(() => null);
  const profile = user ? await getProfile(user.id).catch(() => null) : null;
  return (
    <html lang="en-AU">
      <body>
        <header className="nav"><div className="wrap">
          <Link href="/" className="logo">fila<span>mint</span></Link>
          <Link href="/create" className="link">Create</Link>
          <Link href="/store" className="link">Store</Link>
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
