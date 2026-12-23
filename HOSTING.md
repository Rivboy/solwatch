# SOLWATCH — Free Hosting Comparison (PWA install + Play Store TWA)

Goal: public HTTPS host for the static PWA so (a) Divine/anyone can install it on
Android (install prompt + service worker need HTTPS), and (b) the same build can be
wrapped as a Trusted Web Activity (.aab) for Play Store. No card, no paid plan.

Requirements that decide it:
- HTTPS with a real certificate (all four qualify)
- Serves `manifest.webmanifest`, `sw.js`, icons at stable root paths
- Can serve `/.well-known/assetlinks.json` (TWA domain verification)
- Custom domain later without paying (all four allow, domain itself costs money)
- Room for the Helius key proxy (see `proxy/PROXY.md`) — a serverless function
  on the same platform avoids CORS and a second account

## Comparison (free tiers, checked from general knowledge Dec 2026 — verify live before signup)

| | GitHub Pages | Cloudflare Pages | Netlify | Vercel |
|---|---|---|---|---|
| Cost / card | Free, no card | Free, no card | Free, no card | Free Hobby, no card |
| Source | Public GitHub repo (private needs paid) | Git repo or direct upload | Git repo or drag-drop | Git repo |
| Bandwidth | ~100 GB/mo soft limit | Unlimited (fair use) | 100 GB/mo | 100 GB/mo |
| Builds | Static only, no build minutes issue | 500 builds/mo | 300 build min/mo | 100 GB / build limits |
| Serverless proxy | ❌ none — proxy must live elsewhere | ✅ Workers (100k req/day free) | ✅ Functions (125k req/mo free) | ✅ Functions (limits on Hobby) |
| Custom domain + HTTPS | ✅ free | ✅ free, DNS on Cloudflare | ✅ free | ✅ free |
| assetlinks.json | ✅ (`.well-known/` works, add `.nojekyll`) | ✅ | ✅ | ✅ |
| Commercial use | Allowed | Allowed | Allowed | ⚠️ Hobby is non-commercial only — a monetised Play Store app would breach terms |
| Nigeria availability | Yes | Yes | Yes | Yes |
| Gotchas | Repo must be public; no headers control; no functions | Dashboard is busier; Workers KV/rate-limit config to learn | Free tier pauses site if limits exceeded | Hobby non-commercial clause; function duration limits |

## Recommendation: Cloudflare Pages (+ Worker proxy)

1. **One account does both jobs** — Pages hosts the PWA, a Worker on the same
   domain (`/api/helius`) holds the Helius key server-side. Same-origin means
   no CORS fights and the key never reaches the browser.
2. **Unlimited bandwidth** on free tier — a hackathon demo going semi-viral
   won't pause the site (Netlify/Vercel risk).
3. **No commercial-use trap** like Vercel Hobby — SOLWATCH can grow into a
   paid product later without a forced migration.
4. TWA-ready: assetlinks.json, custom domain and HTTPS all supported.

Runner-up: **GitHub Pages** if we want the public repo + demo from one place
for hackathon judges — but then the Helius proxy still needs Cloudflare/Netlify,
splitting accounts. A good hybrid: code on GitHub (judges), deploy from that
same repo via Cloudflare Pages (users). That is the plan.

## Deploy steps (when Divine gives go-ahead — nothing deployed yet)

1. Push this repo to GitHub under Rivboy (public).
2. Cloudflare account (free, email signup, no card) → Pages → connect repo →
   build command: none (static), output dir: `/`.
3. Verify: site loads over HTTPS, manifest + icons resolve, install prompt
   appears on Android Chrome, service worker registers.
4. Deploy `proxy/worker.js` as a Worker routed at `yourdomain/api/helius`,
   set `HELIUS_API_KEY` as an encrypted secret (never in code/repo).
5. Point app.js RPC URL at the proxy for holder/parsed-tx calls; keep public
   RPC fallback labelled.
6. For Play Store: Bubblewrap TWA against the live URL, publish
   `/.well-known/assetlinks.json` with the signing-key fingerprint
   (see PLAYSTORE.md).
