import { safeNext, emailOtpType } from "@/lib/safe-next";

export const metadata = { title: "Finish signing in · Filamint" };

// The email link opens this page. Signing in only happens when the person presses the button,
// so link scanners in mail apps (which open links but never press buttons) can't use it up.
// It works in any browser, not just the one where the link was requested.
export default async function Confirm({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const tokenHash = sp.token_hash ?? "";
  return (
    <div className="wrap" style={{ maxWidth: 440, padding: "70px 20px" }}>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Finish signing in</h2>
        {tokenHash ? (
          <form method="post" action="/auth/confirm/verify">
            <input type="hidden" name="token_hash" value={tokenHash} />
            <input type="hidden" name="type" value={emailOtpType(sp.type)} />
            {sp.next ? <input type="hidden" name="next" value={safeNext(sp.next)} /> : null}
            <p className="muted small">Press the button to sign in to Filamint.</p>
            <button className="btn" style={{ width: "100%" }}>Sign me in</button>
          </form>
        ) : (
          <div className="alert err small">This sign-in link is incomplete. <a href="/login">Get a new link</a>.</div>
        )}
      </div>
    </div>
  );
}
