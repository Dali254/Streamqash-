const { getStatus, setStatus } = require("../lib/store");
const { getTransactionStatus } = require("../lib/payhero");

const DAY = 60 * 60 * 24;
const RECHECK_MS = 8000; // don't hit PayHero more than ~once per 8s per reference

function isSettled(status) {
  const s = String(status || "").toLowerCase();
  return s === "success" || s === "failed" || s === "cancelled";
}

module.exports = async (req, res) => {
  const ref = req.query && req.query.ref;
  if (!ref) return res.status(400).json({ status: "UNKNOWN" });

  // 1) Local store first — fast, no external call.
  let record = null;
  try {
    record = await getStatus(ref);
  } catch (e) {
    console.error("getStatus error:", e);
  }

  if (record && isSettled(record.status)) {
    return res.status(200).json(record);
  }

  // 2) Not settled. Ask PayHero directly — but throttle so a 3s frontend poll
  //    doesn't spam their API. We remember the last check time on the record.
  const now = Date.now();
  const lastChecked = (record && record.lastCheckedAt) || 0;

  if (now - lastChecked < RECHECK_MS) {
    return res.status(200).json(record || { status: "PENDING" });
  }

  const result = await getTransactionStatus(ref);
  const d = result.ok ? result.data : null;

  if (d && d.resultCode !== null && isSettled(d.status)) {
    // PayHero confirms a final result — persist it in the callback's shape.
    const merged = Object.assign({}, record || {}, d);
    try {
      await setStatus(ref, merged, DAY);
    } catch (e) {
      console.error("setStatus (from poll) error:", e);
    }
    return res.status(200).json(merged);
  }

  // 3) Still pending (or PayHero unreachable) — record the check time and
  //    keep whatever we already had so the frontend keeps polling.
  const base = Object.assign({ status: "PENDING" }, record || {}, { lastCheckedAt: now });
  try {
    await setStatus(ref, base, DAY);
  } catch (e) {
    console.error("setStatus (pending) error:", e);
  }
  return res.status(200).json(base);
};
