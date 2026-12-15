# Zoro Player online (optional backend)

A ~150-line Cloudflare Worker + D1 database. Both have a free plan that is plenty for this. Stores only playlist text and links (never audio).

```bash
cd server
npm i -g wrangler            # or use npx wrangler
npx wrangler login
npx wrangler d1 create zoro-player          # copy the printed database_id into wrangler.toml
npx wrangler d1 execute zoro-player --remote --file=schema.sql
npx wrangler deploy                          # prints https://zoro-player-online.<you>.workers.dev
```

Put that URL in `src/explore.js` (`DEFAULT_API`) or paste it once in the app (Explore → server).

How it works: no accounts. Creating a playlist returns a share **code** and a secret **edit key** (kept on the creator's device). Public playlists show up in Explore; private ones only open with the code. Limits: 300 tracks per playlist, per-IP rate limits, and playlists reported 5 times are hidden.
