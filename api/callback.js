const { setStatus, backend } = require("../lib/store");

module.exports = async (req, res) => {
  // GET = reachability ping. Open the callback URL in a browser:
  //  - JSON below  => reachable; Deployment Protection is NOT blocking it.
  //  - Vercel login page / 401 => Deployment Protection IS blocking PayHero.
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      endpoint: "callback",
      store: backend(), // "redis" (shared) or "memory" (not shared on Vercel)
      hint: "PayHero POSTs here. If you can see this JSON, the URL is reachable.",
    });
  }

  try {
    // Vercel auto-parses JSON bodies, but be defensive in case a raw string arrives.
    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch (e) { body = {}; }
    }
    body = body || {};

    const r = body.response || {};
    const ref = r.ExternalReference;

    // Shows up in Vercel's "Logs" tab so you can confirm PayHero actually hit this.
    console.log("PayHero callback received:", {
      store: backend(),
      ref: ref || null,
      resultCode: r.ResultCode,
      status: r.Status,
    });

    if (ref) {
      const ok = Number(r.ResultCode) === 0;
      await setStatus(
        ref,
        {
          status: r.Status || (ok ? "Success" : "Failed"),
          resultCode: r.ResultCode ?? null,
          checkoutRequestId: r.CheckoutRequestID || null,
          receipt: r.MpesaReceiptNumber || null,
          phone: r.Phone || null,
          amount: r.Amount ?? null,
          desc: r.ResultDesc || null,
        },
        60 * 60 * 24
      );
    } else {
      console.warn("PayHero callback had no ExternalReference. Body keys:", Object.keys(body));
    }
  } catch (err) {
    console.error("PayHero callback error:", err);
  }

  // Always 200 so PayHero doesn't keep retrying the webhook.
  res.status(200).json({ ok: true });
};
