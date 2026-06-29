/* Remembers payment status between the STK-push request, PayHero's callback,
   and the status check.

   - On a normal server (cPanel "Setup Node.js App", or `node app.js`) the app
     is ONE long-running process, so an in-memory store is shared across the
     pay -> callback -> status steps. No database needed.
   - On SERVERLESS (Vercel) each of those steps runs as a SEPARATE function
     instance that does NOT share memory. The in-memory store cannot connect
     them, so the callback's result is invisible to the status poll. On Vercel
     you MUST set Redis env vars (see below) or payments never confirm.

   backend() reports which store is active ("redis" or "memory"); /api/callback
   (GET) and /api/status?debug=1 surface it so you can diagnose Vercel quickly. */

const mem = new Map();

let client = null;
let tried = false;
let active = "memory";        // "memory" | "redis"

function pickEnv(names) {
  for (const n of names) { if (process.env[n]) return n; }
  return null;
}

function getRedis() {
  if (tried) return client;
  tried = true;

  // Vercel's Upstash/KV integration injects one of these pairs.
  const urlName   = pickEnv(["KV_REST_API_URL", "UPSTASH_REDIS_REST_URL"]);
  const tokenName = pickEnv(["KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_TOKEN"]);
  const url   = urlName ? process.env[urlName] : null;
  const token = tokenName ? process.env[tokenName] : null;

  if (url && token) {
    try {
      const { Redis } = require("@upstash/redis"); // loaded only when needed
      client = new Redis({ url: url, token: token });
      active = "redis";
    } catch (e) {
      client = null;
      console.warn("store: @upstash/redis unavailable, using in-memory store:", e.message);
    }
  } else {
    console.warn(
      "store: no Redis env vars found (KV_REST_API_URL/KV_REST_API_TOKEN or " +
      "UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN). Using in-memory store. " +
      "On Vercel this breaks the pay/callback/status handoff."
    );
  }
  return client;
}

// "redis" means the store is shared (works on Vercel); "memory" means per-process.
function backend() {
  getRedis();
  return active;
}

// Drop expired entries so the in-memory Map doesn't grow forever on a
// long-running process (the cPanel case the memory store is meant for).
function sweep() {
  const now = Date.now();
  for (const [key, entry] of mem) {
    if (entry.expiresAt && entry.expiresAt <= now) mem.delete(key);
  }
}

async function setStatus(reference, value, ttlSeconds) {
  const ttl = ttlSeconds || 1800;
  const r = getRedis();
  if (r) {
    await r.set("pay:" + reference, value, { ex: ttl });
  } else {
    mem.set(reference, { value: value, expiresAt: Date.now() + ttl * 1000 });
    if (mem.size > 500) sweep(); // cheap periodic cleanup
  }
}

async function getStatus(reference) {
  const r = getRedis();
  if (r) {
    return await r.get("pay:" + reference);
  }
  const entry = mem.get(reference);
  if (!entry) return null;
  if (entry.expiresAt && entry.expiresAt <= Date.now()) {
    mem.delete(reference); // lazy expiry on read
    return null;
  }
  return entry.value;
}

module.exports = { setStatus, getStatus, backend };
