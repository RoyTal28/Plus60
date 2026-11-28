# Pulse60 — Personal News & Social Media Feed

A mobile-first, bilingual (Hebrew RTL + English LTR) web app that runs on your laptop, refreshes every **4 hours**, and is accessible securely on your phone via **Cloudflare Tunnel**.

## Features
- **Top 60 Curated Feed every 4 Hours**: Live RSS from **Ynet**, **Walla**, Israeli sports (**ONE / Sport5**), **BBC Football**, **TechCrunch**, and **ScienceDaily**, combined with pluggable adapters for **X**, **Facebook**, and **LinkedIn**.
- **Topic Priority & Bilingual RTL/LTR**: Automatically detects Hebrew (`dir="rtl"`) vs English (`dir="ltr"`) per card and boosts **Beitar Jerusalem**, **Real Madrid**, **Israeli Politics**, **Technology**, **Science**, and **Health**.
- **Zero-Cost Summarization**: Connects to your laptop's local **Ollama** (`http://localhost:11434`) and automatically falls back to a bilingual **Smart Extractive Summarizer** whenever Ollama is offline.
- **4-Hour Briefing**: Collapsible executive digest card at the top of your phone feed.
- **Tunnel-Ready Privacy**: Optional `APP_PASSCODE` lock screen (`HttpOnly` signed cookie) so your feed stays private over Cloudflare Tunnel.

---

## Quick Start on Your Laptop

1. **Install dependencies & configure `.env`**:
   ```bash
   cp .env.example .env
   npm install
   ```
   Edit `.env` and set `APP_PASSCODE=your-pin` before exposing via Cloudflare Tunnel.

2. **Start locally (development)**:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:3000`

3. **Run on your laptop + open on your phone via Cloudflare Tunnel**:
   ```bash
   npm run build
   npm run tunnel
   ```
   Open the `https://*.trycloudflare.com` URL printed in your terminal on your phone (or set `CLOUDFLARED_TUNNEL_TOKEN` in `.env` for a permanent custom domain).

---

## Connecting Your Real Facebook, X & LinkedIn Feeds

Because Facebook, X, and LinkedIn don't provide free APIs for your personal algorithmic home feed, Pulse60 includes **three ways** to pull your real posts:

1. **Companion Chrome Extension (`./extension`)** *(Easiest)*:
   - Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the `extension/` folder.
   - Visit X, Facebook, or LinkedIn while logged in and click the **Personal Feed Sync** icon → **Sync Current Tab Feed**.
2. **1-Click Bookmarklet**:
   - Open **Settings** in Pulse60 and click **Copy 1-Click Sync Bookmarklet**, then save it as a browser bookmark.
3. **Optional Automated Laptop Chrome Sync (Playwright CDP)**:
   - Install `playwright-core` once: `npm install -D playwright-core`
   - Start Chrome with remote debugging enabled (`--remote-debugging-port=9222` or `chrome://inspect/#remote-debugging`).
   - Run `npm run sync:browser` (can be added to your laptop's 4-hour cron/LaunchAgent).
4. **RSS / JSON Bridges or Official X API**:
   - Paste RSS.app / self-hosted RSSHub feed URLs in **Settings**, or set `X_BEARER_TOKEN` in `.env`.
