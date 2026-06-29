/* Local / cPanel server.

   On VERCEL this file is NOT used: Vercel auto-routes each /api/*.js as a
   serverless function and serves index.html for you.

   On cPanel "Setup Node.js App" (or plain `node app.js`) there is no auto
   routing, so this small Express server mounts the SAME handler files as
   routes and serves the page. In cPanel, set this file as the
   "Application startup file". */

require("dotenv").config();

const express = require("express");
const path = require("path");

const app = express();
app.use(express.json()); // parses the PayHero callback body and the /api/pay body

// Wrap handlers so a thrown error becomes a clean 500 instead of hanging.
const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    console.error(err);
    if (!res.headersSent) res.status(500).json({ error: "Server error" });
  });

// The exact same files Vercel runs as serverless functions — no duplication.
app.get("/api/plans",     wrap(require("./api/plans")));
app.post("/api/pay",      wrap(require("./api/pay")));
app.post("/api/callback", wrap(require("./api/callback")));
app.get("/api/status",    wrap(require("./api/status")));

// Serve the page for anything that is NOT /api/*. We deliberately do not expose
// the whole folder, so source files and .env stay unreachable from the browser.
app.get(/^\/(?!api\/).*/, (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log("Fertilizer app listening on http://localhost:" + port);
});
