# Free Deployment Guide (Zero Paid Plans / No Credit Card Stack)

Relay can be deployed completely free without paid worker instances by running the BullMQ delivery worker embedded inside the API service (`EMBEDDED_WORKER=true`).

---

## Option A: 100% Free Render Blueprint (`render.yaml`)

`render.yaml` has been updated to use **only `plan: free` services** (removing the paid `starter` background worker and setting `EMBEDDED_WORKER=true` on `relay-api`).

1. Push your repo to GitHub:
   ```powershell
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
2. On Render (`https://dashboard.render.com`), click **New + -> Blueprint**, select your repo, and click **Apply**.

> **Note:** If Render still asks your account for a card for Blueprints/Managed Postgres, use **Option B** below — every service in Option B offers a free tier with **no credit card required**.

---

## Option B: Zero-Credit-Card Stack (Recommended if Render Asks for a Card)

| Layer | Provider (No Card Required) | Free Tier |
| :--- | :--- | :--- |
| **PostgreSQL + `pgvector`** | **Neon** (`https://neon.tech`) or **Supabase** (`https://supabase.com`) | 0.5 GB Postgres 16 with `pgvector` pre-installed |
| **Redis** | **Redis Cloud** (`https://redis.io/try-free`) or **Upstash** (`https://upstash.com`) | Free 30 MB Redis (Redis Cloud) or 500k cmds/mo (Upstash) |
| **Backend API + Worker** | **Render Free Web Service** (individual service) or **Koyeb** (`https://www.koyeb.com`) | 512 MB RAM Node.js web service (`EMBEDDED_WORKER=true`) |
| **React Frontend** | **Vercel** (`https://vercel.com`) or **Cloudflare Pages** | Unlimited static React/Vite hosting (`frontend/vercel.json` included) |

### Step 1: Create Free PostgreSQL (Neon)
1. Sign up at `https://neon.tech` (GitHub login, no credit card).
2. Create a project and copy the **Connection string** (e.g. `postgresql://user:pass@ep-xxx.aws.neon.tech/neondb?sslmode=require`).

### Step 2: Create Free Redis (Redis Cloud or Upstash)
1. Sign up at `https://redis.io/try-free` (or `https://upstash.com`) with no credit card.
2. Create a free database and copy the Redis URL (`redis://...` or `rediss://...`).

### Step 3: Deploy Backend (`relay-api`) on Render Free Web Service (or Koyeb)
1. On Render, click **New + -> Web Service** (do **not** use Blueprint) -> connect your GitHub repo.
2. Configure:
   - **Root Directory:** `backend`
   - **Runtime:** `Node`
   - **Build Command:** `bash scripts/render-build.sh`
   - **Start Command:** `bash scripts/render-start.sh`
   - **Instance Type:** `Free`
3. Add Environment Variables:
   - `NODE_ENV=production`
   - `DATABASE_URL=<your Neon connection string>`
   - `DATABASE_SSL=true`
   - `REDIS_URL=<your Redis Cloud or Upstash URL>`
   - `JWT_SECRET=<random 32+ char string>`
   - `ENCRYPTION_KEY=<random 32+ char string>`
   - `EMBEDDED_WORKER=true`
   - `ALLOW_HTTP_WEBHOOKS=false`
   - `AI_PROVIDER=mock` (or `openai` + `AI_API_KEY`)
   - `CORS_ORIGINS=https://<your-vercel-app>.vercel.app` (update after Step 4)

### Step 4: Deploy Frontend on Vercel (No Credit Card)
1. Sign in to `https://vercel.com` with GitHub -> **Add New Project** -> select your repo.
2. Configure:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add Environment Variable:
   - `VITE_API_BASE_URL=https://<your-backend-url>/api`
4. Deploy, copy your Vercel URL (`https://...vercel.app`), and paste it into `CORS_ORIGINS` on your backend service!
