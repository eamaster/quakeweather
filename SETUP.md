# 🚀 QuakeWeather Setup Guide

## Quick Setup for Cloudflare Deployment

This guide will help you deploy QuakeWeather to Cloudflare Workers and Pages.

---

## Step 1: Get API Keys

### OpenWeather API Key (Required)

1. Go to https://openweathermap.org/api
2. Sign up for a free account
3. Navigate to "API keys" section
4. Copy your API key
5. **Keep this secure** - you'll need it in Step 3

### Mapbox Access Token (Required)

1. Go to https://account.mapbox.com/
2. Sign up or log in
3. Navigate to "Access tokens"
4. Click "Create a token"
5. Copy the token
6. **Keep this secure** - you'll need it in Step 3

### Cohere API Key (Optional)

Only needed for AI explanation feature:

1. Go to https://cohere.com/
2. Sign up for free account
3. Navigate to Dashboard → API Keys
4. Copy your API key
5. **Keep this secure** - you'll need it in Step 3

---

## Step 2: Install Dependencies

```bash
npm install
```

---

## Step 3: Deploy Backend (Cloudflare Worker)

### Set Environment Secrets

```bash
# OpenWeather API Key
npx wrangler secret put OPENWEATHER_API_KEY
# Paste your OpenWeather API key when prompted

# Mapbox Token
npx wrangler secret put MAPBOX_TOKEN
# Paste your Mapbox token when prompted

# Cohere API Key (optional)
npx wrangler secret put COHERE_API_KEY
# Paste your Cohere API key when prompted
```

### Deploy the Worker

```bash
npx wrangler deploy
```

**Result:** Your API will be live at `https://quakeweather-api.smah0085.workers.dev`

**Verify it works:**
```bash
curl https://quakeweather-api.smah0085.workers.dev/api/health
```

You should see a JSON response with `status: "ok"`.

---

## Step 4: Build and publish the frontend

Follow the [GitHub Pages deployment instructions](README.md#deploy-the-frontend-with-github-pages). Open the deployed frontend, select a quake, and enable the experimental heatmap to check the connection to your Worker.

## 🐛 Troubleshooting

### Weather API Returns 500 Error

**Cause:** `OPENWEATHER_API_KEY` not set in Cloudflare Worker

**Fix:**
```bash
npx wrangler secret put OPENWEATHER_API_KEY
# Enter your API key
npx wrangler deploy
```

### Map Doesn't Load

**Cause:** `VITE_MAPBOX_TOKEN` missing from GitHub Actions secrets

**Fix:**
- Go to repository Settings → Secrets and variables → Actions
- Add `VITE_MAPBOX_TOKEN` with your token
- Run the GitHub Pages workflow again

### Build Fails

**Cause:** Missing dependencies or TypeScript errors

**Fix:**
```bash
npm install
npm run type-check
npm run build
```
