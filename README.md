# Filamint

Show the 3D models you design every day, turn customers' ideas into print-ready designs, and sell curated print files.

- **Home page:** a gallery of the models the 3D model designer project makes each day, grouped by day
- **Your ideas (`/ideas`):** customers describe an idea in a text box and get a generated design. Each idea is saved as its own request with every version kept, so they can come back and change it. Every new idea and change is passed to the 3D model designer project.
- Sign in with Google or an emailed link (Supabase Auth)
- **3 free designs or changes per user per day** (resets at midnight Sydney time), then **$5 AUD/month for unlimited** (Stripe subscription)
- Store: downloadable print files, **free for now** (`STORE_FREE`, default on; set `STORE_FREE=false` to charge the stored price, $2 AUD each, through Stripe Checkout again), uploaded by you on `/admin`. A "Buy us a coffee" tip button (Stripe, $3/$5/$10 AUD) shows on the store while it is free; set `NEXT_PUBLIC_COFFEE_URL` to link a Buy Me a Coffee or Ko-fi page instead
- **Idea to print:** after a customer sends an idea, a countdown shows when it should be ready (`DESIGN_ETA_MINUTES`, default 30). When the design lands, **View and print** (`/ideas/<id>`) shows it printing layer by layer on a Bambu build plate in 3D. The customer picks a PETG colour for each part and how many, sees a rough price, and presses **Send to print**, which creates a normal print order on **Your prints** (`/print`) for slicing, quoting and payment. Separate STL parts in a zip are laid out side by side in one STL for the slicer; a 3MF in the zip is sent as it is.
- Hosting: Vercel Hobby (free) + Supabase Free + Stripe (no monthly fee, per-transaction fees only) + Meshy AI (generation credits)

## Setup (about 30 minutes)

### 1. Supabase (database, sign-in, file storage)
1. Create a free project at https://supabase.com (region: Sydney).
2. SQL Editor → New query → paste all of `supabase/schema.sql` → Run. Then do the same with `supabase/002_ideas_and_daily_models.sql`. (Already set up? Just run the 002 file.)
3. Project Settings → API: copy the **Project URL**, the **anon public** key and the **service_role** key.
4. Authentication → URL Configuration: set Site URL to your Vercel URL and add `https://YOUR-SITE/auth/callback` to Redirect URLs.
   Then Authentication → Emails (Templates): in both **Confirm signup** and **Magic Link**, replace the message with:
   ```html
   <h2>Sign in to Filamint</h2>
   <p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">Sign in to Filamint</a></p>
   <p>Or type this code on the sign-in page: <strong>{{ .Token }}</strong></p>
   ```
   This makes email links work when opened on a different device or mail app than the one that asked for them.
5. (Optional) Authentication → Providers → Google: enable it with a Google OAuth client. Email links work without this.
6. (Recommended) Authentication → Attack Protection: turn on CAPTCHA (Cloudflare Turnstile is free) to stop people creating many accounts for free models.

