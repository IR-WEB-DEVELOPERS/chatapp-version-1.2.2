# 🔔 Push Notifications — Complete Setup Guide

Background notifications work through this chain:
**Message sent → Firestore → Cloud Function → FCM → Phone**

If ANY link in this chain is broken, phone gets nothing.

---

## ✅ Step 1 — Deploy Cloud Functions (MOST LIKELY MISSING)

This is the #1 reason notifications don't work.
The Cloud Function is the server-side code that actually sends the push.

```bash
# Install Firebase CLI if you haven't
npm install -g firebase-tools

# Login
firebase login

# From your project root folder:
cd functions
npm install
cd ..

# Deploy functions only
firebase deploy --only functions
```

After deploy, go to:
**Firebase Console → Functions → Dashboard**
You should see `onNewDirectMessage` and `onNewGroupMessage` listed.

---

## ✅ Step 2 — Verify VAPID Key in fcm.js

1. Go to **Firebase Console → Project Settings → Cloud Messaging**
2. Scroll to **Web Push Certificates**
3. If no certificate exists → click **Generate key pair**
4. Copy the **Key pair** value
5. Open `fcm.js` line 18 and paste it:
   ```js
   const VAPID_PUBLIC_KEY = 'YOUR_KEY_HERE';
   ```

---

## ✅ Step 3 — Check notification permission on phone

Open the app on your phone → open browser settings → make sure
notifications are **Allowed** for your site domain.

On Android Chrome:
- Site Settings → Notifications → Allow

---

## ✅ Step 4 — Verify token is saved in Firestore

After logging in on phone:
1. Go to **Firebase Console → Firestore → users → (your user doc)**
2. Check that `fcmTokens` field exists and has at least one token string

If `fcmTokens` is empty or missing → FCM token registration failed.
Check the browser console for `FCM token registered` or error messages.

---

## ✅ Step 5 — Check Firebase Console for Function errors

**Firebase Console → Functions → Logs**

Look for:
- `pushToUser: sending to ...` → function triggered ✅
- `pushToUser: no tokens for ...` → token not saved on device ❌
- Any red ERROR lines → check the error message

---

## ✅ Step 6 — Deploy hosting too (after any code changes)

```bash
firebase deploy --only hosting,functions,firestore
```

Or just everything:
```bash
firebase deploy
```

---

## 🔍 Debugging checklist

| Check | How |
|-------|-----|
| Functions deployed? | Firebase Console → Functions → should show 2 functions |
| Token saved? | Firestore → users → your doc → fcmTokens array |
| Permission granted? | Phone browser settings → your site → Notifications: Allow |
| VAPID key correct? | fcm.js line 18 matches Firebase Console Cloud Messaging key |
| SW registered? | Open DevTools → Application → Service Workers → should show firebase-messaging-sw.js |
| Function triggered? | Firebase Console → Functions → Logs → filter by function name |

---

## ⚠️ Note about Render hosting

Your app is on `https://chat-app-0zbh.onrender.com`.
Firebase Hosting (firebase deploy) hosts at `https://chat-app-a0f95.web.app`.

**For push notifications to work**, the FCM link in the notification
should point to your actual domain. In `functions/index.js`, update:

```js
link: 'https://chat-app-0zbh.onrender.com/chat.html'
```

This is already set correctly in the latest functions/index.js.
