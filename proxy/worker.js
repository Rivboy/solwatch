// SOLWATCH — Helius key proxy (Cloudflare Worker)
// Code only: not deployed. Key lives in the HELIUS_API_KEY encrypted secret.
// See PROXY.md for design rules.

const ALLOWED_METHODS = new Set([
  "getHealth",
  "getSlot",
  "getBalance",
  "getAccountInfo",
  "getMultipleAccounts",
  "getTokenSupply",
  "getTokenLargestAccounts",
  "getTokenAccountsByOwner",
  "getSignaturesForAddress",
  "getTransaction",
  "getParsedTransaction",
  "getBlockHeight",
  "getLatestBlockhash",
]);

const MAX_BODY_BYTES = 64 * 1024;
const RATE_LIMIT_PER_MIN = 60;
const RATE_BURST = 20;

// Best-effort per-isolate token bucket. Cloudflare may run many isolates,
// so this is a speed bump; pair with dashboard rate-limiting rules.
const buckets = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const refillPerMs = RATE_LIMIT_PER_MIN / 60000;
  let b = buckets.get(ip);
  if (!b) {
    b = { tokens: RATE_BURST, last: now };
    buckets.set(ip, b);
  }
  b.tokens = Math.min(RATE_BURST, b.tokens + (now - b.last) * refillPerMs);
  b.last = now;
  if (b.tokens < 1) return true;
  b.tokens -= 1;
  if (buckets.size > 10000) buckets.clear(); // crude memory guard
  return false;
}

function jsonError(status, message) {
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32000, message } }),
    { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }
  );
}

export default {
  async fetch(request, env) {
    if (request.method !== "POST") return jsonError(405, "POST only");

    const allowedOrigins = (env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const origin = request.headers.get("Origin") || "";
    if (allowedOrigins.length && !allowedOrigins.includes(origin)) {
      return jsonError(403, "Origin not allowed");
    }

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (rateLimited(ip)) return jsonError(429, "Rate limited — slow down");

    const bodyText = await request.text();
    if (bodyText.length > MAX_BODY_BYTES) return jsonError(413, "Body too large");

    let payload;
    try {
      payload = JSON.parse(bodyText);
    } catch {
      return jsonError(400, "Invalid JSON");
    }
    if (Array.isArray(payload)) return jsonError(400, "Batch requests not allowed");
    if (!payload || typeof payload.method !== "string" || !ALLOWED_METHODS.has(payload.method)) {
      return jsonError(403, "Method not allowed");
    }
    if (!env.HELIUS_API_KEY) return jsonError(500, "Proxy not configured");

    const upstream = await fetch(
      `https://mainnet.helius-rpc.com/?api-key=${env.HELIUS_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: payload.id ?? 1,
          method: payload.method,
          params: payload.params ?? [],
        }),
      }
    );

    // Pass status/body through honestly; never cache chain data.
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  },
};
