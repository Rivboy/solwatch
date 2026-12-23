# SOLWATCH — Play Store route

Status 23 Dec 2026: installable PWA done (manifest + service worker + icons + install prompt).
Nothing submitted, nothing paid. This file is the checklist for the Play Store step.

## What Divine must do himself (cannot be delegated)
- [ ] Create Google Play developer account at play.google.com/console — **$25 one-time fee**, paid by Divine.
- [ ] Identity verification with Google (government ID) — Divine only.
- [ ] Decide developer name shown publicly (e.g. "CollinByte" or "Collins Divine") — it is public on the listing.
- [ ] Final go-ahead before any submission.

## Packaging route (Muse builds, Divine uploads)
Two honest options; TWA recommended first because SOLWATCH is already a PWA:

1. **Bubblewrap / Trusted Web Activity (recommended)**
   - Host the PWA at a public HTTPS URL (required for TWA + install prompt).
   - Bubblewrap wraps it into an Android App Bundle (.aab) with Digital Asset Links verification.
   - Pros: one codebase, updates ship by updating the website. Cons: needs the hosted URL live during review.
2. **Capacitor**
   - Wraps the same web code in a native shell; needed later for home-screen widget, push notifications, background alerts.
   - Pros: native features. Cons: every update = new .aab upload + review.

Either way: no Android Studio needed on Divine's phone; Muse builds the .aab, Divine uploads it in Play Console.

## Signing key custody — critical
- The upload keystore (.jks) + passwords sign every future update. **Lose it and the app can never be updated under the same listing.**
- Muse generates it, Divine stores the backup (password manager / offline copy). Never in chat, never in the GitHub repo, never committed anywhere.
- Enrol in Play App Signing (Google holds the final signing key; upload key can be reset by support if lost).

## Listing copy (honest, review-safe)
- **Title:** SOLWATCH — Solana Wallet Monitor (30 chars max, check at submission)
- **Short description:** Read-only on-chain monitoring for Solana tokens and dev wallets, with evidence for every alert.
- **Full description points:** token scanner (authority, holders, liquidity), dev wallet watch + revival alerts,
  transparent risk score with factor breakdown, 30-token market board, cross-chain BSC watch.
  Explicitly: read-only, never asks for seed phrase/private key, no trading, no financial advice,
  risk score is observed risk factors — not a prediction or guarantee.
- **Avoid words:** "predict dumps", "guaranteed", "profit", "signals to buy/sell". Crypto apps get extra review;
  monitoring/analytics framing with honest limits is the safe lane.

## Assets needed
- [ ] App icon 512×512 (have: icons/icon-512.png)
- [ ] Feature graphic 1024×500 (to make)
- [ ] Phone screenshots ×4–8 (scanner, wallet watch, risk breakdown, market board, exposure guard)
- [ ] Privacy policy at a public URL (required even though v1 collects nothing server-side:
      state local-only storage, public APIs queried — Solana/BSC RPC, DexScreener, CoinGecko — no accounts, no tracking)
- [ ] Data safety form: no data collected/shared (true for current build; revisit if Helius proxy/accounts added)
- [ ] Content rating questionnaire; target audience 18+ (crypto/finance)
- [ ] Category: Finance

## Before submission
- [ ] Host PWA on public HTTPS, verify install prompt + offline shell on a real Android phone
- [ ] Test .aab internal-testing track first (Divine installs from Play, checks scans live)
- [ ] Remove/avoid any test keys in the shipped build — Helius key stays server-side behind proxy, never in the app
- [ ] Version code/name scheme: start 1.0.0 (1)

## Costs summary
- Play developer account: $25 once (Divine).
- Hosting PWA: free tiers exist (no card routes preferred).
- Everything else above: $0.
