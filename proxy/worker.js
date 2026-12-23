// SOLWATCH — Helius + Meko key proxy and Phase 8 Telegram alerts backend
// (Cloudflare Worker). Keys live only in encrypted secrets:
// HELIUS_API_KEY / MEKO_API_KEY / TELEGRAM_BOT_TOKEN /
// TELEGRAM_WEBHOOK_SECRET. See PROXY.md for design rules and go-live steps.
import { createAlertsBackend } from "./alerts.mjs";

const alertsBackend = createAlertsBackend();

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
  // Phase 7 dev launch history (Helius DAS, read-only asset lookup).
  // Same origin/rate-limit/body protections as every method above;
  // no other DAS methods (no owner/group/search enumeration) are exposed.
  "getAssetsByCreator",
  "getAssetsByAuthority",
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


const MEKO_TOOLS = new Set(["memory_add", "memory_search", "datapack_list"]);
const DEFAULT_ORIGINS = ["https://solwatch.pages.dev"];

function corsHeaders(origin, allowed) {
  return allowed.includes(origin) ? {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  } : {};
}

// One MCP tools/call per request: proxy performs initialize handshake
// internally (session id never reaches browser), then forwards only
// allowlisted tools. Returns upstream Response.
async function mekoCall(env, payload) {
  const headers = {
    "Content-Type": "application/json",
    "Accept": "application/json, text/event-stream",
    "Authorization": `Bearer ${env.MEKO_API_KEY}`,
    "User-Agent": "meko-mcp-installer/1.0",
  };
  const init = await fetch("https://mcp.mekodata.ai/mcp", {
    method: "POST", headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: 0, method: "initialize",
      params: { protocolVersion: "2025-03-26", capabilities: {},
        clientInfo: { name: "solwatch-proxy", version: "2.2" } } }),
  });
  const session = init.headers.get("Mcp-Session-Id");
  if (session) headers["Mcp-Session-Id"] = session;
  await init.text().catch(() => "");
  if (session) {
    await fetch("https://mcp.mekodata.ai/mcp", { method: "POST", headers,
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) })
      .then((r) => r.text()).catch(() => "");
  }
  return fetch("https://mcp.mekodata.ai/mcp", {
    method: "POST", headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: payload.id ?? 1,
      method: "tools/call",
      params: { name: payload.params.name, arguments: payload.params.arguments || {} } }),
  });
}

export default {
  async fetch(request, env) {
    const allowedOrigins = [...DEFAULT_ORIGINS, ...(env.ALLOWED_ORIGINS || "")
      .split(",").map((s) => s.trim()).filter(Boolean)];
    const origin = request.headers.get("Origin") || "";
    const cors = corsHeaders(origin, allowedOrigins);
    const pathname = new URL(request.url).pathname;
    // Telegram webhook: server-to-server, no Origin header. Auth is the
    // X-Telegram-Bot-Api-Secret-Token header checked in alerts.mjs
    // against TELEGRAM_WEBHOOK_SECRET (set it — see PROXY.md).
    if (pathname === "/telegram/webhook") {
      if (request.method !== "POST") return jsonError(405, "POST only");
      return alertsBackend.handleWebhook(request, env);
    }
    if (request.method === "OPTIONS") {
      return allowedOrigins.includes(origin)
        ? new Response(null, { status: 204, headers: cors })
        : jsonError(403, "Origin not allowed");
    }
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    // Phase 8 app-facing watch API: same origin allowlist + per-IP rate
    // limit as the RPC proxy. Health is the only GET route.
    if (pathname === "/watch/health") {
      if (request.method !== "GET") return jsonError(405, "GET only");
      if (!allowedOrigins.includes(origin)) return jsonError(403, "Origin not allowed");
      if (rateLimited(ip)) return jsonError(429, "Rate limited — slow down");
      return new Response(JSON.stringify(alertsBackend.health(env)), {
        status: 200,
        headers: { "Content-Type": "application/json",
          "Cache-Control": "no-store", ...cors },
      });
    }
    if (pathname === "/watch/setup-webhook") {
      if (request.method !== "POST") return jsonError(405, "POST only");
      if (!allowedOrigins.includes(origin)) return jsonError(403, "Origin not allowed");
      if (rateLimited(ip)) return jsonError(429, "Rate limited — slow down");
      const webhookUrl = new URL(request.url).origin + "/telegram/webhook";
      const result = await alertsBackend.setupWebhook(env, webhookUrl)
        .catch(() => ({ ok: false, status: 502,
          error: "telegram setup failed — try again" }));
      return new Response(JSON.stringify(result), {
        status: result.status || 200,
        headers: { "Content-Type": "application/json",
          "Cache-Control": "no-store", ...cors },
      });
    }
    if (pathname === "/watch/register" || pathname === "/watch/status" ||
        pathname === "/watch/unregister") {
      if (request.method !== "POST") return jsonError(405, "POST only");
      if (!allowedOrigins.includes(origin)) return jsonError(403, "Origin not allowed");
      if (rateLimited(ip)) return jsonError(429, "Rate limited — slow down");
      return alertsBackend.handleWatchApi(request, env, pathname, cors);
    }
    if (request.method !== "POST") return jsonError(405, "POST only");
    if (!allowedOrigins.includes(origin)) return jsonError(403, "Origin not allowed");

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
    if (new URL(request.url).pathname === "/meko") {
      if (!payload || payload.method !== "tools/call" ||
          !payload.params || !MEKO_TOOLS.has(payload.params.name)) {
        return jsonError(403, "Meko tool not allowed");
      }
      if (!env.MEKO_API_KEY) return jsonError(500, "Meko proxy not configured");
      const up = await mekoCall(env, payload);
      return new Response(up.body, { status: up.status, headers: {
        "Content-Type": up.headers.get("Content-Type") || "application/json",
        "Cache-Control": "no-store", ...cors } });
    }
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
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors },
    });
  },

  // Phase 8 cron poll (wrangler.toml [triggers], every 2 minutes).
  // Polling, not webhooks: latency is "about every 2 minutes", and the
  // app/docs must never claim instant alerts. Failures log generically —
  // never chat ids, wallet labels, message text, or tokens.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      alertsBackend.runPollCycle(env)
        .then((summary) => {
          if (summary && summary.skipped) {
            console.log("SOLWATCH backend poll skipped: not configured");
          }
        })
        .catch(() => {
          console.error("SOLWATCH backend poll failed");
        })
    );
  },
};
