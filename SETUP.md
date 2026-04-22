# EduChat — Setup Guide

## ✅ Bugs fixed in this build
1. **Backup showing every page load** — now runs at most once per browser session and only every 7 days
2. **Push notifications** — FCM fully wired (requires 2 one-time setup steps below)
3. **Auto-update on deploy** — SW uses `skipWaiting` + `clients.claim()` + network-first for HTML

---

## 🔔 Push Notifications Setup (one-time)

### Step 1 — Get your VAPID key
1. Open [Firebase Console](https://console.firebase.google.com) → your project
2. Go to **Project Settings** → **Cloud Messaging** tab
3. Under **Web Push Certificates** → click **Generate key pair**
4. Copy the **Key pair** value (long base64 string)

### Step 2 — Paste it into fcm.js
Open `fcm.js` and replace line 19:
```js
const VAPID_PUBLIC_KEY = 'YOUR_VAPID_PUBLIC_KEY_HERE';
```
with:
```js
const VAPID_PUBLIC_KEY = 'BPaste_Your_Key_Here...';
```

### Step 3 — Deploy Cloud Functions
```bash
cd functions
npm install
cd ..
firebase deploy --only functions,hosting,firestore
```

That's it! Users will now get push notifications even when the app is closed.

---

## 🔄 Auto-Update on Deploy
Every time you run `firebase deploy --only hosting`, the service worker
detects the new files and instantly refreshes all open tabs — no manual
reload needed. Just bump `SW_VERSION` in `sw.js` if you want to force
a full cache wipe (e.g. `educhat-v3`, `educhat-v4`…).

---

## 📦 Deploy everything at once
```bash
firebase deploy
```
