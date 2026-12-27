# SiteLedger — Manual GitHub & Cloudflare Deploy Guide

## 1. Upload to GitHub (`Otiahaill/siteledger`)
Unzip `siteledger-github-bundle.zip` and push (or upload via GitHub web UI):

```bash
git init
git add .
git commit -m "Initial SiteLedger deploy + roadmap"
git branch -M main
git remote add origin https://github.com/Otiahaill/siteledger.git
git push -u origin main
```

## 2. Connect GitHub → Cloudflare Workers (Auto-Deploy on Push)
1. Open Cloudflare Dashboard → **Workers & Pages** → **siteledger**.
2. Go to **Settings** → **Build** → **Connect Git repository** and pick `Otiahaill/siteledger` (`main`).
3. Set:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
4. Your `wrangler.jsonc` already points to:
   - **D1 Database:** `siteledger` (`677b0d5c-f7e8-4e8c-9028-065128f4589e`)
   - **R2 Bucket:** `siteledger-uploads`
   - **Secret:** `SESSION_SECRET` (already set in Cloudflare; keep it as-is)

## 3. Manual CLI Deploy (from any computer or coding harness)
```bash
npm install
npx wrangler login
npx wrangler d1 migrations apply siteledger --remote
npm run build
npx wrangler deploy
```

## 4. Next Updates
All planned next-sprint specs (Offline Sync Queue, Recycle Bin & Audit Log, Auth/Security, Multi-Team Seats & Paywall, Kenya DPA, and KRA eTIMS/OSCU) are inside the `roadmap/` folder.
