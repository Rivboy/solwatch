# SOLWATCH — Helius Key Proxy Design

## Why a proxy exists

The Helius API key must never ship in browser code: anyone could extract it and
burn Divine's 1M free credits/month (or worse, get the account banned). The PWA
therefore calls **our** endpoint, and the endpoint adds the key server-side.

```
Browser (PWA) ──POST /api/helius {jsonrpc, method, params}──▶ Cloudflare Worker
                                                                 │ allowlist check
                                                                 │ rate limit
                                                                 │ + HELIUS_API_KEY (secret)
                                                                 ▼
                                                    mainnet.helius-rpc.com
```

## Design rules

1. **Allowlist, not a tunnel.** Only the JSON-RPC methods SOLWATCH actually
   uses are forwarded (see `ALLOWED_METHODS` in worker.js). No generic URL
   forwarding, no other hosts, no GET. This stops the proxy becoming a free
   public Helius endpoint for strangers.
2. **Key as encrypted secret.** `HELIUS_API_KEY` is set via
   `wrangler secret put HELIUS_API_KEY` (or dashboard). It is never in this
   repo, never in wrangler.toml, never logged.
3. **Origin check.** Requests must come from the SOLWATCH origin(s)
   (`ALLOWED_ORIGINS` env, comma-separated). Note: Origin headers can be
   spoofed by non-browser clients — this is a speed bump, not auth. The real
   protections are the method allowlist + rate limit + Helius credit cap.
4. **Rate limiting.** Per-IP token bucket in the Worker (best-effort,
   per-isolate) plus Cloudflare dashboard rate-limiting rules when available.
   Default: 60 requests/min/IP, burst 20. Tune after real usage.
5. **Body discipline.** POST only, JSON only, max 64 KB body, single request
   (no JSON-RPC batch arrays — batching would bypass per-request limits).
6. **No caching of chain data.** Responses pass through with
   `Cache-Control: no-store`; stale chain data labelled fresh would break
   SOLWATCH's honesty rules. (Static app shell caching is the service
   worker's job, separate.)
7. **Errors stay honest.** Upstream errors pass through status + body so the
   app can label data unavailable and drop confidence, never invent numbers.
8. **Future auth.** If abuse appears: add a lightweight app token (rotated,
   low value — it only gates our proxy, not Helius) or Cloudflare Turnstile
   on first load. Not needed for v1 demo scale.

## Files

- `worker.js` — the Worker (code only, not deployed)
- `wrangler.toml.example` — config template; copy to `wrangler.toml`
  (gitignored) and fill in account/route. Secrets never go in this file.

## Deploy (when approved — no signup/deploy done yet)

```bash
npm i -g wrangler          # or npx wrangler
wrangler login             # Divine's Cloudflare account, free, no card
cp wrangler.toml.example wrangler.toml
wrangler secret put HELIUS_API_KEY   # paste key at prompt, never in chat/repo
wrangler deploy
```

Then set the app's Helius RPC URL to `https://<domain>/api/helius` and keep
public-RPC fallback labelled in UI.

## Credit budget sanity

Free plan: 1M credits/month, 10 req/s. A token scan ≈ 6–10 RPC calls, a
wallet scan ≈ 8. Even 1,000 scans/day ≈ 10k calls/day — well inside budget.
The rate limit above protects against one abuser draining it.

## Meko shared-memory route (`POST /meko`)

Same Worker, second secret: `MEKO_API_KEY` (encrypted secret, pasted by
Divine in Cloudflare dashboard — never in chat/repo/browser code).
Browser sends MCP `tools/call` JSON-RPC to `/meko`; Worker enforces origin
allowlist (default `https://solwatch.pages.dev` + `ALLOWED_ORIGINS`), rate
limit, 64 KB cap, and a tool allowlist — only `memory_add`,
`memory_search`, `datapack_list`. Destructive tools (delete/promote/etc.)
are refused. Worker performs the MCP `initialize` handshake internally
(session id stays server-side) and forwards to
`https://mcp.mekodata.ai/mcp` with `Authorization: Bearer <secret>`.
Missing secret → `500 Meko proxy not configured`; app then labels memory
"local only" and keeps working from its on-device cache.


## DAS launch-history methods (Phase 7, v2.1)

The allowlist also forwards exactly two read-only Helius DAS methods —
`getAssetsByCreator` and `getAssetsByAuthority` — used by module #1
(dev launch history, latest 20 assets per lookup, fungible outcomes
checked on DexScreener). They inherit the same origin check, per-IP
rate limit, 64 KB body cap and no-batch rule as every other method.
No other DAS surface is exposed: no `getAssetsByOwner`, `searchAssets`,
group enumeration, or write methods, so the proxy cannot be used as a
general DAS/Helius tunnel. DAS calls cost Helius credits per request;
the app caches them 5 minutes and only runs them when module #1 is
opened/run. If the Worker is not yet redeployed with these methods,
the app labels DAS unavailable and runs its bounded
parsed-transaction mint-creation fallback instead.
