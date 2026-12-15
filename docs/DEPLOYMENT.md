# Deploying Relay to Render

Relay includes a declarative Render Blueprint ([render.yaml](../render.yaml)) that provisions:
1. **Managed PostgreSQL** (`relay-postgres` — supports `pgvector`)
2. **Managed Redis / Key Value** (`relay-redis` — `noeviction` policy for BullMQ)
3. **Relay API** (`relay-api` — Node.js + Express + automatic Dbmate SQL migrations on boot)
4. **Delivery Worker** (`relay-worker` — dedicated BullMQ webhook worker)
5. **Frontend Static Site** (`relay-frontend` — React + Vite with SPA rewrite rules)

---

## Step 1: Push to GitHub

Your local Git repository is initialized. Create an empty repository on GitHub, then run:

```powershell
git remote add origin https://github.com/<your-username>/<your-repo>.git
git branch -M main
git push -u origin main
```

---

## Step 2: Deploy with Render Blueprint

1. Log in to **Render** (`https://dashboard.render.com`).
2. Click **New +** -> **Blueprint**.
3. Connect your GitHub repository containing `render.yaml`.
4. Review the services and click **Apply**.

> **Zero-Cost Free-Tier Note:** Render's `worker` service type requires a Starter plan. If you want to deploy Relay completely free for portfolio/demo usage, remove the `relay-worker` service in the Render dashboard and set `EMBEDDED_WORKER=true` on `relay-api` so the Express server runs the BullMQ delivery worker in the same process.

---

## Step 3: Post-Deploy Verification & Configuration

1. **CORS Origin:** Once `relay-frontend` finishes deploying, copy its exact `https://<your-frontend>.onrender.com` URL and verify it matches `CORS_ORIGINS` on `relay-api`.
2. **APP_URL / Swagger:** Render automatically sets `RENDER_EXTERNAL_URL` on `relay-api`, which Relay uses for `APP_URL` and Swagger UI (`/api/docs`).
3. **Relay AI Provider (Optional):** By default `AI_PROVIDER=mock` is active so Relay AI works immediately with zero external keys. To enable live OpenAI (or compatible) models, set on `relay-api`:
   - `AI_PROVIDER=openai` (or `compatible`)
   - `AI_API_KEY=<your-api-key>`
   - `AI_BASE_URL=https://api.openai.com/v1`
4. **Verify Health:** Open `https://<your-api>.onrender.com/api/health` and confirm both `postgres: "up"` and `redis: "up"`.