### 2. Stripe (payments)
1. Create an account at https://stripe.com with Australia as the country. Stay in **Test mode** until everything works.
2. Product catalogue → Add product "Filamint Unlimited", recurring price **5.00 AUD monthly**. Copy the price ID (`price_...`). (If you already made the old 2 AUD price, add a new 5 AUD price and put its ID in `STRIPE_SUBSCRIPTION_PRICE_ID`. Stripe prices can't be edited.)
3. Developers → API keys: copy the **Secret key** (`sk_...`).
4. Developers → Webhooks → Add endpoint `https://YOUR-SITE/api/stripe/webhook` with events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`.
   Copy the **Signing secret** (`whsec_...`).
5. Settings → Billing → Customer portal: turn it on (lets customers cancel themselves).

### 3. Meshy (the AI that makes the 3D models)
Create an account at https://www.meshy.ai, then API → create a key. Every design or change uses Meshy credits. Subscribers are unlimited by default; if costs get too high, set `SUBSCRIBER_MONTHLY_MODELS` (e.g. 100) as a fair-use cap per 30 days.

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

### 6. Connect the 3D model designer project
Set `DESIGNER_API_KEY` in Vercel to a long random string (`openssl rand -hex 32`). The designer project uses it as `Authorization: Bearer <key>` for these endpoints. They are off until the key is set.

**Publish a model to the home page** (do this for each model made that day):
```bash
curl -X POST https://YOUR-SITE/api/designer/models \
  -H "Authorization: Bearer $DESIGNER_API_KEY" \
  -F title="Low-poly fox phone stand" \
  -F description="Prints without supports, 2 h on a 0.4 mm nozzle" \
  -F image=@fox.png \
  -F source_ref=fox-2026-12-08      # optional: your id; sending it again updates the same entry
# optional: -F made_on=2026-12-08   -F product_id=<store product id to link "Get the print file">
```
Hide one again with `DELETE /api/designer/models?source_ref=fox-2026-12-08`.

**Sell models in the Store.** Put a batch on sale at $2 AUD each and add them to the gallery in one go
(`POST`/`PUT /api/designer/products` under the hood, same as /admin but with the designer key):
```bash
FILAMINT_URL=https://YOUR-SITE DESIGNER_API_KEY=... node scripts/designer/publish-store.mjs <folder> [--dry-run]
```
`<folder>` holds `manifest.json` (title, description, made_on, price_aud, file, preview per model) plus the zips and
pictures it names. Progress is saved in `published.json`, so re-running only does what's left.

**Pick up customer ideas.** Each idea is a request with its versions:
```bash
curl "https://YOUR-SITE/api/designer/requests?since=2026-12-08T00:00:00Z" -H "Authorization: Bearer $DESIGNER_API_KEY"
```
Returns `requests[]` with `id`, `customer_id`, `title`, `latest_prompt`, `revision_count`, `designer_status`, `updated_at` and `revisions[]` (prompt and status of each version), oldest change first. Pass the last `updated_at` you saw as `since` next time. A customer change sets the request back to `new`.

Tell the customer where it stands (shown on their `/ideas` page):
```bash
curl -X PATCH https://YOUR-SITE/api/designer/requests/<id> -H "Authorization: Bearer $DESIGNER_API_KEY" \
  -H "Content-Type: application/json" -d '{"status":"in_progress","note":"Adding screw holes now"}'
```
`status` is `new`, `in_progress` or `done`.

**Instant push (optional).** Set `DESIGNER_WEBHOOK_URL` and every new idea or change is POSTed there as JSON (`type`, `request_id`, `revision`, `customer_id`, `prompt`, `generation_id`, `created_at`), with header `X-Filamint-Signature: sha256=<HMAC-SHA256 of the body using DESIGNER_API_KEY>`. If a push fails, the pull endpoint above still has everything.

### Claude as the designer (default)
With `DESIGN_ENGINE=claude` (the default), nothing goes to Meshy. Each idea or change waits in a queue and shows "In the design queue" to the customer. Photo to 3D is hidden. Claude works the queue like this:
```bash
export FILAMINT_URL=https://YOUR-SITE DESIGNER_API_KEY=...
node scripts/designer/sync-ideas.mjs ideas/        # one folder per idea + QUEUE.md of ideas waiting for a design
# ...Claude designs the newest version of each queued idea (STEP + STL)...
node scripts/designer/upload-design.mjs <request-id> design.zip "Note to the customer"
```
The upload goes straight to private storage, and the customer's newest version gets a Download button. To go back to instant AI models, set `DESIGN_ENGINE=meshy` and `MESHY_API_KEY`.

### Instant tools (`/make`)
Eight designs customers make themselves with no waiting: name sign, keyring, storage box, wall hook, phone stand, plant pot, coaster and shelf bracket. The customer's own browser builds the 3D model as they type, so there is no AI, no queue, no designer computer and no cost per design. When they save, the server builds the same design again from the settings and puts a zip (3MF, STL and print settings) in their account, ready for the colour picker and the printer. A save counts as one of the day's designs. No database change or new environment variable is needed.

- `lib/instant/tools.ts` holds the tools. To add one, write its fields and `build()`, add it to `TOOLS`, and add a 640 x 480 picture at `public/instant/previews/<id>.jpg`.
- `lib/instant/match.ts` points a typed idea to a tool. Ideas that no tool fits still go to the designer queue.
- `npm run test:instant` builds every tool across its settings and checks that each result is a solid, printable model that fits the plate.

These files are meshes, so there is no STEP file in the zip. The fonts are under the SIL Open Font License, and the geometry engine is [Manifold](https://github.com/elalish/manifold) (Apache-2.0).

### 3D Print as a Service (3DPAS, `/print`)
Customers upload their own STL, 3MF or OBJ, pick up to 4 PETG colours, and get a quote from real slicing results.

1. Run `supabase/003_print_orders.sql` in the Supabase SQL Editor (adds `print_orders` and the private `print-uploads` bucket).
2. Optional: set `SLICER_API_KEY` in Vercel (else `DESIGNER_API_KEY` is used).
3. On the PC with Bambu Studio, make a work folder with a `slicer.json`:
   ```json
   { "FILAMINT_URL": "https://YOUR-SITE", "SLICER_API_KEY": "...",
     "BAMBU_STUDIO": "C:\\Program Files\\Bambu Studio\\bambu-studio.exe",
     "SLICER_MACHINE": "C:\\...\\machine.json", "SLICER_PROCESS": "C:\\...\\process.json", "SLICER_FILAMENT": "C:\\...\\petg.json" }
   ```
   Check it with `node scripts/slicer/slice-orders.mjs --test some-model.stl`, then run `node scripts/slicer/slice-orders.mjs <work-folder>` on a schedule (e.g. Task Scheduler every 10 minutes).
4. Each run downloads waiting orders, slices them headless, and posts grams and print time to `POST /api/slicer/jobs/<id>`. The server prices it and the customer sees "Accept and pay". Files that fail to slice go to `review`; quote them by hand with the same endpoint (`{"grams":..,"seconds":..}`).
5. Paid orders: `GET /api/slicer/jobs?status=paid`. Move them on with `{"status":"printing"|"ready"|"shipped","note":"..."}`. The sliced `.gcode.3mf` is kept in `<work-folder>/<order-id>/`.

**Price** (all in `lib/print-pricing.ts`): filament (grams × 1.15 waste × Jaycar slic3D PETG $17.95/kg) + electricity (hours × 0.15 kW × $0.30/kWh) + printer running cost ($0.50/print hour) + $4 handling per order + $1.50 per extra colour, then 50% markup, rounded up to 50c, minimum $12, then $10 flat postage (no markup on postage).

### Something not working?
Open `https://YOUR-SITE/api/health`. It shows, as yes/no only, which environment variables are set and which database files have been run. In Vercel, check that each variable is ticked for **Preview** as well as **Production**, or preview links will show "Internal Server Error". After changing variables, redeploy.

### 7. Go live
Test three free ideas (the fourth should ask you to upgrade), a change to an idea, a subscription and a store purchase with card `4242 4242 4242 4242`. Then switch Stripe to Live mode, create the live price and webhook, and replace the three Stripe variables in Vercel.

## Security design
- **Quota and paid access are enforced on the server.** `reserve_design_change` in Postgres locks the user's row, counts today's designs and changes and refuses past the limit in one transaction, so parallel requests can't bypass it. It also checks that a change belongs to the customer's own idea. Only the server (service role) can call it. Failed designs don't count.
- **Designer feed** endpoints need the `DESIGNER_API_KEY` bearer token (compared in constant time, at least 24 characters, or the feed stays off), are rate limited, and only accept PNG/JPEG/WebP images up to 5 MB stored under random names.
- **Row-level security** on every table. Users can read only their own profile, models and purchases, and cannot write billing, admin or quota fields at all.
- **Private storage.** Model and store files live in private buckets. Downloads are 60-second signed URLs issued after an ownership/purchase check.
- **Stripe webhooks** are signature-verified, de-duplicated, and subscriptions are re-read from Stripe so out-of-order events can't grant access. Product prices come from the database, never from the browser, and the paid amount is checked.
- **Secrets** are only in server code (`lib/env.ts` is `server-only`; the build fails if a browser component imports it).
- **Rate limiting** per user and per IP on generation, checkout, polling and downloads (fails closed).
- **CSRF:** every state-changing API checks the Origin header. Login redirects only allow same-site paths.
- **Headers:** CSP, HSTS, frame denial, nosniff. Uploaded filenames are never used as storage paths; only allow-listed file types are accepted; model downloads from the AI provider are restricted to its own hosts.
