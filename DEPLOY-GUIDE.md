# Site Loop — Manual GitHub & Cloudflare Deploy Guide

## 1. Upload to GitHub (`Otiahaill/siteloop`)
Unzip `siteloop-github-bundle.zip` and push (or upload via GitHub web UI):

```bash
git init
git add .
git commit -m "Initial Site Loop deploy + roadmap"
git branch -M main
git remote add origin https://github.com/Otiahaill/siteloop.git
git push -u origin main
```

## 2. Connect GitHub → Cloudflare Workers (Auto-Deploy on Push)
1. Open Cloudflare Dashboard → **Workers & Pages** → **siteloop**.
2. Go to **Settings** → **Build** → **Connect Git repository** and pick `Otiahaill/siteloop` (`main`).
3. Set:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
4. Your `wrangler.jsonc` already points to:
   - **D1 Database:** `siteloop` (`677b0d5c-f7e8-4e8c-9028-065128f4589e`)
   - **R2 Bucket:** `siteloop-uploads`
   - **Secret:** `SESSION_SECRET` (already set in Cloudflare; keep it as-is)

## 3. Manual CLI Deploy (from any computer or coding harness)
```bash
npm install
npx wrangler login
npx wrangler d1 migrations apply siteloop --remote
npm run build
npx wrangler deploy
```

## 4. Staging
Provision staging with `bash scripts/provision-staging.sh`, fill in the D1 id, then let pushes to `main` deploy staging. Production stays manual. Follow `RELEASE.md`.

## 5. Next Updates
All planned next-sprint specs (Offline Sync Queue, Recycle Bin & Audit Log, Auth/Security, Multi-Team Seats & Paywall, Kenya DPA, and KRA eTIMS/OSCU) are inside the `roadmap/` folder.
