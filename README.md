# Your Pool Mate

Source for [yourpoolmate.com.au](https://yourpoolmate.com.au) and the app at
[app.yourpoolmate.com.au](https://app.yourpoolmate.com.au).

| Folder | What it is |
|---|---|
| `marketing/` | Static marketing site, guides and calculators |
| `src/`, `public/` | The app (Vite and React) |
| `supabase/` | Edge functions (Deno) and database migrations |
| `scripts/` | Build and deploy helpers |

```bash
npm install
npm run dev             # app, localhost:5173
npm run dev:marketing   # marketing site, localhost:5174
node --test             # tests
```

Cloudflare Pages deploys both sites from `main`. Edge functions deploy from `main` too.
Database migrations never run on a push: run **Deploy Supabase** by hand from the Actions tab.

This repo is public. Keep secrets, plans and internal notes out of it.
