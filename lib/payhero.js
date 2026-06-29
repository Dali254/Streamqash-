/* PayHero API client — Get Transaction Status endpoint.
   Used to actively poll PayHero when our local store doesn't have the result
   yet (callback hasn't arrived, or a serverless cold start lost the in-memory
   copy). This is the active-poll counterpart to the passive api/callback.js.

   Auth: reuses the SAME token pay.js uses — PAYHERO_AUTH (e.g. "Basic <token>").
   For flexibility it also accepts:
     - PAYHERO_BASIC_AUTH                            (token, with/without "Basic ")
     - PAYHERO_API_USERNAME + PAYHERO_API_PASSWORD  (we build the token)

   Uses global fetch (package.json already requires Node >= 18, like pay.js). */

const ENDPOINT = "https://backend.payhero.co.ke/api/v2/transaction-status";
const QUERY_KEY = "reference"; // the ExternalReference you sent on the pay request

function authHeader() {
  let token =
    process.env.PAYHERO_AUTH ||
    process.env.PAYHERO_BASIC_AUTH ||
    "";
  if (!token) {
    const u = process.env.PAYHERO_API_USERNAME;
    const p = process.env.PAYHERO_API_PASSWORD;
    if (u && p) token = "Basic " + Buffer.from(u + ":" + p).toString("base64");
  }
  if (!token) return null;
  return token.startsWith("Basic ") ? token : "Basic " + token;
}

// First non-null value among the candidate keys.
function pick(obj, keys) {
  for (const k of keys) {
    if (obj && obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return null;
}

/* Map PayHero's response into the SAME shape api/callback.js stores, so the
   frontend sees identical fields (status, receipt, desc...) whether the result
   came from the callback or from this poll. Defensive about field naming
   (Pascal / snake / camel) and nesting (flat or under transaction/response/data),
   since the live response shape isn't pinned down in the public docs. */
function normalize(json) {
  if (!json) return null;
  const t = json.transaction || json.response || json.data || json;

  const resultCode = pick(t, ["ResultCode", "result_code", "resultCode"]);
  const ok = Number(resultCode) === 0;

  let statusText = pick(t, ["Status", "status"]);
  if (typeof statusText !== "string") statusText = null; // ignore boolean top-level status

  return {
    status: statusText || (resultCode !== null ? (ok ? "Success" : "Failed") : "Pending"),
    resultCode: resultCode,
    checkoutRequestId: pick(t, ["CheckoutRequestID", "checkout_request_id", "checkoutRequestId"]),
    receipt: pick(t, ["MpesaReceiptNumber", "mpesa_receipt_number", "receipt"]),
    phone: pick(t, ["Phone", "phone"]),
    amount: pick(t, ["Amount", "amount"]),
    desc: pick(t, ["ResultDesc", "result_desc", "desc"]),
  };
}

async function getTransactionStatus(reference) {
  const auth = authHeader();
  if (!auth) return { ok: false, error: "PayHero auth not configured", data: null };
  if (!reference) return { ok: false, error: "Missing reference", data: null };

  const url = ENDPOINT + "?" + QUERY_KEY + "=" + encodeURIComponent(reference);
  try {
    const r = await fetch(url, {
      method: "GET",
      headers: { Authorization: auth, Accept: "application/json" },
    });
    const json = await r.json().catch(() => null);
    if (!r.ok) {
      return { ok: false, error: "PayHero HTTP " + r.status, status: r.status, data: null, rawJson: json };
    }
    return { ok: true, data: normalize(json), rawJson: json };
  } catch (e) {
    return { ok: false, error: e.message, data: null };
  }
}

module.exports = { getTransactionStatus, normalize };
