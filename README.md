# 🛡️ Evzones Protocol

**Military-Grade Video DRM Built for the Modern Web.**
*Zero streaming costs. Client-side encryption. Instant global kill switch.*

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![React](https://img.shields.io/badge/React-18.2-61DAFB?logo=react)](https://reactjs.org/)
[![FFmpeg](https://img.shields.io/badge/FFmpeg-WASM-brightgreen?logo=ffmpeg)](https://ffmpegwasm.netlify.app/)

---

## 📖 Overview

**Evzones Protocol** transforms passive video files into active, self-defending assets. Instead of hosting massive video files on expensive CDNs, Evzones encrypts your video entirely in the browser, packages it into a single **self-decrypting HTML file**, and stores only a tiny cryptographic "brain" in the vault.

**How it works:**
1. **You** upload a video to the Studio.
2. **Your browser** splits it (`Brain` + `Brick`), encrypts the `Brick` with per-segment AES-256 keys.
3. **The Vault** stores the `Brain` and a derived `Transport Key` secret.
4. **You** download the final HTML asset and host it anywhere (S3, IPFS, static hosting).
5. **Viewers** download the single HTML—the video decrypts and plays exclusively in their browser, with keys fetched via a secure RSA handshake.

---

## ✨ Key Features

| Feature | Description |
| :--- | :--- |
| 🧠 **Brain / Brick Separation** | The critical `moov` header (Brain) never touches the asset. Without it, the encrypted video body is useless. |
| 🔑 **Ephemeral Key Exchange** | RSA-OAEP + AES-GCM handshake ensures decryption keys never touch the network in plaintext. |
| 📡 **Global Kill Switch** | Mark an asset as `killed` in the dashboard. All distributed copies stop playing within 30 seconds. |
| 🕵️ **Live Viewer Analytics** | Track viewer IPs, geolocation (world map), and live playhead positions in real-time. |
| 🚫 **Domain Whitelisting** | Restrict playback to specific domains. Unauthorized attempts trigger instant email alerts. |
| 🍏 **iOS Safari Support** | Implements a Service Worker to handle HTTP `206 Partial Content` requests, enabling playback on iOS. |
| 💾 **Zero Bandwidth Cost** | The 10GB video is carried inside the HTML file. Distribute it via any static host—no streaming bills. |
| 🎨 **Modern UI** | Fully responsive, Light/Dark theme support, and cinematic brand design (Syncopate + Space Mono fonts). |

---

## 🛠️ Tech Stack

- **Frontend**: React 18, Vite, React Router v7, Framer Motion
- **Auth**: Firebase Authentication (Google)
- **Database**: Supabase (PostgreSQL) for Assets, Sessions, and Whitelists
- **Encryption**: WebCrypto API (AES-CTR, AES-GCM, RSA-OAEP, HMAC-SHA256)
- **Video Processing**: FFmpeg.wasm (v0.12) running in browser threads
- **Storage**: OPFS (Origin Private File System) for local chunk storage
- **Emails**: Resend for security alerts

---

## 📂 Project Structure

```plaintext
evzones-protocol/
├── api/                       # Vercel Serverless Functions
│   ├── checkpoint.js          # Viewer session heartbeat
│   ├── dashboard.js           # Fetch user assets + live sessions
│   ├── dashboard/asset.js     # Single asset details for tracking modal
│   ├── kill.js                # Kill switch logic
│   ├── save.js                # Asset ingest (stores brain + secret)
│   └── unlock.js              # RSA handshake & transport key delivery
├── public/
│   └── sw.js                  # Service Worker (iOS Range Request bridge)
├── src/
│   ├── components/            # Navbar, ProtectedRoute
│   ├── context/               # AuthContext (Firebase), ThemeContext
│   ├── pages/                 # Landing, Login, Studio, Dashboard, AppShell
│   └── utils/
│       └── evzonesEngine.js   # Core logic: FFmpeg slicing, encryption, HTML generation
├── index.html
├── package.json
├── vite.config.js
└── vercel.json
