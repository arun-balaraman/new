# Filamint

Turn a photo or a sentence into a print-ready 3D model, and sell curated print files.

- Sign in with Google or an emailed link (Supabase Auth)
- 3 free AI models per account, then **$2 AUD/month** (Stripe subscription, fair-use cap 30/month)
- Store: downloadable print files at **$2 AUD each** (Stripe Checkout), uploaded by you on `/admin`
- Hosting: Vercel Hobby (free) + Supabase Free + Stripe (no monthly fee, per-transaction fees only) + Meshy AI (generation credits)

## Setup (about 30 minutes)

### 1. Supabase (database, sign-in, file storage)
1. Create a free project at https://supabase.com (region: Sydney).
2. SQL Editor → New query → paste all of `supabase/schema.sql` → Run.
3. Project Settings → API: copy the **Project URL**, the **anon public** key and the **service_role** key.
4. Authentication → URL Configuration: set Site URL to your Vercel URL and add `https://YOUR-SITE/auth/callback` to Redirect URLs.
5. (Optional) Authentication → Providers → Google: enable it with a Google OAuth client. Email links work without this.
6. (Recommended) Authentication → Attack Protection: turn on CAPTCHA (Cloudflare Turnstile is free) to stop people creating many accounts for free models.

### 2. Stripe (payments)
1. Create an account at https://stripe.com with Australia as the country. Stay in **Test mode** until everything works.
2. Product catalogue → Add product "Filamint Maker", recurring price **2.00 AUD monthly**. Copy the price ID (`price_...`).
3. Developers → API keys: copy the **Secret key** (`sk_...`).
4. Developers → Webhooks → Add endpoint `https://YOUR-SITE/api/stripe/webhook` with events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`.
   Copy the **Signing secret** (`whsec_...`).
5. Settings → Billing → Customer portal: turn it on (lets customers cancel themselves).

### 3. Meshy (the AI that makes the 3D models)
Create an account at https://www.meshy.ai, then API → create a key. Generation uses Meshy credits, which is why subscribers have a monthly fair-use cap (`SUBSCRIBER_MONTHLY_MODELS`).

### 4. Vercel (hosting)
1. https://vercel.com → sign in with GitHub → Import this repository.
2. Add every variable from `.env.example` under Settings → Environment Variables. `NEXT_PUBLIC_SITE_URL` is your Vercel URL (e.g. `https://filamint.vercel.app`).
3. Deploy, then put that URL into Supabase (step 1.4) and Stripe (step 2.4).

### 5. Make yourself admin
Sign in once on the live site, then in Supabase SQL Editor run:
```sql
update public.profiles set is_admin = true where email = 'your@email.com';
```
Now `/admin` lets you upload STL/3MF/OBJ/STEP/ZIP files with a preview picture and price.

### 6. Go live
Test a free model, a subscription and a store purchase with card `4242 4242 4242 4242`. Then switch Stripe to Live mode, create the live price and webhook, and replace the three Stripe variables in Vercel.

## Security design
- **Quota and paid access are enforced on the server.** `reserve_generation` in Postgres locks the user's row, counts their models and refuses past the limit in one transaction, so parallel requests can't bypass it. Only the server (service role) can call it.
- **Row-level security** on every table. Users can read only their own profile, models and purchases, and cannot write billing, admin or quota fields at all.
- **Private storage.** Model and store files live in private buckets. Downloads are 60-second signed URLs issued after an ownership/purchase check.
- **Stripe webhooks** are signature-verified, de-duplicated, and subscriptions are re-read from Stripe so out-of-order events can't grant access. Product prices come from the database, never from the browser, and the paid amount is checked.
- **Secrets** are only in server code (`lib/env.ts` is `server-only`; the build fails if a browser component imports it).
- **Rate limiting** per user and per IP on generation, checkout, polling and downloads (fails closed).
- **CSRF:** every state-changing API checks the Origin header. Login redirects only allow same-site paths.
- **Headers:** CSP, HSTS, frame denial, nosniff. Uploaded filenames are never used as storage paths; only allow-listed file types are accepted; model downloads from the AI provider are restricted to its own hosts.
