# Fertilizer Program — Vercel deploy

Standard Vercel layout: each file in /api is its own serverless function
(auto-detected, no vercel.json needed).

## Files (these must be at the REPO ROOT — not inside a subfolder)
  index.html
  api/plans.js
  api/pay.js
  api/callback.js
  api/status.js
  lib/plans.js
  lib/store.js
  lib/payhero.js
  package.json
  app.js          (only used on cPanel / local — Vercel ignores it)
  .env.example    (template; copy to .env for cPanel/local testing)
  .gitignore

## How a payment settles
  api/pay.js      -> starts the M-Pesa STK push, stores status PENDING
  api/callback.js -> PayHero calls this when done, stores the final result (passive)
  api/status.js   -> the page polls this; serves the stored result, and if the
                     callback hasn't arrived it asks PayHero's transaction-status
                     endpoint directly (active fallback, via lib/payhero.js)
  No extra env var: the fallback reuses PAYHERO_AUTH.

## Test on cPanel FIRST (before Vercel)
On cPanel the app runs as one long-lived process, so app.js (a tiny Express
server) mounts the same /api files as routes and serves the page. No Redis
needed — the in-memory store is enough for one process.

1. Upload all these files to a folder on your host (e.g. ~/fertilizer).
2. cPanel -> "Setup Node.js App" -> Create Application:
     Node.js version        = 18 or higher
     Application root        = the folder you uploaded to
     Application startup file= app.js
3. In that same screen, add Environment Variables (or copy .env.example to
   .env and fill it in):
     PAYHERO_AUTH         = Basic <your token>
     PAYHERO_CHANNEL_ID   = <your channel id>
     PAYHERO_CALLBACK_URL = https://<your-domain>/api/callback
   (Leave the Upstash vars blank on cPanel.)
4. Click "Run NPM Install", then Start (or Restart) the app.
5. Open https://<your-domain>/         -> the page
        https://<your-domain>/api/plans -> {"plans":[...
   Make a real test payment. Even if PayHero can't reach your callback URL,
   api/status.js polls PayHero directly, so the payment still confirms.

Run it on your own machine the same way:
     cp .env.example .env   # then edit .env
     npm install
     npm start              # http://localhost:3000

## Deploy to Vercel
1. Put these files at the top level of a GitHub repo (index.html at the root).
2. Vercel -> Add New -> Project -> import the repo -> Framework: Other -> Deploy.
3. Settings -> Environment Variables (Production):
   PAYHERO_AUTH            = Basic <your token>
   PAYHERO_CHANNEL_ID      = <your channel id>
   PAYHERO_CALLBACK_URL    = https://<your-project>.vercel.app/api/callback
   UPSTASH_REDIS_REST_URL  = <from Upstash>
   UPSTASH_REDIS_REST_TOKEN= <from Upstash>
4. Redeploy (Deployments -> ... -> Redeploy) so the variables load.

## Test
  https://<your-project>.vercel.app/           -> the page
  https://<your-project>.vercel.app/api/plans  -> {"plans":[...
