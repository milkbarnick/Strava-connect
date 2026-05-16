# Strava Connect

A Vercel-hosted MCP server that gives Claude access to your Strava training data.

## Setup

### 1. Create a Strava API app

1. Go to [strava.com/settings/api](https://www.strava.com/settings/api)
2. Create a new application (name and website can be anything)
3. Set **Authorization Callback Domain** to your Vercel URL (e.g. `my-strava.vercel.app`)
4. Copy the **Client ID** and **Client Secret**

### 2. Deploy to Vercel

1. Go to [vercel.com](https://vercel.com) and import this repository
2. Add these environment variables before deploying:
   - `STRAVA_CLIENT_ID` — from step 1
   - `STRAVA_CLIENT_SECRET` — from step 1
   - `NEXT_PUBLIC_APP_URL` — your Vercel URL, e.g. `https://my-strava.vercel.app`
   - `MCP_API_KEY` — any secret string you choose (recommended, can be anything)
3. Deploy

### 3. Connect your Strava account

1. Visit your deployed app
2. Click **Connect your Strava account** and authorise
3. Copy the **refresh token** shown on the page
4. In Vercel: Settings → Environment Variables → add `STRAVA_REFRESH_TOKEN`
5. Redeploy (Deployments → click the three dots → Redeploy)

### 4. Add to Claude.ai

1. Go to Claude.ai → Settings → Integrations
2. Add a new integration with URL: `https://your-app.vercel.app/api/mcp`
3. If you set `MCP_API_KEY`, add a custom header: `Authorization: Bearer <your_key>`

You're done. Claude can now see your Strava data.

## Tools available to Claude

| Tool | What it returns |
|---|---|
| `get_recent_runs` | Last N runs with pace, distance, heart rate |
| `get_training_summary` | 14-day totals and run list |
| `get_run_splits` | Km-by-km splits for a specific run |
| `get_athlete_stats` | YTD, recent 4-week, and all-time stats |

## Local development

```bash
cp .env.example .env.local
# fill in your values
npm install
npm run dev
```

For local OAuth, set `NEXT_PUBLIC_APP_URL=http://localhost:3000` and set **Authorization Callback Domain** to `localhost` in your Strava app settings.
